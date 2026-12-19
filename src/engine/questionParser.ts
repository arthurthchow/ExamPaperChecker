import type {
  AssessmentType,
  EmbeddedImageAsset,
  ExamPaperRecord,
  FormattedDocBlock,
  GradeLevel,
  MCOptionItem,
  PaperRole,
  PaperVariant,
  ParsedQuestion,
  PdfPageSnapshot,
  PdfQuestionHighlightBox,
  SourcePassageBlock,
} from '../types';
import type { RawDocBlock, RawExtractedDocument } from './docxParser';
import {
  buildStructuralSkeleton,
  extractMarksText,
  extractSubstantiveTokens,
  normalizeForComparison,
  splitLanguageChannels,
} from './textNormalizer';

export interface PaperMetadataHint {
  role: PaperRole;
  defaultAcademicYear: string;
  defaultSubject: string;
  relativePath?: string;
}

export function normalizeAcademicYearString(raw: string, fallback = '2026-2027'): string {
  const clean = raw.replace(/[／/–—~至]/g, '-').trim();

  // Match 2024-2025 or 2024-25
  const m4 = clean.match(/(20\d{2})\s*-\s*(20\d{2}|\d{2})/);
  if (m4) {
    const start = parseInt(m4[1], 10);
    const endRaw = m4[2];
    const end = endRaw.length === 2 ? 2000 + parseInt(endRaw, 10) : parseInt(endRaw, 10);
    if (end === start + 1) return `${start}-${end}`;
  }

  // Match 24-25 or 24/25
  const m2 = clean.match(/(?:^|[^\d])(2[0-9])\s*-\s*(2[1-9]|30)(?:[^\d]|$)/);
  if (m2) {
    const s = 2000 + parseInt(m2[1], 10);
    const e = 2000 + parseInt(m2[2], 10);
    if (e === s + 1) return `${s}-${e}`;
  }

  // Match compact 4-digit year code like "2425" or "2526"
  const mCompact = clean.match(/(?:^|[^\d])(2[0-9])(2[1-9])(?:[^\d]|$)/);
  if (mCompact) {
    const s = 2000 + parseInt(mCompact[1], 10);
    const e = 2000 + parseInt(mCompact[2], 10);
    if (e === s + 1) return `${s}-${e}`;
  }

  // Single 4-digit year e.g. "2025"
  const mSingle = clean.match(/(202\d)/);
  if (mSingle) {
    const yr = parseInt(mSingle[1], 10);
    return `${yr}-${yr + 1}`;
  }

  return fallback;
}

const SUBJECT_CODE_MAP: Record<string, string> = {
  bio: '生物',
  biol: '生物',
  che: '化學',
  chem: '化學',
  phy: '物理',
  phys: '物理',
  mat: '數學',
  math: '數學',
  chi: '中國語文',
  chin: '中國語文',
  eng: '英國語文',
  engl: '英國語文',
  chs: '中國歷史',
  chist: '中國歷史',
  his: '歷史',
  hist: '歷史',
  geo: '地理',
  geog: '地理',
  eco: '經濟',
  econ: '經濟',
  baf: '企業、會計與財務概論',
  bafs: '企業、會計與財務概論',
  ict: '資訊及通訊科技',
  csd: '公民與社會發展',
  ls: '公民與社會發展',
  is: '綜合科學',
  sci: '綜合科學',
  isci: '綜合科學',
};

const TERM_CODE_MAP: Record<string, AssessmentType> = {
  '01': '上學期考試',
  '02': '下學期／期終考試',
  '03': '統測一',
  '04': '統測二',
  '05': '中六模擬試',
};

export function parseSchoolEncodedFileName(fileName: string): {
  academicYear: string;
  grade: GradeLevel;
  subject: string;
  assessmentType: AssessmentType;
  paperCode: string;
  paperVariant?: PaperVariant;
} | null {
  const baseName = fileName.replace(/\.[^.]+$/, '').trim();
  // Format example: 0501biol0124cb
  // 05 = S5, 01 = Term 1, biol = Biology, 01 = Paper 1, 24 = 2024-2025, cb = Q+A
  const m = baseName.match(/^(0[1-6])(0[1-9])([a-z]{2,6})(0[1-9])(\d{2})(cq|cs|cb)?(?:$|[^a-z0-9])/i);
  if (!m) return null;

  const gradeCode = m[1];
  const termCode = m[2];
  const subjCode = m[3].toLowerCase();
  const paperNumCode = parseInt(m[4], 10);
  const yearShort = parseInt(m[5], 10);
  const variant = m[6]?.toLowerCase() as PaperVariant | undefined;

  const grade = `S${parseInt(gradeCode, 10)}` as GradeLevel;
  const assessmentType = TERM_CODE_MAP[termCode] ?? '上學期考試';
  const subject = SUBJECT_CODE_MAP[subjCode] ?? subjCode.toUpperCase();
  const paperCode =
    paperNumCode === 1 ? '卷一' : paperNumCode === 2 ? '卷二' : paperNumCode === 3 ? '卷三' : `卷${paperNumCode}`;
  const startYear = 2000 + yearShort;
  const academicYear = `${startYear}-${startYear + 1}`;

  return {
    academicYear,
    grade,
    subject,
    assessmentType,
    paperCode,
    paperVariant: variant,
  };
}

