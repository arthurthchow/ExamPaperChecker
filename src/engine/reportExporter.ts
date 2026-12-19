import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import {
  GRADE_LABELS,
  type ExamPaperRecord,
  type MatchScope,
  type ReviewDecisionStatus,
  type ReviewRecord,
  type SimilarityLevel,
  type SimilarityMatch,
} from '../types';

export const LEVEL_LABELS: Record<SimilarityLevel, string> = {
  red: '紅燈｜高度重複',
  yellow: '黃燈｜結構相似',
  blue: '藍燈｜資料／圖表重用',
};

export const SCOPE_LABELS: Record<MatchScope, string> = {
  bank_past_3yr: '過往三學年題庫',
  bank_current_yr_completed: '本學年已考完試卷',
  bank_older_than_3yr: '超過三年舊卷',
  peer_draft: '同屆新卷草稿互撞',
};

export const REVIEW_STATUS_LABELS: Record<ReviewDecisionStatus, string> = {
  pending: '待審核處理',
  revised: '已修改題目',
  confirmed_distinct: '已確認非重複（准予保留）',
};

export interface AuditReportRenderModel {
  schoolName: string;
  subject: string;
  baseAcademicYear: string;
  generatedDateStr: string;
  filterDescription: string;
  draftPapers: ExamPaperRecord[];
  activeBankPapers: ExamPaperRecord[];
  summaryCounts: {
    totalVisible: number;
    redCount: number;
    yellowCount: number;
    blueCount: number;
    pendingCount: number;
    revisedCount: number;
    confirmedDistinctCount: number;
  };
  // Mirrors the exact order and expanded/collapsed state currently visible on screen (Rule 4!)
  visibleItems: {
    index: number;
    match: SimilarityMatch;
    draftPaper: ExamPaperRecord;
    targetPaper: ExamPaperRecord;
    draftQuestionText: string;
    draftQuestionNumber: string;
    draftMcOptionsText: string[];
    targetQuestionText: string;
    targetQuestionNumber: string;
    targetMcOptionsText: string[];
    review: ReviewRecord;
    isExpanded: boolean;
  }[];
  isDraftListExpanded: boolean;
  isBankListExpanded: boolean;
}

const THIN_BORDER = {
  top: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
  bottom: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
  left: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
  right: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
};

function makeCell(
  text: string,
  opts?: { bold?: boolean; fillHex?: string; colorHex?: string; widthPct?: number }
): TableCell {
  return new TableCell({
    width: opts?.widthPct ? { size: opts.widthPct, type: WidthType.PERCENTAGE } : undefined,
    borders: THIN_BORDER,
    shading: opts?.fillHex
      ? { type: ShadingType.CLEAR, color: 'auto', fill: opts.fillHex }
      : undefined,
    margins: { top: 90, bottom: 90, left: 120, right: 120 },
    children: text.split('\n').map(
      (line) =>
        new Paragraph({
          spacing: { after: 40 },
          children: [
            new TextRun({
              text: line,
              bold: opts?.bold,
              color: opts?.colorHex ?? '0F172A',
              size: 19, // 9.5pt
            }),
          ],
        })
    ),
  });
}

