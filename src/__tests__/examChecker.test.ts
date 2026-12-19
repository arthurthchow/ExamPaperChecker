import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { extractDocxDocument } from '../engine/docxParser';
import {
  buildExamPaperRecordFromBlocks,
  parseSchoolEncodedFileName,
} from '../engine/questionParser';
import {
  classifyAcademicYearWindow,
  DEFAULT_THRESHOLDS,
  runExamSimilarityCheck,
  serializeSubjectQuestionBank,
} from '../engine/similarityEngine';
import { createSampleSchoolDataset } from '../engine/sampleData';
import { generateWordAuditReportBlob } from '../engine/reportExporter';
import { ingestExamFiles } from '../engine/fileIngestor';
import { resolveDocxAltChunks } from '../engine/docxAltChunkResolver';

describe('全校跨年級三年試卷查重核心引擎驗證', () => {
  it('能完整解析 Word (.docx) 內之文字、自動編號、OMML 數學公式、雙語表格及內嵌圖片指紋', async () => {
    const zip = new JSZip();

    // Fake 600-byte PNG payload so it is treated as a non-decorative figure
    const fakeDiagramBytes = new Uint8Array(640);
    for (let i = 0; i < fakeDiagramBytes.length; i++) {
      fakeDiagramBytes[i] = (i * 37 + 13) & 0xff;
    }
    zip.file('word/media/image1.png', fakeDiagramBytes);

    zip.file(
      'word/_rels/document.xml.rels',
      `<?xml version="1.0" encoding="UTF-8"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId7" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/>
      </Relationships>`
    );

    zip.file(
      'word/numbering.xml',
      `<?xml version="1.0" encoding="UTF-8"?>
      <w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:abstractNum w:abstractNumId="1">
          <w:lvl w:ilvl="0">
            <w:start w:val="1"/>
            <w:numFmt w:val="decimal"/>
            <w:lvlText w:val="%1."/>
          </w:lvl>
          <w:lvl w:ilvl="1">
            <w:start w:val="1"/>
            <w:numFmt w:val="lowerLetter"/>
            <w:lvlText w:val="(%2)"/>
          </w:lvl>
        </w:abstractNum>
        <w:num w:numId="10">
          <w:abstractNumId w:val="1"/>
        </w:num>
      </w:numbering>`
    );

    zip.file(
      'word/document.xml',
      `<?xml version="1.0" encoding="UTF-8"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
                  xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"
                  xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
                  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
        <w:body>
          <w:p><w:r><w:t>考生須知：本試卷共分兩部。</w:t></w:r></w:p>
          <w:p>
            <w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="10"/></w:numPr></w:pPr>
            <w:r><w:t>已知函數 </w:t></w:r>
            <m:oMath>
              <m:r><m:t>f(x)=</m:t></m:r>
              <m:f>
                <m:num><m:sSup><m:e><m:r><m:t>x</m:t></m:r></m:e><m:sup><m:r><m:t>2</m:t></m:r></m:sup></m:sSup><m:r><m:t>+1</m:t></m:r></m:num>
                <m:den><m:r><m:t>x-1</m:t></m:r></m:den>
              </m:f>
            </m:oMath>
            <w:r><w:t>，回答下列分題：</w:t></w:r>
            <w:drawing><a:blip r:embed="rId7"/></w:drawing>
          </w:p>
          <w:p>
            <w:pPr><w:numPr><w:ilvl w:val="1"/><w:numId w:val="10"/></w:numPr></w:pPr>
            <w:r><w:t>求 f(3) 的值。 (2 分)</w:t></w:r>
          </w:p>
          <w:p>
            <w:pPr><w:numPr><w:ilvl w:val="1"/><w:numId w:val="10"/></w:numPr></w:pPr>
            <w:r><w:t>求曲線在 x = 3 的切線斜率。 (3 分)</w:t></w:r>
          </w:p>
          <w:tbl>
            <w:tr>
              <w:tc><w:p><w:r><w:t>2. 解方程 5x - 10 = 0。 (2 分)</w:t></w:r></w:p></w:tc>
              <w:tc><w:p><w:r><w:t>2. Solve the equation 5x - 10 = 0. (2 marks)</w:t></w:r></w:p></w:tc>
            </w:tr>
          </w:tbl>
        </w:body>
      </w:document>`
    );

    const buffer = await zip.generateAsync({ type: 'arraybuffer' });
    const extracted = await extractDocxDocument(buffer, 'test_docx');
    const paper = buildExamPaperRecordFromBlocks(
      'test_docx',
      '2025-2026_中五數學_上學期考試_卷一.docx',
      'docx',
      extracted,
      {
        role: 'draft',
        defaultAcademicYear: '2026-2027',
        defaultSubject: '數學',
      }
    );

    expect(paper.academicYear).toBe('2025-2026');
    expect(paper.grade).toBe('S5');
    expect(paper.assessmentType).toBe('上學期考試');
    expect(paper.paperCode).toBe('卷一');
    expect(paper.questions.length).toBe(3); // 1(a), 1(b), and bilingual Q2
    expect(paper.questions[0].questionNumber).toBe('1(a)');
    expect(paper.questions[0].formulas[0]).toContain('(x^(2)+1)/(x-1)');
    expect(paper.questions[0].images.length).toBe(1);
    expect(paper.questions[1].questionNumber).toBe('1(b)');
    expect(paper.questions[2].questionNumber).toBe('2');
    expect(paper.questions[2].languageMode).toBe('bilingual');
  });

  it('準確判定紅燈（打亂 MC 與原題重複）、黃燈（改數值與人名）、藍燈（篇章與配圖重用）且同課題新題零誤報', () => {
    const dataset = createSampleSchoolDataset();
    const matches = runExamSimilarityCheck(dataset, '2026-2027', DEFAULT_THRESHOLDS);

    // 1. Over-3-year paper (2022-2023) is classified correctly and excluded when includeOlderThan3Years is false
    expect(classifyAcademicYearWindow('2022-2023', '2026-2027')).toBe('older_than_3_years');
    const strict3YrMatches = runExamSimilarityCheck(dataset, '2026-2027', {
      ...DEFAULT_THRESHOLDS,
      includeOlderThan3Years: false,
    });
    expect(strict3YrMatches.some((m) => m.targetPaperId === 'sample_bank_2223_s5')).toBe(false);

    // 2. RED LIGHT: Shuffled MC options (S5 Draft Q1 vs 2023-2024 S4 Q1)
    const mcMatch = matches.find(
      (m) =>
        m.draftPaperId === 'sample_draft_2627_s5' &&
        m.targetPaperId === 'sample_bank_2324_s4' &&
        m.details.mcOptionShuffled
    );
    expect(mcMatch).toBeDefined();
    expect(mcMatch?.level).toBe('red');

    // 3. RED LIGHT: Current-year completed UT1 sub-question hit (S5 Draft Q2 vs 2026-2027 S4 UT1 Q1(a))
    const currentYrHit = matches.find(
      (m) =>
        m.draftPaperId === 'sample_draft_2627_s5' &&
        m.targetPaperId === 'sample_bank_2627_s4_ut1'
    );
    expect(currentYrHit).toBeDefined();
    expect(currentYrHit?.level).toBe('red');
    expect(currentYrHit?.matchScope).toBe('bank_current_yr_completed');

    // 4. YELLOW LIGHT: Math compound interest changed persona name ("小明"->"允行") & numbers against Bilingual 23-24 Q2
    const yellowHit = matches.find(
      (m) =>
        m.draftPaperId === 'sample_draft_2627_s5' &&
        m.targetPaperId === 'sample_bank_2324_s4' &&
        m.level === 'yellow'
    );
    expect(yellowHit).toBeDefined();
    expect(yellowHit?.details.entityChanges?.some((c) => c.draftVal === '允行')).toBe(true);

    // 5. BLUE LIGHT: Reused geometry diagram with brand-new question (S5 Draft Q4 vs 2025-2026 S6 Mock Q2)
    const diagramBlue = matches.find(
      (m) =>
        m.draftPaperId === 'sample_draft_2627_s5' &&
        m.targetPaperId === 'sample_bank_2526_s6_mock' &&
        Boolean(m.details.imageMatch)
    );
    expect(diagramBlue).toBeDefined();
    expect(diagramBlue?.level).toBe('blue');

    // 6. BLUE LIGHT: Reused historical passage "資料一" with brand-new essay question (S5 Draft Q5 vs 25-26 S6 Mock Q1)
    const passageBlue = matches.find(
      (m) =>
        m.draftPaperId === 'sample_draft_2627_s5' &&
        m.targetPaperId === 'sample_bank_2526_s6_mock' &&
        Boolean(m.details.matchedPassageExcerpt)
    );
    expect(passageBlue).toBeDefined();
    expect(passageBlue?.level).toBe('blue');

    // 7. PEER DRAFT COLLISION: S5 Draft Q6 vs S4 Draft Q1 (cross-grade same-term collision, emitted once!)
    const peerHits = matches.filter((m) => m.matchScope === 'peer_draft');
    expect(peerHits.length).toBe(1);
    expect(peerHits[0].level).toBe('red');

    // 8. ZERO FALSE POSITIVE: S4 Draft Q2 (brand-new coordinate geometry question) must NOT match anything
    const s4Draft = dataset.find((p) => p.id === 'sample_draft_2627_s4')!;
    const cleanQ2 = s4Draft.questions.find((q) => q.questionNumber === '2')!;
    const falseAlarmsOnQ2 = matches.filter(
      (m) => m.draftQuestionId === cleanQ2.id || m.targetQuestionId === cleanQ2.id
    );
    expect(falseAlarmsOnQ2.length).toBe(0);
  });

  it('科目三年題庫檔 (.json) 支援序列化與即時載入還原，並能匯出與畫面展開／摺疊一致的 Word 審核報告', async () => {
    const dataset = createSampleSchoolDataset();
    const bankOnly = dataset.filter((p) => p.role === 'bank');
    const json = serializeSubjectQuestionBank({
      subject: '數學',
      schoolName: '測試中學',
      baseAcademicYear: '2026-2027',
      bankPapers: bankOnly,
    });
    const parsed = JSON.parse(json);
    expect(parsed.schemaVersion).toBe('hk-exam-bank-v1');
    expect(parsed.papers.length).toBe(bankOnly.length);

    const matches = runExamSimilarityCheck(dataset, '2026-2027', DEFAULT_THRESHOLDS);
    const firstMatch = matches[0];
    const secondMatch = matches[1];
    const dp1 = dataset.find((p) => p.id === firstMatch.draftPaperId)!;
    const tp1 = dataset.find((p) => p.id === firstMatch.targetPaperId)!;
    const dp2 = dataset.find((p) => p.id === secondMatch.draftPaperId)!;
    const tp2 = dataset.find((p) => p.id === secondMatch.targetPaperId)!;

    // Item 1 expanded, Item 2 collapsed -> Word XML must contain Item 1's full stem box but NOT Item 2's full stem box
    const blob = await generateWordAuditReportBlob({
      schoolName: '香港示範中學',
      subject: '綜合示範題庫',
      baseAcademicYear: '2026-2027',
      generatedDateStr: '2026-12-19 13:00',
      filterDescription: '全部查重等級',
      draftPapers: dataset.filter((p) => p.role === 'draft'),
      activeBankPapers: bankOnly,
      summaryCounts: {
        totalVisible: 2,
        redCount: 2,
        yellowCount: 0,
        blueCount: 0,
        pendingCount: 1,
        revisedCount: 1,
        confirmedDistinctCount: 0,
      },
      isDraftListExpanded: true,
      isBankListExpanded: false,
      visibleItems: [
        {
          index: 1,
          match: firstMatch,
          draftPaper: dp1,
          targetPaper: tp1,
          draftQuestionText: '展開項目的專屬新卷題目全文標記_EXPANDED_ONLY',
          draftQuestionNumber: '1',
          draftMcOptionsText: [],
          targetQuestionText: '展開項目的舊卷全文',
          targetQuestionNumber: '1',
          targetMcOptionsText: [],
          review: { matchId: firstMatch.id, status: 'revised', note: '已改寫題幹', updatedAt: '' },
          isExpanded: true,
        },
        {
          index: 2,
          match: secondMatch,
          draftPaper: dp2,
          targetPaper: tp2,
          draftQuestionText: '摺疊項目的隱藏題目全文標記_COLLAPSED_HIDDEN',
          draftQuestionNumber: '2',
          draftMcOptionsText: [],
          targetQuestionText: '摺疊項目的舊卷全文',
          targetQuestionNumber: '1(a)',
          targetMcOptionsText: [],
          review: { matchId: secondMatch.id, status: 'pending', note: '', updatedAt: '' },
          isExpanded: false,
        },
      ],
    });

    const buf = await blob.arrayBuffer();
    const outZip = await JSZip.loadAsync(buf);
    const wordXml = await outZip.file('word/document.xml')!.async('string');

    expect(wordXml).toContain('《試卷查重審核報告》');
    expect(wordXml).toContain('科主任審核簽署');
    expect(wordXml).toContain('展開項目的專屬新卷題目全文標記_EXPANDED_ONLY');
    expect(wordXml).not.toContain('摺疊項目的隱藏題目全文標記_COLLAPSED_HIDDEN');
    // Bank list was collapsed (isBankListExpanded: false), so its list heading should not appear
    expect(wordXml).not.toContain('納入比對之歷屆及本學年已考題庫清單：');
  });

  it('能正確解析校內標準試卷命名編碼 (如 0501biol0124cb) 並自動過濾封面頁', async () => {
    const parsedMeta = parseSchoolEncodedFileName('0501biol0124cb.docx');
    expect(parsedMeta).not.toBeNull();
    expect(parsedMeta?.grade).toBe('S5');
    expect(parsedMeta?.assessmentType).toBe('上學期考試');
    expect(parsedMeta?.subject).toBe('生物');
    expect(parsedMeta?.paperCode).toBe('卷一');
    expect(parsedMeta?.academicYear).toBe('2024-2025');
    expect(parsedMeta?.paperVariant).toBe('cb');

    const cqMeta = parseSchoolEncodedFileName('0402chem0225cq.pdf');
    expect(cqMeta?.grade).toBe('S4');
    expect(cqMeta?.assessmentType).toBe('下學期／期終考試');
    expect(cqMeta?.subject).toBe('化學');
    expect(cqMeta?.paperCode).toBe('卷二');
    expect(cqMeta?.academicYear).toBe('2025-2026');
    expect(cqMeta?.paperVariant).toBe('cq');

    // Verify cover page before page break is filtered out of questions & duplicate check
    const zip = new JSZip();
    zip.file(
      'word/document.xml',
      `<?xml version="1.0" encoding="UTF-8"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:body>
          <w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>香港示範中學 2024-2025 上學期考試</w:t></w:r></w:p>
          <w:p><w:r><w:t>考生須知：本試卷共分兩部，所有題目均須作答。姓名：________ 班別：________</w:t></w:r></w:p>
          <w:p><w:r><w:br w:type="page"/><w:t>1. 細胞膜的主要化學成分為磷脂及蛋白質。試解釋流動鑲嵌模型。 (3 分)</w:t></w:r></w:p>
        </w:body>
      </w:document>`
    );

    const buffer = await zip.generateAsync({ type: 'arraybuffer' });
    const extracted = await extractDocxDocument(buffer, 'bio_test');
    const paper = buildExamPaperRecordFromBlocks(
      'bio_test',
      '0501biol0124cb.docx',
      'docx',
      extracted,
      { role: 'draft', defaultAcademicYear: '2026-2027', defaultSubject: '生物' }
    );

    expect(paper.grade).toBe('S5');
    expect(paper.subject).toBe('生物');
    expect(paper.paperVariant).toBe('cb');
    // Cover page filtered -> only 1 real question extracted!
    expect(paper.questions.length).toBe(1);
    expect(paper.questions[0].stemText).toContain('流動鑲嵌模型');
    expect(paper.formattedBlocks?.[0].isCoverBlock).toBe(true);
    expect(paper.formattedBlocks?.[0].align).toBe('center');
  });

  it('支援直接上傳 .zip 壓縮包並自動解壓拆解裡面的試卷', async () => {
    const innerDocxZip = new JSZip();
    innerDocxZip.file(
      'word/document.xml',
      `<?xml version="1.0" encoding="UTF-8"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:body>
          <w:p><w:r><w:t>1. 光合作用主要在葉綠體的哪個構造進行？ (2 分)</w:t></w:r></w:p>
        </w:body>
      </w:document>`
    );
    const innerDocxBuf = await innerDocxZip.generateAsync({ type: 'uint8array' });

    const outerArchive = new JSZip();
    outerArchive.file('2024-2025/0501biol0124cq.docx', innerDocxBuf);
    const outerZipBuf = await outerArchive.generateAsync({ type: 'arraybuffer' });

    const fakeZipFile = {
      name: '歷屆生物試卷.zip',
      arrayBuffer: async () => outerZipBuf,
      text: async () => '',
    } as unknown as File;

    const result = await ingestExamFiles(
      [{ file: fakeZipFile, relativePath: '歷屆生物試卷.zip' }],
      {
        role: 'bank',
        defaultAcademicYear: '2026-2027',
        defaultSubject: '生物',
      }
    );

    expect(result.errors.length).toBe(0);
    expect(result.papers.length).toBe(1);
    expect(result.papers[0].fileName).toBe('0501biol0124cq.docx');
    expect(result.papers[0].grade).toBe('S5');
    expect(result.papers[0].subject).toBe('生物');
    expect(result.papers[0].questions[0].stemText).toContain('光合作用');
  });

  it('能自動展開 Word 內的 <w:altChunk> 嵌套子試卷與圖片，避免顯示 PK! 二進位亂碼', async () => {
    // 1. Build embedded sub-docx containing a question and an image
    const subDocx = new JSZip();
    const imgBytes = new Uint8Array(600).fill(42);
    subDocx.file('word/media/image1.png', imgBytes);
    subDocx.file(
      'word/_rels/document.xml.rels',
      `<?xml version="1.0" encoding="UTF-8"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/>
      </Relationships>`
    );
    subDocx.file(
      'word/document.xml',
      `<?xml version="1.0" encoding="UTF-8"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
                  xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
                  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
        <w:body>
          <w:p><w:r><w:t>1. 下圖顯示哪一種牙齒的切面構造？ (2 分)</w:t></w:r><w:drawing><a:blip r:embed="rId1"/></w:drawing></w:p>
        </w:body>
      </w:document>`
    );
    const subBytes = await subDocx.generateAsync({ type: 'uint8array' });

    // 2. Build outer docx referencing sub-docx via <w:altChunk>
    const mainDocx = new JSZip();
    mainDocx.file('word/afchunk1.docx', subBytes);
    mainDocx.file(
      'word/_rels/document.xml.rels',
      `<?xml version="1.0" encoding="UTF-8"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rIdAc1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/aFChunk" Target="afchunk1.docx"/>
      </Relationships>`
    );
    mainDocx.file(
      'word/document.xml',
      `<?xml version="1.0" encoding="UTF-8"?>
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
                  xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
        <w:body>
          <w:altChunk r:id="rIdAc1"/>
        </w:body>
      </w:document>`
    );

    const outerBuf = await mainDocx.generateAsync({ type: 'arraybuffer' });
    const resolvedBuf = await resolveDocxAltChunks(outerBuf);
    const resolvedZip = await JSZip.loadAsync(resolvedBuf);
    const resolvedXml = await resolvedZip.file('word/document.xml')!.async('string');

    expect(resolvedXml).not.toContain('altChunk');
    expect(resolvedXml).toContain('牙齒的切面構造');

    const extracted = await extractDocxDocument(resolvedBuf, 'altchunk_test');
    const paper = buildExamPaperRecordFromBlocks(
      'altchunk_test',
      '2627_F4_T1_題目和答案.docx',
      'docx',
      extracted,
      { role: 'draft', defaultAcademicYear: '2026-2027', defaultSubject: '生物' }
    );

    expect(paper.questions.length).toBe(1);
    expect(paper.questions[0].stemText).toContain('牙齒的切面構造');
    expect(paper.questions[0].images.length).toBe(1);
  });
});