export function inferMetadataFromNameAndHeader(
  fileName: string,
  headerSample: string,
  hint: PaperMetadataHint
): {
  academicYear: string;
  grade: GradeLevel;
  subject: string;
  assessmentType: AssessmentType;
  paperCode: string;
  paperVariant?: PaperVariant;
} {
  const schoolEncoded = parseSchoolEncodedFileName(fileName);
  if (schoolEncoded) {
    return schoolEncoded;
  }

  const combinedPath = `${hint.relativePath ?? ''} ${fileName}`;
  const combinedAll = `${combinedPath} ${headerSample}`;

  // 1. Academic Year
  const academicYear = normalizeAcademicYearString(combinedAll, hint.defaultAcademicYear);

  // 2. Grade Level (S1 - S6)
  let grade: GradeLevel = 'S4';
  const gradePatterns: [RegExp, GradeLevel][] = [
    [/(?:中六|S\.?6|F\.?6|Form\s*6|Secondary\s*6)/i, 'S6'],
    [/(?:中五|S\.?5|F\.?5|Form\s*5|Secondary\s*5)/i, 'S5'],
    [/(?:中四|S\.?4|F\.?4|Form\s*4|Secondary\s*4)/i, 'S4'],
    [/(?:中三|S\.?3|F\.?3|Form\s*3|Secondary\s*3)/i, 'S3'],
    [/(?:中二|S\.?2|F\.?2|Form\s*2|Secondary\s*2)/i, 'S2'],
    [/(?:中一|S\.?1|F\.?1|Form\s*1|Secondary\s*1)/i, 'S1'],
  ];
  let foundGrade = false;
  for (const [re, g] of gradePatterns) {
    if (re.test(combinedPath)) {
      grade = g;
      foundGrade = true;
      break;
    }
  }
  if (!foundGrade) {
    for (const [re, g] of gradePatterns) {
      if (re.test(headerSample)) {
        grade = g;
        break;
      }
    }
  }

  // 3. Subject
  let subject = hint.defaultSubject || '數學';
  const subjectRules: [RegExp, string][] = [
    [/(?:中國歷史|中史|Chinese\s*History)/i, '中國歷史'],
    [/(?:中國語文|中文科|中文|Chinese\s*Language)/i, '中國語文'],
    [/(?:英國語文|英文科|英文|English\s*Language|\bENG\b)/i, '英國語文'],
    [/(?:公民與社會發展|公民科|公社|Citizenship)/i, '公民與社會發展'],
    [/(?:數學|Mathematics|\bMATH\b|\bM1\b|\bM2\b)/i, '數學'],
    [/(?:物理|Physics|\bPHY\b)/i, '物理'],
    [/(?:化學|Chemistry|\bCHEM\b)/i, '化學'],
    [/(?:生物|Biology|\bBIO\b)/i, '生物'],
    [/(?:綜合科學|科學科|Integrated\s*Science|\bIS\b)/i, '綜合科學'],
    [/(?:歷史科|世史|世界歷史|\bHistory\b)/i, '歷史'],
    [/(?:地理|Geography|\bGEOG\b)/i, '地理'],
    [/(?:經濟|Economics|\bECON\b)/i, '經濟'],
    [/(?:企業、會計與財務概論|企會財|\bBAFS\b)/i, '企業、會計與財務概論'],
    [/(?:資訊及通訊科技|電腦科|\bICT\b)/i, '資訊及通訊科技'],
  ];
  for (const [re, subj] of subjectRules) {
    if (re.test(combinedAll)) {
      subject = subj;
      break;
    }
  }

  // 4. Assessment Type
  let assessmentType: AssessmentType = '下學期／期終考試';
  if (/(?:模擬試|模擬考試|Mock\s*Exam|\bMock\b)/i.test(combinedAll)) {
    assessmentType = '中六模擬試';
  } else if (/(?:統測二|第二次統測|Uniform\s*Test\s*2|\bUT\s*2\b)/i.test(combinedAll)) {
    assessmentType = '統測二';
  } else if (/(?:統測|統一測驗|Uniform\s*Test|\bUT\s*1?\b)/i.test(combinedAll)) {
    assessmentType = '統測一';
  } else if (/(?:上學期|第一學期|期中|First\s*Term|1st\s*Term|Mid[\s-]*Year)/i.test(combinedAll)) {
    assessmentType = '上學期考試';
  } else if (/(?:下學期|期終|學年試|Final\s*Exam|Second\s*Term|2nd\s*Term|Annual\s*Exam)/i.test(combinedAll)) {
    assessmentType = '下學期／期終考試';
  }

  // 5. Paper Code
  let paperCode = '全卷';
  if (/(?:卷一|試卷一|Paper\s*(?:1|I\b)|\bP\.?1\b)/i.test(combinedAll)) {
    paperCode = '卷一';
  } else if (/(?:卷二|試卷二|Paper\s*(?:2|II\b)|\bP\.?2\b)/i.test(combinedAll)) {
    paperCode = '卷二';
  } else if (/(?:卷三|試卷三|Paper\s*(?:3|III\b)|\bP\.?3\b)/i.test(combinedAll)) {
    paperCode = '卷三';
  }

  return {
    academicYear,
    grade,
    subject,
    assessmentType,
    paperCode,
  };
}

