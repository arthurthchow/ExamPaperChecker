import {
  GRADE_LABELS,
  type AssessmentType,
  type GradeLevel,
  type MatchScope,
  type SimilarityLevel,
} from './types';

export type UiLang = 'zh' | 'en';

export const UI_TEXT = {
  zh: {
    brandTitle: '校卷易',
    brandSubtitle: '科務審卷查重平台・支援 Word (.docx)、電子版 PDF (.pdf)、ZIP 壓縮包及題庫 (.json)',
    bankBadge: (n: number) => `題庫 ${n} 份`,
    draftBadge: (n: number) => `草稿 ${n} 份`,
    readingStatus: (s: string) => `正在讀取試卷：${s}`,
    cancelUploadBtn: '取消讀取',
    clearAllFilesBtn: '全部清除',
    removeFileTitle: '移除此檔案',
    card1Title: '上傳歷年考題庫',
    card1Desc: '拖入或選取過往三年及本學年已考完試卷（.docx / .pdf / .zip），或載入科目題庫檔 (.json)。',
    card1Loaded: (n: number) => `已載入 ${n} 份歷屆試卷`,
    card1BtnFile: '選擇題庫檔案 / ZIP',
    card1BtnFolder: '匯入整個舊卷資料夾',
    card2Title: '上傳新的草稿',
    card2Desc: '拖入或選取本屆待審新卷草稿（.docx / .pdf / .zip），隨即以原版排版顯示查重螢光標記。',
    card2Loaded: (n: number) => `已載入 ${n} 份待審草稿`,
    card2BtnFile: '上傳新卷草稿 / ZIP',
    card2BtnEnter: '進入查重對照檢視',
    card3Title: '查看不同年份的考卷',
    card3Desc: '按學年與年級瀏覽歷屆試卷內容、一鍵篩除超過三年舊卷，或匯出科目題庫檔。',
    card3Btn: '查看各年份考卷',
    demoBtn: '載入跨年級示範試卷直接預覽查重效果',
    homeBtn: '首頁',
    backHomeBtn: '返回首頁',
    addDraftBtn: '再加入新卷',
    reportBtn: '審核報告與簽核匯出',
    matchOverview: '查重總覽',
    matchDetail: '相似題目對照詳情',
    allSources: '全部來源',
    hitsCount: (n: number) => `${n} 項命中`,
    overallSimHint: '本卷題目整體相似度（點擊左側螢光位置查看詳情）',
    filterAll: (n: number) => `全部 (${n})`,
    filterRed: (n: number) => `紅燈 ${n}`,
    filterYellow: (n: number) => `黃燈 ${n}`,
    filterBlue: (n: number) => `藍燈 ${n}`,
    noMatchesInFilter: '本卷在目前篩選條件下未發現重複項目。',
    matchedSourceLabel: '相似舊卷出處：',
    matchedQuestionShort: (qNum: string) => `命中第 ${qNum} 題`,
    pastPaperFallback: '歷屆試卷',
    fileLabel: '檔案：',
    reasonsLabel: '判定原因：',
    entityMutationLabel: '替換數值／變數／人名對照：',
    originalImageLabel: (pct: number) => `舊卷原配圖（吻合度 ${pct}%）`,
    reviewStatusLabel: '審卷處理狀態：',
    dismissMatchBtn: '誤判排除（取消此標記）',
    restoreMatchBtn: '復原此標記',
    dismissedSection: (n: number) => `已排除誤判（${n} 項）`,
    statusPending: '待審核',
    statusRevised: '已修改',
    statusDistinct: '非重複',
    notePlaceholder: '選填備註（將載入審核報告）',
    yearBrowserTitle: (n: number) => `歷屆各年份考卷題庫（共 ${n} 份）`,
    pruneOlderBtn: (n: number) => `一鍵篩除超過三年舊卷（${n}）`,
    exportBankBtn: '匯出題庫檔 (.json)',
    allYearsPill: (n: number) => `全部學年 (${n})`,
    emptyBankMsg: '尚未上傳任何歷年考卷。請返回首頁點擊「上傳歷年考題庫」。',
    selectPaperMsg: '請從左側選擇一份試卷以檢視內容。',
    over3YrTag: '超過三年',
    questionCountTag: (n: number) => `${n} 題`,
    coverPageBadge: '試卷封面頁（已自動排除查重）',
    backToCheckerBtn: '返回查重對照檢視',
    printA4Btn: '列印 A4 報告／另存 PDF',
    exportWordReportBtn: '匯出 Word 審核報告 (.docx)',
    exportingWordBtn: '正在建立 Word 檔案……',
  },
  en: {
    brandTitle: 'ExamPaperChecker',
    brandSubtitle: 'School Exam Moderation & Similarity Check · Supports .docx, .pdf, .zip & .json',
    bankBadge: (n: number) => `${n} Bank`,
    draftBadge: (n: number) => `${n} Drafts`,
    readingStatus: (s: string) => `Processing: ${s}`,
    cancelUploadBtn: 'Cancel',
    clearAllFilesBtn: 'Clear All',
    removeFileTitle: 'Remove file',
    card1Title: 'Upload Past Exam Bank',
    card1Desc: 'Drop or select past 3-year & completed papers (.docx / .pdf / .zip), or load a subject bank (.json).',
    card1Loaded: (n: number) => `${n} bank papers loaded`,
    card1BtnFile: 'Select Files / ZIP',
    card1BtnFolder: 'Import Past Paper Folder',
    card2Title: 'Upload New Drafts',
    card2Desc: 'Drop or select new exam drafts (.docx / .pdf / .zip) to inspect highlighted similarities in original layout.',
    card2Loaded: (n: number) => `${n} draft papers loaded`,
    card2BtnFile: 'Upload Drafts / ZIP',
    card2BtnEnter: 'Open Similarity View',
    card3Title: 'Browse Papers by Year',
    card3Desc: 'Browse past papers by academic year & form, prune papers older than 3 years, or export a .json bank.',
    card3Btn: 'Browse by Year',
    demoBtn: 'Load Cross-Form Sample Dataset to Preview',
    homeBtn: 'Home',
    backHomeBtn: 'Back Home',
    addDraftBtn: 'Add Draft',
    reportBtn: 'Audit Report & Sign-off',
    matchOverview: 'Match Overview',
    matchDetail: 'Match Detail',
    allSources: 'All Sources',
    hitsCount: (n: number) => `${n} matches`,
    overallSimHint: 'Overall similarity (click highlighted items on the left for details)',
    filterAll: (n: number) => `All (${n})`,
    filterRed: (n: number) => `Red ${n}`,
    filterYellow: (n: number) => `Yellow ${n}`,
    filterBlue: (n: number) => `Blue ${n}`,
    noMatchesInFilter: 'No duplicate items found under the current filter.',
    matchedSourceLabel: 'Matched Source: ',
    matchedQuestionShort: (qNum: string) => `Matched Q${qNum}`,
    pastPaperFallback: 'Past Paper',
    fileLabel: 'File: ',
    reasonsLabel: 'Detection Reasons:',
    entityMutationLabel: 'Substituted Values / Variables / Names:',
    originalImageLabel: (pct: number) => `Original Figure (${pct}% match)`,
    reviewStatusLabel: 'Moderation Status:',
    dismissMatchBtn: 'Dismiss as False Positive',
    restoreMatchBtn: 'Restore Highlight',
    dismissedSection: (n: number) => `Dismissed False Positives (${n})`,
    statusPending: 'Pending',
    statusRevised: 'Revised',
    statusDistinct: 'Distinct',
    notePlaceholder: 'Optional note (included in audit report)',
    yearBrowserTitle: (n: number) => `Past Exam Bank by Academic Year (${n} papers)`,
    pruneOlderBtn: (n: number) => `Prune >3 Years (${n})`,
    exportBankBtn: 'Export Bank (.json)',
    allYearsPill: (n: number) => `All Years (${n})`,
    emptyBankMsg: 'No past papers uploaded yet. Return Home and click "Upload Past Exam Bank".',
    selectPaperMsg: 'Select an exam paper on the left to inspect its contents.',
    over3YrTag: '>3 Years',
    questionCountTag: (n: number) => `${n} Qs`,
    coverPageBadge: 'Cover Page (Excluded from Check)',
    backToCheckerBtn: 'Back to Similarity View',
    printA4Btn: 'Print A4 / Save PDF',
    exportWordReportBtn: 'Export Word Report (.docx)',
    exportingWordBtn: 'Generating Word file...',
  },
} as const;