export async function generateWordAuditReportBlob(model: AuditReportRenderModel): Promise<Blob> {
  const children: (Paragraph | Table)[] = [];

  // 1. Report Title Header (identical order & labels to on-screen AuditReportView)
  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 80 },
      children: [
        new TextRun({
          text: model.schoolName ? `${model.schoolName}` : '校本科務審卷紀錄',
          bold: true,
          size: 26,
          color: '0F172A',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      heading: HeadingLevel.HEADING_1,
      spacing: { after: 180 },
      children: [
        new TextRun({
          text: '《試卷查重審核報告》',
          bold: true,
          size: 32,
          color: '0F172A',
        }),
      ],
    })
  );

  // 2. Basic Info Grid (identical field names to screen)
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            makeCell('科目', { bold: true, fillHex: 'F1F5F9', widthPct: 16 }),
            makeCell(model.subject || '未指定', { widthPct: 34 }),
            makeCell('審核基準學年', { bold: true, fillHex: 'F1F5F9', widthPct: 18 }),
            makeCell(model.baseAcademicYear, { widthPct: 32 }),
          ],
        }),
        new TableRow({
          children: [
            makeCell('查重報告日期', { bold: true, fillHex: 'F1F5F9', widthPct: 16 }),
            makeCell(model.generatedDateStr, { widthPct: 34 }),
            makeCell('當前顯示篩選條件', { bold: true, fillHex: 'F1F5F9', widthPct: 18 }),
            makeCell(model.filterDescription, { widthPct: 32 }),
          ],
        }),
        new TableRow({
          children: [
            makeCell('受檢本屆新卷數目', { bold: true, fillHex: 'F1F5F9', widthPct: 16 }),
            makeCell(
              `${model.draftPapers.length} 份（共 ${model.draftPapers.reduce((s, p) => s + p.questions.length, 0)} 題）`,
              { widthPct: 34 }
            ),
            makeCell('比對題庫涵蓋試卷', { bold: true, fillHex: 'F1F5F9', widthPct: 18 }),
            makeCell(
              `${model.activeBankPapers.length} 份（共 ${model.activeBankPapers.reduce((s, p) => s + p.questions.length, 0)} 題）`,
              { widthPct: 32 }
            ),
          ],
        }),
      ],
    })
  );

  // 3. Scope Lists (strictly honoring on-screen expanded/collapsed state!)
  children.push(
    new Paragraph({
      spacing: { before: 220, after: 80 },
      children: [
        new TextRun({
          text: `一、受檢新卷及比對題庫範圍${model.isDraftListExpanded || model.isBankListExpanded ? '' : '（清單已摺疊）'}`,
          bold: true,
          size: 23,
        }),
      ],
    })
  );

  if (model.isDraftListExpanded) {
    children.push(
      new Paragraph({
        spacing: { after: 60 },
        children: [new TextRun({ text: '受檢本屆新卷草稿清單：', bold: true, size: 20 })],
      })
    );
    for (const dp of model.draftPapers) {
      children.push(
        new Paragraph({
          spacing: { after: 40 },
          children: [
            new TextRun({
              text: `• [${dp.academicYear}｜${GRADE_LABELS[dp.grade]}｜${dp.assessmentType}｜${dp.paperCode}] ${dp.fileName}（共 ${dp.questions.length} 題）`,
              size: 19,
            }),
          ],
        })
      );
    }
  }

  if (model.isBankListExpanded) {
    children.push(
      new Paragraph({
        spacing: { before: 80, after: 60 },
        children: [new TextRun({ text: '納入比對之歷屆及本學年已考題庫清單：', bold: true, size: 20 })],
      })
    );
    for (const bp of model.activeBankPapers) {
      children.push(
        new Paragraph({
          spacing: { after: 40 },
          children: [
            new TextRun({
              text: `• [${bp.academicYear}｜${GRADE_LABELS[bp.grade]}｜${bp.assessmentType}｜${bp.paperCode}] ${bp.fileName}（共 ${bp.questions.length} 題）`,
              size: 19,
            }),
          ],
        })
      );
    }
  }

  // 4. Summary Statistics Table (identical order and labels to screen)
  children.push(
    new Paragraph({
      spacing: { before: 220, after: 80 },
      children: [new TextRun({ text: '二、查重結果與審核進度統計摘要', bold: true, size: 23 })],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            makeCell('紅燈｜高度重複', { bold: true, fillHex: 'FEF2F2', colorHex: '991B1B' }),
            makeCell('黃燈｜結構相似', { bold: true, fillHex: 'FFFBEB', colorHex: '92400E' }),
            makeCell('藍燈｜資料／圖表重用', { bold: true, fillHex: 'EFF6FF', colorHex: '1E40AF' }),
            makeCell('已修改題目', { bold: true, fillHex: 'ECFDF5', colorHex: '065F46' }),
            makeCell('已確認非重複', { bold: true, fillHex: 'F1F5F9', colorHex: '1E293B' }),
            makeCell('待審核處理', { bold: true, fillHex: 'FFF7ED', colorHex: '9A3412' }),
          ],
        }),
        new TableRow({
          children: [
            makeCell(`${model.summaryCounts.redCount} 項`, { bold: true }),
            makeCell(`${model.summaryCounts.yellowCount} 項`, { bold: true }),
            makeCell(`${model.summaryCounts.blueCount} 項`, { bold: true }),
            makeCell(`${model.summaryCounts.revisedCount} 項`),
            makeCell(`${model.summaryCounts.confirmedDistinctCount} 項`),
            makeCell(`${model.summaryCounts.pendingCount} 項`),
          ],
        }),
      ],
    })
  );

  // 5. Detailed Match Records (honoring exact per-item isExpanded state from the screen!)
  children.push(
    new Paragraph({
      spacing: { before: 240, after: 100 },
      children: [
        new TextRun({
          text: `三、查重比對與審核明細（共 ${model.visibleItems.length} 項）`,
          bold: true,
          size: 23,
        }),
      ],
    })
  );

  if (model.visibleItems.length === 0) {
    children.push(
      new Paragraph({
        spacing: { after: 160 },
        children: [
          new TextRun({
            text: '在當前篩選範圍內，受檢新卷未發現任何紅燈、黃燈或藍燈重複項目。',
            size: 20,
            color: '065F46',
          }),
        ],
      })
    );
  } else {
    for (const item of model.visibleItems) {
      const levelFill =
        item.match.level === 'red'
          ? 'FEF2F2'
          : item.match.level === 'yellow'
            ? 'FFFBEB'
            : 'EFF6FF';
      const levelColor =
        item.match.level === 'red'
          ? '991B1B'
          : item.match.level === 'yellow'
            ? '92400E'
            : '1E40AF';

      const draftMeta = `${item.draftPaper.academicYear}｜${GRADE_LABELS[item.draftPaper.grade]}｜${item.draftPaper.assessmentType}（${item.draftPaper.paperCode}）第 ${item.draftQuestionNumber} 題`;
      const targetMeta = `${item.targetPaper.academicYear}｜${GRADE_LABELS[item.targetPaper.grade]}｜${item.targetPaper.assessmentType}（${item.targetPaper.paperCode}）第 ${item.targetQuestionNumber} 題`;

      const rows: TableRow[] = [
        new TableRow({
          children: [
            makeCell(
              `#${item.index}  ${LEVEL_LABELS[item.match.level]}（吻合度 ${item.match.score}%）｜${SCOPE_LABELS[item.match.matchScope]}`,
              { bold: true, fillHex: levelFill, colorHex: levelColor, widthPct: 65 }
            ),
            makeCell(`審核狀態：${REVIEW_STATUS_LABELS[item.review.status]}`, {
              bold: true,
              fillHex: 'F8FAFC',
              widthPct: 35,
            }),
          ],
        }),
        new TableRow({
          children: [
            makeCell(`本屆新卷題目位置：${draftMeta}`, { widthPct: 50 }),
            makeCell(`命中對照試卷位置：${targetMeta}`, { widthPct: 50 }),
          ],
        }),
        new TableRow({
          children: [
            makeCell(`相似處判定原因：${item.match.reasons.join('；')}`, { widthPct: 65 }),
            makeCell(`審卷備註：${item.review.note || '—'}`, { widthPct: 35 }),
          ],
        }),
      ];

      // Mirror per-item expanded / collapsed state on screen!
      if (item.isExpanded) {
        const draftFull = [
          item.draftQuestionText,
          ...item.draftMcOptionsText,
        ]
          .filter(Boolean)
          .join('\n');
        const targetFull = [
          item.targetQuestionText,
          ...item.targetMcOptionsText,
        ]
          .filter(Boolean)
          .join('\n');

        rows.push(
          new TableRow({
            children: [
              makeCell(`【本屆新卷題目內容】\n${draftFull}`, { fillHex: 'FFFFFF', widthPct: 50 }),
              makeCell(`【命中舊卷／對照題目內容】\n${targetFull}`, { fillHex: 'F8FAFC', widthPct: 50 }),
            ],
          })
        );

        if (item.match.details.entityChanges && item.match.details.entityChanges.length > 0) {
          const mutationLine = item.match.details.entityChanges
            .map((e) => `[${e.category}] 舊題「${e.targetVal}」→ 新題「${e.draftVal}」`)
            .join('； ');
          rows.push(
            new TableRow({
              children: [
                makeCell(`數值／變數／人名替換對照：${mutationLine}`, { fillHex: 'FFFBEB', widthPct: 50 }),
                makeCell(
                  item.match.details.mcOptionMapping
                    ? `MC 選項對應：${item.match.details.mcOptionMapping.map((m) => `新 ${m.draftLabel} ↔ 舊 ${m.targetLabel}`).join('、')}`
                    : '算式與題幹骨架一致',
                  { fillHex: 'FFFBEB', widthPct: 50 }
                ),
              ],
            })
          );
        } else if (item.match.details.matchedPassageExcerpt) {
          rows.push(
            new TableRow({
              children: [
                makeCell(`共用閱讀篇章／史料摘錄：${item.match.details.matchedPassageExcerpt}`, {
                  fillHex: 'EFF6FF',
                  widthPct: 50,
                }),
                makeCell(
                  item.match.details.imageMatch
                    ? `共用內嵌圖表：${item.match.details.imageMatch.draftImage.name} ↔ ${item.match.details.imageMatch.targetImage.name}（${Math.round(item.match.details.imageMatch.similarity * 100)}%）`
                    : '篇章重用，題目提問屬新擬',
                  { fillHex: 'EFF6FF', widthPct: 50 }
                ),
              ],
            })
          );
        }
      }

      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows,
        }),
        new Paragraph({ spacing: { after: 140 }, children: [] })
      );
    }
  }

  // 6. Department Head Sign-off Block (identical field names and order to screen)
  children.push(
    new Paragraph({
      spacing: { before: 240, after: 80 },
      children: [new TextRun({ text: '四、科務審卷及科主任簽核欄', bold: true, size: 23 })],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            makeCell('擬題老師姓名及簽署', { bold: true, fillHex: 'F1F5F9', widthPct: 33 }),
            makeCell('審卷／對卷老師姓名及簽署', { bold: true, fillHex: 'F1F5F9', widthPct: 33 }),
            makeCell('科主任審核簽署', { bold: true, fillHex: 'F1F5F9', widthPct: 34 }),
          ],
        }),
        new TableRow({
          children: [
            makeCell('\n\n\n日期：____ 年 ____ 月 ____ 日', { widthPct: 33 }),
            makeCell('\n\n\n日期：____ 年 ____ 月 ____ 日', { widthPct: 33 }),
            makeCell('\n\n\n日期：____ 年 ____ 月 ____ 日', { widthPct: 34 }),
          ],
        }),
        new TableRow({
          children: [
            makeCell('科主任審核結論', { bold: true, fillHex: 'F1F5F9', widthPct: 33 }),
            makeCell(
              '□ 已審閱上述查重對照結果，確認試卷符合本科三年防撞題規定，准予付印。\n□ 須按審卷意見修訂標示題目後再行覆核。',
              { widthPct: 67 }
            ),
          ],
        }),
      ],
    })
  );

  const doc = new Document({
    sections: [
      {
        children,
      },
    ],
  });

  return Packer.toBlob(doc);
}