const COVER_BOILERPLATE_RE =
  /^(?:考生須知|Instructions?\s+to\s+Candidates?|考試時間|Time\s+allowed|本試卷共|This\s+paper\s+consists\s+of|姓名\s*[:：]|Name\s*[:：]|班別\s*[:：]|Class\s*[:：]|學號\s*[:：]|Class\s+No|總分\s*[:：]|Total\s+Marks?|切勿翻閱|Do\s+not\s+turn\s+over|請在答題簿|Answer\s+ALL\s+questions|所有題目均須作答)/i;

const END_OF_PAPER_RE = /^(?:[-–—\s]*(?:全卷完|試卷完|完|END\s+OF\s+PAPER|END\s+OF\s+SECTION)[-–—\s]*)$/i;

const SECTION_HEADER_RE =
  /^(?:第[一二三四甲乙丙丁]部分|[甲乙丙丁]部|Section\s+[A-D1-4]|Part\s+[A-D1-4I]+)(?:[\s:：、.\-—(（].*)?$/i;

const SOURCE_HEADER_RE =
  /^(?:閱讀以下(?:文章|篇章|材料|段落|文字)|細閱以下(?:資料|文章|篇章)|以下為(?:一則|兩則)?資料|第[一二三]篇(?:閱讀篇章|材料)?|閱讀材料|資料\s*[一二三四五六甲乙丙丁A-F1-6]|Source\s+[A-F1-6]|Text\s+[1-6A-D]|Passage\s+[1-6A-D]|Extract\s+[1-6A-D]|Read\s+the\s+following\s+(?:passage|article|text|extract|source|information))(?:[\s:：、.\-—(（].*)?$/i;

// Main question start: "1. xxx", "Q1. xxx", "Question 12 xxx", "第 3 題 xxx"
const MAIN_Q_RE =
  /^(?:(?:Question|Q\.?)\s*(\d{1,3})[\.\):：\s]+|第\s*(\d{1,3})\s*題[\.\):：、\s]*|(\d{1,3})[\.\)、]\s+)(.*)$/i;

// Sub-question level 1: "(a) xxx" or "a) xxx" (avoid matching MC options A. B. C. D. in uppercase!)
const SUB_Q_ALPHA_RE = /^(?:\(([a-h])\)|([a-f])\))\s+(.*)$/;

// Sub-question level 2: "(i) xxx", "(ii) xxx", "(iii) xxx", "(iv) xxx"
const SUB_Q_ROMAN_RE = /^\((i{1,3}|iv|v|vi{0,3})\)\s+(.*)$/i;

// Inline or single-line MC Options e.g. "A. xxx   B. yyy   C. zzz   D. www" or "A. xxx"
function extractInlineMcOptions(line: string): MCOptionItem[] | null {
  // Check if line starts with A. / (A) / [A]
  if (!/^\s*(?:[\(\[]?[A-E][\.\)\]]|[A-E]\s{2,})\s*\S/i.test(line)) {
    // Also check if line starts with B. / C. / D. / E.
    if (!/^\s*[\(\[]?[A-E][\.\)\]]\s*\S/.test(line)) return null;
  }

  // Must match uppercase A-E option markers
  const markerRe = /(?:^|\s{2,}|\t)(?:[\(\[]([A-E])[\)\]]|([A-E])[\.\)])\s*/g;
  const matches: { label: string; start: number; contentStart: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = markerRe.exec(line)) !== null) {
    const label = (m[1] ?? m[2]).toUpperCase();
    const leadOffset = m[0].search(/\S/);
    matches.push({
      label,
      start: m.index + (leadOffset >= 0 ? leadOffset : 0),
      contentStart: m.index + m[0].length,
    });
  }

  if (matches.length === 0) return null;

  const items: MCOptionItem[] = [];
  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const nextStart = i + 1 < matches.length ? matches[i + 1].start : line.length;
    const optText = line.slice(cur.contentStart, nextStart).trim();
    if (optText) {
      items.push({
        label: cur.label,
        text: optText,
        normalizedText: normalizeForComparison(optText),
      });
    }
  }

  return items.length > 0 ? items : null;
}

interface WorkingSubQuestion {
  subLabel: string; // e.g. "(a)" or "(b)(i)"
  lines: string[];
  formulas: string[];
  tables: string[][][];
  images: EmbeddedImageAsset[];
  blockIndices: number[];
  pdfBoxes: PdfQuestionHighlightBox[];
}