const EN_GRADES: Record<GradeLevel, string> = {
  S1: 'S1',
  S2: 'S2',
  S3: 'S3',
  S4: 'S4',
  S5: 'S5',
  S6: 'S6',
  跨年級: 'Cross-Form',
};

const EN_ASSESSMENT: Record<AssessmentType, string> = {
  統測一: 'Uniform Test 1',
  統測二: 'Uniform Test 2',
  上學期考試: '1st Term Exam',
  '下學期／期終考試': 'Final Exam',
  中六模擬試: 'S6 Mock Exam',
  階段評估: 'Assessment',
  其他試卷: 'Other Exam',
};

const EN_SUBJECTS: Record<string, string> = {
  中國語文: 'Chinese Language',
  英國語文: 'English Language',
  數學: 'Mathematics',
  公民與社會發展: 'Citizenship & Social Development',
  物理: 'Physics',
  化學: 'Chemistry',
  生物: 'Biology',
  綜合科學: 'Integrated Science',
  中國歷史: 'Chinese History',
  歷史: 'History',
  地理: 'Geography',
  經濟: 'Economics',
  '企業、會計與財務概論': 'BAFS',
  資訊及通訊科技: 'ICT',
  綜合示範題庫: 'Sample Multi-Subject',
};

const EN_LEVELS: Record<SimilarityLevel, string> = {
  red: 'Red · High / Exact Overlap',
  yellow: 'Yellow · Structural Similarity',
  blue: 'Blue · Passage / Figure Reuse',
};

