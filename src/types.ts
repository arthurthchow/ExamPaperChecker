export type PaperRole = 'bank' | 'draft';

export type GradeLevel = 'S1' | 'S2' | 'S3' | 'S4' | 'S5' | 'S6' | '跨年級';

export type AssessmentType =
  | '統測一'
  | '統測二'
  | '上學期考試'
  | '下學期／期終考試'
  | '中六模擬試'
  | '階段評估'
  | '其他試卷';

export type PaperVariant = 'cq' | 'cs' | 'cb';

export interface PdfQuestionHighlightBox {
  pageNum: number; // 1-based
  // Normalized percentages (0 - 100) relative to the PDF page width & height
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
}

export interface PdfPageSnapshot {
  pageNum: number;
  width: number;
  height: number;
  imageDataUrl: string;
  isCoverPage?: boolean;
}

export interface FormattedDocRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  sup?: boolean;
  sub?: boolean;
  isFormula?: boolean;
}

export interface FormattedDocBlock {
  kind: 'paragraph' | 'table' | 'image';
  align?: 'left' | 'center' | 'right' | 'justify';
  fontSizePt?: number;
  isBoldHeading?: boolean;
  isPageBreakBefore?: boolean;
  isCoverBlock?: boolean;
  runs?: FormattedDocRun[];
  tableRows?: string[][];
  images?: EmbeddedImageAsset[];
  linkedQuestionId?: string;
  linkedSourceBlockId?: string;
}

export interface EmbeddedImageAsset {
  id: string;
  name: string;
  sha256: string;
  dHash: string; // 16-char hex representing 64-bit perceptual difference hash
  width: number;
  height: number;
  thumbnailDataUrl?: string;
  isDecorative?: boolean;
}

export interface SourcePassageBlock {
  id: string;
  label: string;
  text: string;
  normalizedText: string;
  images: EmbeddedImageAsset[];
}

export interface MCOptionItem {
  label: string;
  text: string;
  normalizedText: string;
}

export interface ExtractedEntities {
  numbers: string[];
  units: string[];
  variables: string[];
  names: string[];
}

export interface ParsedQuestion {
  id: string;
  paperId: string;
  sectionLabel?: string;
  questionNumber: string;
  parentQuestionNumber?: string;
  questionType: 'mc' | 'subquestion' | 'source_response' | 'structured';
  languageMode: 'zh' | 'en' | 'bilingual';
  stemText: string; // Combined display stem (includes parent stem if subquestion)
  ownText: string; // Specific prompt text of this question/subquestion
  parentContextText?: string;
  formulas: string[];
  tables: string[][][];
  mcOptions: MCOptionItem[];
  marks?: string;
  sourceBlockId?: string;
  sourceLabel?: string;
  sourcePassagePreview?: string;
  images: EmbeddedImageAsset[];
  pdfBoxes?: PdfQuestionHighlightBox[];
  // Precomputed normalized channels for instant in-memory matching
  normFull: string;
  normZh: string;
  normEn: string;
  skeletonText: string;
  substantiveTokens: string[];
  extractedEntities: ExtractedEntities;
}

export interface ExamPaperRecord {
  id: string;
  fileName: string;
  fileFormat: 'docx' | 'pdf' | 'sample' | 'json-bank';
  role: PaperRole;
  academicYear: string; // Format: "YYYY-YYYY", e.g. "2025-2026"
  grade: GradeLevel;
  subject: string;
  assessmentType: AssessmentType;
  paperCode: string; // e.g. "卷一", "卷二", "全卷"
  paperVariant?: PaperVariant; // cq=問題卷, cs=答案卷, cb=題目連答案
  importedAt: string;
  sourceBlocks: SourcePassageBlock[];
  questions: ParsedQuestion[];
  pdfPages?: PdfPageSnapshot[];
  formattedBlocks?: FormattedDocBlock[];
  totalImagesCount: number;
  parseWarnings?: string[];
}

export type SimilarityLevel = 'red' | 'yellow' | 'blue';

export type MatchScope =
  | 'bank_past_3yr'
  | 'bank_current_yr_completed'
  | 'bank_older_than_3yr'
  | 'peer_draft';

export interface EntityMutationPair {
  category: '數值' | '單位' | '變數' | '人名／代稱';
  draftVal: string;
  targetVal: string;
}

export interface MCOptionMapping {
  draftLabel: string;
  targetLabel: string;
  similarity: number;
}

export interface SimilarityMatch {
  id: string;
  level: SimilarityLevel;
  matchScope: MatchScope;
  score: number; // 0 - 100
  reasons: string[];
  draftPaperId: string;
  draftQuestionId: string;
  targetPaperId: string;
  targetQuestionId: string;
  details: {
    textSimilarity: number;
    mcOptionSetSimilarity?: number;
    mcOptionShuffled?: boolean;
    mcOptionMapping?: MCOptionMapping[];
    skeletonSimilarity: number;
    entityChanges?: EntityMutationPair[];
    passageSimilarity?: number;
    matchedPassageExcerpt?: string;
    imageMatch?: {
      draftImage: EmbeddedImageAsset;
      targetImage: EmbeddedImageAsset;
      similarity: number;
    };
  };
}

export type ReviewDecisionStatus = 'pending' | 'revised' | 'confirmed_distinct';

export interface ReviewRecord {
  matchId: string;
  status: ReviewDecisionStatus;
  note: string;
  updatedAt: string;
}

export interface SubjectQuestionBankJson {
  schemaVersion: 'hk-exam-bank-v1';
  subject: string;
  schoolName: string;
  baseAcademicYear: string;
  exportedAt: string;
  papers: ExamPaperRecord[];
}

export interface CheckerThresholds {
  redSimilarity: number; // default 0.76
  yellowSkeletonSimilarity: number; // default 0.78
  bluePassageSimilarity: number; // default 0.65
  blueImageSimilarity: number; // default 0.88
  includeOlderThan3Years: boolean; // default false
}

export const GRADE_LABELS: Record<GradeLevel, string> = {
  S1: '中一 (S1)',
  S2: '中二 (S2)',
  S3: '中三 (S3)',
  S4: '中四 (S4)',
  S5: '中五 (S5)',
  S6: '中六 (S6)',
  跨年級: '跨年級',
};

export const SUBJECT_PRESETS = [
  '中國語文',
  '英國語文',
  '數學',
  '公民與社會發展',
  '物理',
  '化學',
  '生物',
  '綜合科學',
  '中國歷史',
  '歷史',
  '地理',
  '經濟',
  '企業、會計與財務概論',
  '資訊及通訊科技',
] as const;

export const ASSESSMENT_TYPES: AssessmentType[] = [
  '統測一',
  '統測二',
  '上學期考試',
  '下學期／期終考試',
  '中六模擬試',
  '階段評估',
  '其他試卷',
];