interface WorkingMainQuestion {
  qNum: string;
  sectionLabel?: string;
  sourceBlock?: SourcePassageBlock;
  stemLines: string[];
  formulas: string[];
  tables: string[][][];
  images: EmbeddedImageAsset[];
  mcOptions: MCOptionItem[];
  subQuestions: WorkingSubQuestion[];
  blockIndices: number[];
  pdfBoxes: PdfQuestionHighlightBox[];
}

function isPredominantlyChinese(text: string): boolean {
  const cjk = (text.match(/[\u4e00-\u9fff]/g) ?? []).length;
  const enWords = (text.match(/\b[A-Za-z]{3,}\b/g) ?? []).length;
  return cjk >= 4 && cjk > enWords;
}

function isPredominantlyEnglish(text: string): boolean {
  const cjk = (text.match(/[\u4e00-\u9fff]/g) ?? []).length;
  const enWords = (text.match(/\b[A-Za-z]{3,}\b/g) ?? []).length;
  return enWords >= 3 && cjk <= 2;
}

function finalizeParsedQuestion(
  paperId: string,
  index: number,
  params: {
    questionNumber: string;
    parentQuestionNumber?: string;
    sectionLabel?: string;
    ownText: string;
    parentContextText?: string;
    formulas: string[];
    tables: string[][][];
    mcOptions: MCOptionItem[];
    images: EmbeddedImageAsset[];
    sourceBlock?: SourcePassageBlock;
    pdfBoxes?: PdfQuestionHighlightBox[];
  }
): ParsedQuestion {
  const combinedStem = params.parentContextText
    ? `${params.parentContextText}\n${params.ownText}`.trim()
    : params.ownText.trim();

  const formulaAppendix = params.formulas.length > 0 ? ` ${params.formulas.join(' ')}` : '';
  const tableAppendix =
    params.tables.length > 0
      ? ` ${params.tables.map((t) => t.map((r) => r.join(' ')).join(' ')).join(' ')}`
      : '';
  const mcAppendix =
    params.mcOptions.length > 0
      ? ` ${params.mcOptions.map((o) => o.text).join(' ')}`
      : '';

  // Note: For text & skeleton comparison of the question itself, we DO NOT include sourceBlock.text!
  // Keeping sourceBlock separate ensures reused reading passages trigger BLUE light (when questions are new)
  // rather than falsely triggering RED light!
  const comparisonTargetText = `${combinedStem}${formulaAppendix}${tableAppendix}${mcAppendix}`;

  const { languageMode, normFull, normZh, normEn } = splitLanguageChannels(comparisonTargetText);
  const { skeletonText, extractedEntities } = buildStructuralSkeleton(`${combinedStem}${formulaAppendix}`);
  const substantiveTokens = extractSubstantiveTokens(comparisonTargetText);
  const marks = extractMarksText(params.ownText) ?? extractMarksText(combinedStem);

  let questionType: ParsedQuestion['questionType'] = 'structured';
  if (params.mcOptions.length >= 2) {
    questionType = 'mc';
  } else if (params.parentQuestionNumber) {
    questionType = 'subquestion';
  } else if (params.sourceBlock) {
    questionType = 'source_response';
  }

  // Deduplicate images by sha256
  const uniqueImages: EmbeddedImageAsset[] = [];
  const seenSha = new Set<string>();
  for (const img of params.images) {
    if (!seenSha.has(img.sha256)) {
      seenSha.add(img.sha256);
      uniqueImages.push(img);
    }
  }

  return {
    id: `${paperId}_q_${index}`,
    paperId,
    sectionLabel: params.sectionLabel,
    questionNumber: params.questionNumber,
    parentQuestionNumber: params.parentQuestionNumber,
    questionType,
    languageMode,
    stemText: combinedStem,
    ownText: params.ownText.trim(),
    parentContextText: params.parentContextText?.trim(),
    formulas: Array.from(new Set(params.formulas)),
    tables: params.tables,
    mcOptions: params.mcOptions,
    marks,
    sourceBlockId: params.sourceBlock?.id,
    sourceLabel: params.sourceBlock?.label,
    sourcePassagePreview: params.sourceBlock
      ? params.sourceBlock.text.slice(0, 260) + (params.sourceBlock.text.length > 260 ? '……' : '')
      : undefined,
    images: uniqueImages,
    pdfBoxes: params.pdfBoxes && params.pdfBoxes.length > 0 ? params.pdfBoxes : undefined,
    normFull,
    normZh,
    normEn,
    skeletonText,
    substantiveTokens,
    extractedEntities,
  };
}