const EN_SCOPES: Record<MatchScope, string> = {
  bank_past_3yr: 'Past 3-Year Exam Bank',
  bank_current_yr_completed: 'Current Year Completed Exam',
  bank_older_than_3yr: 'Older Than 3 Years',
  peer_draft: 'Peer Draft Cross-Check',
};

export function formatGrade(grade: GradeLevel, lang: UiLang): string {
  return lang === 'en' ? EN_GRADES[grade] ?? grade : GRADE_LABELS[grade];
}

export function formatAssessmentType(type: AssessmentType, lang: UiLang): string {
  return lang === 'en' ? EN_ASSESSMENT[type] ?? type : type;
}

export function formatSubject(subject: string, lang: UiLang): string {
  if (lang === 'zh') return subject;
  return EN_SUBJECTS[subject] ?? subject;
}

export function formatPaperCode(code: string, lang: UiLang): string {
  if (lang === 'zh') return code;
  if (code === '卷一') return 'Paper 1';
  if (code === '卷二') return 'Paper 2';
  if (code === '卷三') return 'Paper 3';
  if (code === '全卷') return 'Full Paper';
  return code;
}

export function formatLevelLabel(level: SimilarityLevel, lang: UiLang): string {
  if (lang === 'en') return EN_LEVELS[level];
  return level === 'red'
    ? '紅燈｜高度重複'
    : level === 'yellow'
      ? '黃燈｜結構相似'
      : '藍燈｜資料／圖表重用';
}

export function formatScopeLabel(scope: MatchScope, lang: UiLang): string {
  if (lang === 'en') return EN_SCOPES[scope];
  return scope === 'bank_past_3yr'
    ? '過往三學年題庫'
    : scope === 'bank_current_yr_completed'
      ? '本學年已考完試卷'
      : scope === 'bank_older_than_3yr'
        ? '超過三年舊卷'
        : '同屆新卷草稿互撞';
}

export function translateMatchReason(reason: string, lang: UiLang): string {
  if (lang === 'zh') return reason;

  let m = reason.match(/原題高度吻合（相似度\s*(\d+)%）/);
  if (m) return `Exact / near-exact question match (${m[1]}% similarity)`;

  m = reason.match(/題幹字眼高度相近／微調改寫（相似度\s*(\d+)%）/);
  if (m) return `Closely paraphrased question stem (${m[1]}% similarity)`;

  if (reason.includes('MC 選擇題選項順序打亂重排')) {
    return 'Multiple-choice options are shuffled/reordered';
  }

  m = reason.match(/同時重用相同配圖（(\d+)%）/);
  if (m) return `Also reuses identical/similar figure (${m[1]}%)`;

  m = reason.match(/題幹與算式結構相同（骨架吻合度\s*(\d+)%）/);
  if (m) return `Identical stem & formula skeleton (${m[1]}% structural match)`;

  m = reason.match(/僅替換數值／變數／人名（(.+)）/);
  if (m) return `Only numbers / variables / names changed (${m[1]})`;

  m = reason.match(/共用相同或相似配圖（(\d+)%）/);
  if (m) return `Shares identical or similar figure (${m[1]}%)`;

  m = reason.match(/重用相同閱讀篇章／史料或情境資料（資料吻合度\s*(\d+)%）/);
  if (m) return `Reuses same reading passage / source material (${m[1]}% match); questions are newly written`;

  m = reason.match(/重用相同或高度相似內嵌圖表（圖表吻合度\s*(\d+)%）/);
  if (m) return `Reuses identical or highly similar embedded figure (${m[1]}% match)`;

  m = reason.match(/重用相同或高度相似表格資料（表格吻合度\s*(\d+)%）/);
  if (m) return `Reuses identical or highly similar data table (${m[1]}% match)`;

  return reason;
}