export function buildExamPaperRecordFromBlocks(
  paperId: string,
  fileName: string,
  fileFormat: ExamPaperRecord['fileFormat'],
  extracted: RawExtractedDocument & { pdfPages?: PdfPageSnapshot[] },
  hint: PaperMetadataHint
): ExamPaperRecord {
  const headerSample = extracted.blocks
    .slice(0, 14)
    .map((b) => b.text)
    .join(' ');
  const meta = inferMetadataFromNameAndHeader(fileName, headerSample, hint);

  // Detect Word cover page blocks (before first explicit page break when cover keywords appear and no section/question yet)
  const coverIndices = new Set<number>();
  const firstPageBreakIdx = extracted.blocks.findIndex((b, idx) => idx > 0 && b.isPageBreakBefore);
  if (firstPageBreakIdx > 0 && firstPageBreakIdx <= 28) {
    const preBreakText = extracted.blocks
      .slice(0, firstPageBreakIdx)
      .map((b) => b.text)
      .join('\n');
    if (
      COVER_BOILERPLATE_RE.test(preBreakText) ||
      /(?:考生須知|Instructions?\s+to\s+Candidates?|Time\s+allowed|Total\s+Marks?|姓名|班別)/i.test(preBreakText)
    ) {
      for (let i = 0; i < firstPageBreakIdx; i++) {
        coverIndices.add(i);
      }
    }
  }
  extracted.blocks.forEach((b, i) => {
    if (b.isCoverPage) coverIndices.add(i);
  });

  const formattedBlocks: FormattedDocBlock[] = extracted.blocks.map((b, i) => ({
    kind: b.kind === 'table' ? 'table' : 'paragraph',
    align: b.align,
    fontSizePt: b.fontSizePt,
    isBoldHeading: b.isBoldHeading,
    isPageBreakBefore: b.isPageBreakBefore,
    isCoverBlock: coverIndices.has(i),
    runs: b.runs ?? (b.text ? [{ text: b.text }] : []),
    tableRows: b.tableRows,
    images: b.images.length > 0 ? b.images : undefined,
  }));

  const sourceBlocks: SourcePassageBlock[] = [];
  const workingQuestions: WorkingMainQuestion[] = [];
  const sourceBlockIndices = new Map<string, number[]>();

  let currentSection: string | undefined;
  let activeSourceBlock: SourcePassageBlock | undefined;
  let collectingSource = false;
  let currentMainQ: WorkingMainQuestion | undefined;
  let currentAlphaSub = '';
  let seenFirstContent = false;

  function startSourceBlock(
    label: string,
    initialText: string,
    imgs: EmbeddedImageAsset[],
    blkIdx: number
  ): void {
    const src: SourcePassageBlock = {
      id: `${paperId}_src_${sourceBlocks.length + 1}`,
      label,
      text: initialText,
      normalizedText: normalizeForComparison(initialText),
      images: [...imgs],
    };
    sourceBlocks.push(src);
    sourceBlockIndices.set(src.id, [blkIdx]);
    activeSourceBlock = src;
    collectingSource = true;
    currentMainQ = undefined;
  }

  for (let bIdx = 0; bIdx < extracted.blocks.length; bIdx++) {
    const block = extracted.blocks[bIdx];

    // Skip cover page blocks completely during question extraction & duplicate checking!
    if (coverIndices.has(bIdx)) {
      continue;
    }

    const rawBlockText = block.text.trim();
    const blockBoxes = block.lineBoxes ?? [];

    if (END_OF_PAPER_RE.test(rawBlockText)) {
      collectingSource = false;
      currentMainQ = undefined;
      continue;
    }

    // Attach pure-image or table blocks cleanly
    if (block.kind === 'table' && block.tableRows) {
      if (collectingSource && activeSourceBlock) {
        activeSourceBlock.text += `\n${rawBlockText}`;
        activeSourceBlock.normalizedText = normalizeForComparison(activeSourceBlock.text);
        activeSourceBlock.images.push(...block.images);
        sourceBlockIndices.get(activeSourceBlock.id)?.push(bIdx);
      } else if (currentMainQ) {
        if (currentMainQ.subQuestions.length > 0) {
          const lastSub = currentMainQ.subQuestions[currentMainQ.subQuestions.length - 1];
          lastSub.tables.push(block.tableRows);
          lastSub.images.push(...block.images);
          lastSub.formulas.push(...block.formulas);
          lastSub.blockIndices.push(bIdx);
        } else {
          currentMainQ.tables.push(block.tableRows);
          currentMainQ.images.push(...block.images);
          currentMainQ.formulas.push(...block.formulas);
          currentMainQ.blockIndices.push(bIdx);
        }
      }
      continue;
    }

    // Split multi-line paragraphs so embedded linebreaks (\n) with "(a)" or "A." are parsed line-by-line
    const lines = rawBlockText ? rawBlockText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean) : [''];

    for (let lIdx = 0; lIdx < lines.length; lIdx++) {
      const line = lines[lIdx];
      const lineImages = lIdx === lines.length - 1 ? block.images : [];
      const lineFormulas = lIdx === 0 ? block.formulas : [];
      const linePdfBoxes = lIdx === 0 ? blockBoxes : [];

      if (!line && lineImages.length > 0) {
        if (collectingSource && activeSourceBlock) {
          activeSourceBlock.images.push(...lineImages);
          sourceBlockIndices.get(activeSourceBlock.id)?.push(bIdx);
        } else if (currentMainQ) {
          if (currentMainQ.subQuestions.length > 0) {
            const lastSub = currentMainQ.subQuestions[currentMainQ.subQuestions.length - 1];
            lastSub.images.push(...lineImages);
            lastSub.blockIndices.push(bIdx);
          } else {
            currentMainQ.images.push(...lineImages);
            currentMainQ.blockIndices.push(bIdx);
          }
        }
        continue;
      }

      if (!seenFirstContent && COVER_BOILERPLATE_RE.test(line)) {
        coverIndices.add(bIdx);
        formattedBlocks[bIdx].isCoverBlock = true;
        continue;
      }

      // 1. Section Header e.g. "甲部", "乙部", "Section A"
      if (SECTION_HEADER_RE.test(line) && line.length <= 55) {
        seenFirstContent = true;
        currentSection = line;
        currentMainQ = undefined;
        collectingSource = false;
        activeSourceBlock = undefined;
        continue;
      }

      // 2. Reading Passage / Historical Data Source Header ("資料一", "Source A", "閱讀以下文章...")
      if (SOURCE_HEADER_RE.test(line)) {
        seenFirstContent = true;
        const labelMatch = line.match(
          /^(資料\s*[一二三四五六甲乙丙丁A-F1-6]|Source\s+[A-F1-6]|Text\s+[1-6A-D]|Passage\s+[1-6A-D]|第[一二三]篇)/i
        );
        const label = labelMatch ? labelMatch[1].trim() : line.slice(0, 24);
        startSourceBlock(label, line, lineImages, bIdx);
        continue;
      }

      // 3. Main Question Number e.g. "1. ...", "Q2. ...", "第 3 題 ..."
      const mainMatch = line.match(MAIN_Q_RE);
      if (mainMatch) {
        const qNum = (mainMatch[1] ?? mainMatch[2] ?? mainMatch[3]).trim();
        const restText = (mainMatch[4] ?? '').trim();

        seenFirstContent = true;
        collectingSource = false;
        currentAlphaSub = '';

        // Bilingual stacked twin detection
        const prevQ = workingQuestions[workingQuestions.length - 1];
        if (
          prevQ &&
          prevQ.qNum === qNum &&
          ((isPredominantlyChinese(prevQ.stemLines.join(' ')) && isPredominantlyEnglish(restText)) ||
            (isPredominantlyEnglish(prevQ.stemLines.join(' ')) && isPredominantlyChinese(restText)))
        ) {
          currentMainQ = prevQ;
          currentMainQ.stemLines.push(restText);
          currentMainQ.formulas.push(...lineFormulas);
          currentMainQ.images.push(...lineImages);
          currentMainQ.blockIndices.push(bIdx);
          currentMainQ.pdfBoxes.push(...linePdfBoxes);
          continue;
        }

        currentMainQ = {
          qNum,
          sectionLabel: currentSection,
          sourceBlock: activeSourceBlock,
          stemLines: restText ? [restText] : [],
          formulas: [...lineFormulas],
          tables: [],
          images: [...lineImages],
          mcOptions: [],
          subQuestions: [],
          blockIndices: [bIdx],
          pdfBoxes: [...linePdfBoxes],
        };
        workingQuestions.push(currentMainQ);
        continue;
      }

      // 4. Inside an active Main Question: check MC options or Sub-questions (a)(b)(i)(ii)
      if (currentMainQ) {
        // 4a. MC Options A. / B. / C. / D.
        const mcOpts = extractInlineMcOptions(line);
        if (mcOpts && currentMainQ.subQuestions.length === 0) {
          for (const opt of mcOpts) {
            const existing = currentMainQ.mcOptions.find((o) => o.label === opt.label);
            if (existing) {
              existing.text = `${existing.text} / ${opt.text}`;
              existing.normalizedText = normalizeForComparison(existing.text);
            } else {
              currentMainQ.mcOptions.push(opt);
            }
          }
          currentMainQ.images.push(...lineImages);
          currentMainQ.formulas.push(...lineFormulas);
          currentMainQ.blockIndices.push(bIdx);
          currentMainQ.pdfBoxes.push(...linePdfBoxes);
          continue;
        }

        // 4b. Sub-question (a), (b), (c)...
        const alphaMatch = line.match(SUB_Q_ALPHA_RE);
        if (alphaMatch) {
          const letter = (alphaMatch[1] ?? alphaMatch[2]).toLowerCase();
          const subText = alphaMatch[3].trim();
          currentAlphaSub = `(${letter})`;

          const existingSub = currentMainQ.subQuestions.find((sq) => sq.subLabel === currentAlphaSub);
          if (
            existingSub &&
            ((isPredominantlyChinese(existingSub.lines.join(' ')) && isPredominantlyEnglish(subText)) ||
              (isPredominantlyEnglish(existingSub.lines.join(' ')) && isPredominantlyChinese(subText)))
          ) {
            existingSub.lines.push(`(${letter}) ${subText}`);
            existingSub.formulas.push(...lineFormulas);
            existingSub.images.push(...lineImages);
            existingSub.blockIndices.push(bIdx);
            existingSub.pdfBoxes.push(...linePdfBoxes);
          } else {
            currentMainQ.subQuestions.push({
              subLabel: currentAlphaSub,
              lines: [`(${letter}) ${subText}`],
              formulas: [...lineFormulas],
              tables: [],
              images: [...lineImages],
              blockIndices: [bIdx],
              pdfBoxes: [...linePdfBoxes],
            });
          }
          continue;
        }

        // 4c. Roman Sub-sub-question (i), (ii), (iii)...
        const romanMatch = line.match(SUB_Q_ROMAN_RE);
        if (romanMatch && (currentAlphaSub || currentMainQ.subQuestions.length > 0)) {
          const roman = romanMatch[1].toLowerCase();
          const subText = romanMatch[2].trim();
          const fullSubLabel = currentAlphaSub ? `${currentAlphaSub}(${roman})` : `(${roman})`;

          const existingRoman = currentMainQ.subQuestions.find((sq) => sq.subLabel === fullSubLabel);
          if (
            existingRoman &&
            ((isPredominantlyChinese(existingRoman.lines.join(' ')) && isPredominantlyEnglish(subText)) ||
              (isPredominantlyEnglish(existingRoman.lines.join(' ')) && isPredominantlyChinese(subText)))
          ) {
            existingRoman.lines.push(`(${roman}) ${subText}`);
            existingRoman.formulas.push(...lineFormulas);
            existingRoman.images.push(...lineImages);
            existingRoman.blockIndices.push(bIdx);
            existingRoman.pdfBoxes.push(...linePdfBoxes);
          } else {
            currentMainQ.subQuestions.push({
              subLabel: fullSubLabel,
              lines: [`(${roman}) ${subText}`],
              formulas: [...lineFormulas],
              tables: [],
              images: [...lineImages],
              blockIndices: [bIdx],
              pdfBoxes: [...linePdfBoxes],
            });
          }
          continue;
        }

        // 4d. Continuation line
        if (currentMainQ.subQuestions.length > 0) {
          const lastSub = currentMainQ.subQuestions[currentMainQ.subQuestions.length - 1];
          lastSub.lines.push(line);
          lastSub.formulas.push(...lineFormulas);
          lastSub.images.push(...lineImages);
          lastSub.blockIndices.push(bIdx);
          lastSub.pdfBoxes.push(...linePdfBoxes);
        } else if (currentMainQ.mcOptions.length > 0 && currentMainQ.mcOptions.length < 4) {
          const lastOpt = currentMainQ.mcOptions[currentMainQ.mcOptions.length - 1];
          lastOpt.text += ` ${line}`;
          lastOpt.normalizedText = normalizeForComparison(lastOpt.text);
          currentMainQ.images.push(...lineImages);
          currentMainQ.blockIndices.push(bIdx);
          currentMainQ.pdfBoxes.push(...linePdfBoxes);
        } else {
          currentMainQ.stemLines.push(line);
          currentMainQ.formulas.push(...lineFormulas);
          currentMainQ.images.push(...lineImages);
          currentMainQ.blockIndices.push(bIdx);
          currentMainQ.pdfBoxes.push(...linePdfBoxes);
        }
        continue;
      }

      // 5. Collecting an active reading passage / source material
      if (collectingSource && activeSourceBlock) {
        activeSourceBlock.text += `\n${line}`;
        activeSourceBlock.normalizedText = normalizeForComparison(activeSourceBlock.text);
        activeSourceBlock.images.push(...lineImages);
        sourceBlockIndices.get(activeSourceBlock.id)?.push(bIdx);
        continue;
      }

      // 6. Unnumbered long prose paragraph
      if (
        line.length >= 95 &&
        !COVER_BOILERPLATE_RE.test(line) &&
        !/^(?:注意|Note|Instructions)/i.test(line)
      ) {
        seenFirstContent = true;
        startSourceBlock(currentSection ? `${currentSection}篇章` : '閱讀篇章／資料', line, lineImages, bIdx);
      }
    }
  }

  // Link source blocks to formattedBlocks
  for (const [srcId, idxs] of sourceBlockIndices.entries()) {
    for (const idx of idxs) {
      if (formattedBlocks[idx]) formattedBlocks[idx].linkedSourceBlockId = srcId;
    }
  }

  // Convert workingQuestions into finalized ParsedQuestions and link formattedBlocks
  const parsedQuestions: ParsedQuestion[] = [];
  let qSeq = 0;

  function mergePageBoxes(boxes: PdfQuestionHighlightBox[]): PdfQuestionHighlightBox[] {
    if (boxes.length === 0) return [];
    const byPage = new Map<number, PdfQuestionHighlightBox[]>();
    for (const b of boxes) {
      const arr = byPage.get(b.pageNum) ?? [];
      arr.push(b);
      byPage.set(b.pageNum, arr);
    }
    const merged: PdfQuestionHighlightBox[] = [];
    for (const [pageNum, list] of byPage.entries()) {
      const minX = Math.min(...list.map((b) => b.xPct));
      const minY = Math.min(...list.map((b) => b.yPct));
      const maxX = Math.max(...list.map((b) => b.xPct + b.wPct));
      const maxY = Math.max(...list.map((b) => b.yPct + b.hPct));
      merged.push({
        pageNum,
        xPct: Math.max(2, minX - 1),
        yPct: Math.max(1, minY - 0.5),
        wPct: Math.min(96 - Math.max(2, minX - 1), maxX - minX + 2),
        hPct: Math.min(98 - Math.max(1, minY - 0.5), maxY - minY + 1),
      });
    }
    return merged;
  }

  for (const wq of workingQuestions) {
    const mainStem = wq.stemLines.join('\n').trim();

    if (wq.subQuestions.length === 0) {
      qSeq++;
      const pq = finalizeParsedQuestion(paperId, qSeq, {
        questionNumber: wq.qNum,
        sectionLabel: wq.sectionLabel,
        ownText: mainStem || `(題號 ${wq.qNum})`,
        formulas: wq.formulas,
        tables: wq.tables,
        mcOptions: wq.mcOptions,
        images: wq.images,
        sourceBlock: wq.sourceBlock,
        pdfBoxes: mergePageBoxes(wq.pdfBoxes),
      });
      parsedQuestions.push(pq);
      for (const idx of wq.blockIndices) {
        if (formattedBlocks[idx] && !formattedBlocks[idx].linkedQuestionId) {
          formattedBlocks[idx].linkedQuestionId = pq.id;
        }
      }
    } else {
      for (let sIdx = 0; sIdx < wq.subQuestions.length; sIdx++) {
        const sq = wq.subQuestions[sIdx];
        qSeq++;
        const combinedImgs = sIdx === 0 ? [...wq.images, ...sq.images] : [...sq.images];
        const pq = finalizeParsedQuestion(paperId, qSeq, {
          questionNumber: `${wq.qNum}${sq.subLabel}`,
          parentQuestionNumber: wq.qNum,
          sectionLabel: wq.sectionLabel,
          ownText: sq.lines.join('\n'),
          parentContextText: mainStem || undefined,
          formulas: [...wq.formulas, ...sq.formulas],
          tables: sIdx === 0 ? [...wq.tables, ...sq.tables] : sq.tables,
          mcOptions: [],
          images: combinedImgs,
          sourceBlock: wq.sourceBlock,
          pdfBoxes: mergePageBoxes(sq.pdfBoxes.length > 0 ? sq.pdfBoxes : wq.pdfBoxes),
        });
        parsedQuestions.push(pq);
        if (sIdx === 0) {
          for (const idx of wq.blockIndices) {
            if (formattedBlocks[idx] && !formattedBlocks[idx].linkedQuestionId) {
              formattedBlocks[idx].linkedQuestionId = pq.id;
            }
          }
        }
        for (const idx of sq.blockIndices) {
          if (formattedBlocks[idx]) {
            formattedBlocks[idx].linkedQuestionId = pq.id;
          }
        }
      }
    }
  }

  // Fallback if unnumbered
  if (parsedQuestions.length === 0 && extracted.blocks.length > 0) {
    for (let bIdx = 0; bIdx < extracted.blocks.length; bIdx++) {
      if (coverIndices.has(bIdx)) continue;
      const blk = extracted.blocks[bIdx];
      const txt = blk.text.trim();
      if (txt.length >= 18 && !COVER_BOILERPLATE_RE.test(txt) && !END_OF_PAPER_RE.test(txt)) {
        qSeq++;
        const pq = finalizeParsedQuestion(paperId, qSeq, {
          questionNumber: `${qSeq}`,
          ownText: txt,
          formulas: blk.formulas,
          tables: blk.tableRows ? [blk.tableRows] : [],
          mcOptions: [],
          images: blk.images,
          pdfBoxes: blk.lineBoxes ? mergePageBoxes(blk.lineBoxes) : undefined,
        });
        parsedQuestions.push(pq);
        if (formattedBlocks[bIdx]) formattedBlocks[bIdx].linkedQuestionId = pq.id;
      }
    }
  }

  return {
    id: paperId,
    fileName,
    fileFormat,
    role: hint.role,
    academicYear: meta.academicYear,
    grade: meta.grade,
    subject: meta.subject,
    assessmentType: meta.assessmentType,
    paperCode: meta.paperCode,
    paperVariant: meta.paperVariant,
    importedAt: new Date().toISOString(),
    sourceBlocks,
    questions: parsedQuestions,
    pdfPages: extracted.pdfPages,
    formattedBlocks,
    totalImagesCount: extracted.allImages.filter((i) => !i.isDecorative).length,
    parseWarnings: extracted.warnings.length > 0 ? extracted.warnings : undefined,
  };
}
