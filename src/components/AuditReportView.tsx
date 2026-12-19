import React, { useMemo, useState } from 'react';
import {
  GRADE_LABELS,
  type CheckerThresholds,
  type ExamPaperRecord,
  type MatchScope,
  type ParsedQuestion,
  type ReviewDecisionStatus,
  type ReviewRecord,
  type SimilarityLevel,
  type SimilarityMatch,
} from '../types';
import {
  formatAssessmentType,
  formatGrade,
  formatLevelLabel,
  formatPaperCode,
  formatScopeLabel,
  formatSubject,
  translateMatchReason,
  UI_TEXT,
  type UiLang,
} from '../i18n';
import {
  generateWordAuditReportBlob,
  LEVEL_LABELS,
  REVIEW_STATUS_LABELS,
  SCOPE_LABELS,
  type AuditReportRenderModel,
} from '../engine/reportExporter';
import { classifyAcademicYearWindow } from '../engine/similarityEngine';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  FileDown,
  Printer,
} from 'lucide-react';

interface AuditReportViewProps {
  lang?: UiLang;
  onChangeLang?: (lang: UiLang) => void;
  schoolName: string;
  subject: string;
  baseAcademicYear: string;
  papers: ExamPaperRecord[];
  matches: SimilarityMatch[];
  reviews: Record<string, ReviewRecord>;
  levelFilter: 'all' | SimilarityLevel;
  scopeFilter: 'all' | MatchScope;
  statusFilter: 'all' | ReviewDecisionStatus;
  selectedDraftId: string;
  searchQuery: string;
  thresholds: CheckerThresholds;
  expandedMatchIds: Set<string>;
  onToggleExpandMatch: (id: string) => void;
  onExpandAllMatches: () => void;
  onCollapseAllMatches: () => void;
  onBackToWorkbench: () => void;
  onNotify: (msg: string) => void;
}

export const AuditReportView: React.FC<AuditReportViewProps> = ({
  lang = 'zh',
  onChangeLang,
  schoolName,
  subject,
  baseAcademicYear,
  papers,
  matches,
  reviews,
  levelFilter,
  scopeFilter,
  statusFilter,
  selectedDraftId,
  searchQuery,
  thresholds,
  expandedMatchIds,
  onToggleExpandMatch,
  onExpandAllMatches,
  onCollapseAllMatches,
  onBackToWorkbench,
  onNotify,
}) => {
  const [isDraftListExpanded, setIsDraftListExpanded] = useState(true);
  const [isBankListExpanded, setIsBankListExpanded] = useState(true);
  const [isExportingDocx, setIsExportingDocx] = useState(false);
  const t = UI_TEXT[lang];

  const paperMap = useMemo(() => new Map(papers.map((p) => [p.id, p])), [papers]);
  const questionMap = useMemo(() => {
    const m = new Map<string, ParsedQuestion>();
    for (const p of papers) {
      for (const q of p.questions) {
        m.set(q.id, q);
      }
    }
    return m;
  }, [papers]);

  const draftPapers = useMemo(() => {
    const allDrafts = papers.filter((p) => p.role === 'draft');
    if (selectedDraftId !== 'all') {
      return allDrafts.filter((p) => p.id === selectedDraftId);
    }
    return allDrafts;
  }, [papers, selectedDraftId]);

  const activeBankPapers = useMemo(
    () =>
      papers.filter((p) => {
        if (p.role !== 'bank') return false;
        const win = classifyAcademicYearWindow(p.academicYear, baseAcademicYear);
        return thresholds.includeOlderThan3Years || win !== 'older_than_3_years';
      }),
    [papers, baseAcademicYear, thresholds.includeOlderThan3Years]
  );

  // Build unified RenderModel used identically by Screen Preview, A4 Print, and Word (.docx) Export (Rule 4)
  const reportModel: AuditReportRenderModel = useMemo(() => {
    const qLower = searchQuery.trim().toLowerCase();
    const filtered = matches.filter((m) => {
      if (levelFilter !== 'all' && m.level !== levelFilter) return false;
      if (scopeFilter !== 'all' && m.matchScope !== scopeFilter) return false;
      if (
        selectedDraftId !== 'all' &&
        m.draftPaperId !== selectedDraftId &&
        !(m.matchScope === 'peer_draft' && m.targetPaperId === selectedDraftId)
      ) {
        return false;
      }
      const revStatus = reviews[m.id]?.status ?? 'pending';
      if (statusFilter !== 'all' && revStatus !== statusFilter) return false;
      if (qLower) {
        const dq = questionMap.get(m.draftQuestionId);
        const tq = questionMap.get(m.targetQuestionId);
        const dp = paperMap.get(m.draftPaperId);
        const tp = paperMap.get(m.targetPaperId);
        const hay = [
          dq?.stemText,
          tq?.stemText,
          dp?.fileName,
          tp?.fileName,
          ...m.reasons,
          reviews[m.id]?.note,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    });

    const filterParts: string[] = [];
    filterParts.push(levelFilter === 'all' ? '全部查重等級' : LEVEL_LABELS[levelFilter]);
    if (scopeFilter !== 'all') filterParts.push(SCOPE_LABELS[scopeFilter]);
    if (statusFilter !== 'all') filterParts.push(REVIEW_STATUS_LABELS[statusFilter]);
    if (searchQuery.trim()) filterParts.push(`關鍵字「${searchQuery.trim()}」`);

    const visibleItems: AuditReportRenderModel['visibleItems'] = [];
    let redCount = 0;
    let yellowCount = 0;
    let blueCount = 0;
    let pendingCount = 0;
    let revisedCount = 0;
    let confirmedDistinctCount = 0;

    filtered.forEach((m, idx) => {
      const dp = paperMap.get(m.draftPaperId);
      const tp = paperMap.get(m.targetPaperId);
      const dq = questionMap.get(m.draftQuestionId);
      const tq = questionMap.get(m.targetQuestionId);
      if (!dp || !tp || !dq || !tq) return;

      const rev: ReviewRecord = reviews[m.id] ?? {
        matchId: m.id,
        status: 'pending',
        note: '',
        updatedAt: '',
      };

      if (m.level === 'red') redCount++;
      else if (m.level === 'yellow') yellowCount++;
      else blueCount++;

      if (rev.status === 'revised') revisedCount++;
      else if (rev.status === 'confirmed_distinct') confirmedDistinctCount++;
      else pendingCount++;

      visibleItems.push({
        index: idx + 1,
        match: m,
        draftPaper: dp,
        targetPaper: tp,
        draftQuestionText: dq.stemText,
        draftQuestionNumber: dq.questionNumber,
        draftMcOptionsText: dq.mcOptions.map((o) => `${o.label}. ${o.text}`),
        targetQuestionText: tq.stemText,
        targetQuestionNumber: tq.questionNumber,
        targetMcOptionsText: tq.mcOptions.map((o) => `${o.label}. ${o.text}`),
        review: rev,
        isExpanded: expandedMatchIds.has(m.id),
      });
    });

    const now = new Date();
    const generatedDateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    return {
      schoolName: schoolName.trim(),
      subject: subject.trim(),
      baseAcademicYear,
      generatedDateStr,
      filterDescription: filterParts.join('・'),
      draftPapers,
      activeBankPapers,
      summaryCounts: {
        totalVisible: visibleItems.length,
        redCount,
        yellowCount,
        blueCount,
        pendingCount,
        revisedCount,
        confirmedDistinctCount,
      },
      visibleItems,
      isDraftListExpanded,
      isBankListExpanded,
    };
  }, [
    schoolName,
    subject,
    baseAcademicYear,
    draftPapers,
    activeBankPapers,
    matches,
    reviews,
    levelFilter,
    scopeFilter,
    statusFilter,
    selectedDraftId,
    searchQuery,
    expandedMatchIds,
    isDraftListExpanded,
    isBankListExpanded,
    paperMap,
    questionMap,
  ]);

  async function handleExportDocx() {
    try {
      setIsExportingDocx(true);
      const blob = await generateWordAuditReportBlob(reportModel);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const safeSubj = (subject || '科務').replace(/[\\/:*?"<>|]/g, '_');
      a.download = `${safeSubj}_${baseAcademicYear}_試卷查重審核報告.docx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify('已匯出《試卷查重審核報告》Word 檔案 (.docx)。');
    } catch {
      onNotify('匯出 Word 審核報告時發生問題，請改用列印／另存 PDF。');
    } finally {
      setIsExportingDocx(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Action Toolbar (Hidden when printing A4) */}
      <div className="no-print bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={onBackToWorkbench}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {t.backToCheckerBtn}
          </button>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {onChangeLang && (
            <div
              className="inline-flex items-center rounded-lg bg-slate-100 border border-slate-300 p-0.5"
              role="group"
              aria-label="Language"
            >
              <button
                type="button"
                onClick={() => onChangeLang('zh')}
                className={`px-2 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  lang === 'zh' ? 'bg-[#0F2744] text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                中
              </button>
              <button
                type="button"
                onClick={() => onChangeLang('en')}
                className={`px-2 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  lang === 'en' ? 'bg-[#0F2744] text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                EN
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={onExpandAllMatches}
            className="text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer"
          >
            {lang === 'en' ? 'Expand All' : '全部明細展開'}
          </button>
          <button
            type="button"
            onClick={onCollapseAllMatches}
            className="text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer"
          >
            {lang === 'en' ? 'Collapse All' : '全部明細摺疊'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-1.5 rounded-lg bg-[#0F2744] text-white hover:bg-[#193B66] cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            {t.printA4Btn}
          </button>
          <button
            type="button"
            disabled={isExportingDocx}
            onClick={handleExportDocx}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-1.5 rounded-lg bg-[#B8924A] text-white hover:bg-[#A6803B] disabled:opacity-60 cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5" />
            {isExportingDocx ? t.exportingWordBtn : t.exportWordReportBtn}
          </button>
        </div>
      </div>

      {/* A4 Document Sheet Preview */}
      <div className="print-only-container bg-white border border-[#CBD5E1] rounded-xl shadow-[0_8px_30px_rgba(15,39,68,0.08)] max-w-4xl mx-auto p-6 sm:p-10 text-slate-900 space-y-6">
        {/* Title Block */}
        <header className="text-center border-b-2 border-[#0F2744] pb-4">
          <div className="text-sm font-semibold text-slate-600 tracking-wide">
            {reportModel.schoolName || (lang === 'en' ? 'School Exam Moderation Record' : '校本科務審卷紀錄')}
          </div>
          <h1 className="font-academic-serif text-2xl font-bold text-[#0F2744] mt-1 tracking-wide">
            {lang === 'en' ? 'Exam Similarity Audit Report' : '《試卷查重審核報告》'}
          </h1>
        </header>

        {/* Basic Info Table (Exact same field names & order as Word export) */}
        <table className="w-full text-xs border-collapse border border-slate-300">
          <tbody>
            <tr>
              <th className="border border-slate-300 bg-slate-100 px-3 py-2 text-left font-semibold w-[17%]">
                科目
              </th>
              <td className="border border-slate-300 px-3 py-2 w-[33%]">
                {reportModel.subject || '未指定'}
              </td>
              <th className="border border-slate-300 bg-slate-100 px-3 py-2 text-left font-semibold w-[18%]">
                審核基準學年
              </th>
              <td className="border border-slate-300 px-3 py-2 w-[32%]">
                {reportModel.baseAcademicYear}
              </td>
            </tr>
            <tr>
              <th className="border border-slate-300 bg-slate-100 px-3 py-2 text-left font-semibold">
                查重報告日期
              </th>
              <td className="border border-slate-300 px-3 py-2">
                {reportModel.generatedDateStr}
              </td>
              <th className="border border-slate-300 bg-slate-100 px-3 py-2 text-left font-semibold">
                當前顯示篩選條件
              </th>
              <td className="border border-slate-300 px-3 py-2">
                {reportModel.filterDescription}
              </td>
            </tr>
            <tr>
              <th className="border border-slate-300 bg-slate-100 px-3 py-2 text-left font-semibold">
                受檢本屆新卷數目
              </th>
              <td className="border border-slate-300 px-3 py-2">
                {reportModel.draftPapers.length} 份（共{' '}
                {reportModel.draftPapers.reduce((s, p) => s + p.questions.length, 0)} 題）
              </td>
              <th className="border border-slate-300 bg-slate-100 px-3 py-2 text-left font-semibold">
                比對題庫涵蓋試卷
              </th>
              <td className="border border-slate-300 px-3 py-2">
                {reportModel.activeBankPapers.length} 份（共{' '}
                {reportModel.activeBankPapers.reduce((s, p) => s + p.questions.length, 0)} 題）
              </td>
            </tr>
          </tbody>
        </table>

        {/* Section 1: Scope Lists */}
        <section className="space-y-2.5">
          <h2 className="text-sm font-bold text-slate-900">
            一、受檢新卷及比對題庫範圍
            {!isDraftListExpanded && !isBankListExpanded ? '（清單已摺疊）' : ''}
          </h2>

          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <button
              type="button"
              onClick={() => setIsDraftListExpanded((v) => !v)}
              className="w-full px-3 py-2 bg-slate-50 text-left text-xs font-semibold text-slate-800 flex items-center justify-between cursor-pointer"
            >
              <span>受檢本屆新卷草稿清單（{reportModel.draftPapers.length} 份）</span>
              <span className="no-print text-slate-500 inline-flex items-center gap-1">
                {isDraftListExpanded ? (
                  <>
                    摺疊 <ChevronDown className="w-3.5 h-3.5" />
                  </>
                ) : (
                  <>
                    展開 <ChevronRight className="w-3.5 h-3.5" />
                  </>
                )}
              </span>
            </button>
            {isDraftListExpanded && (
              <ul className="px-4 py-2 text-xs text-slate-700 space-y-1 list-disc list-inside bg-white">
                {reportModel.draftPapers.map((dp) => (
                  <li key={dp.id}>
                    [{dp.academicYear}｜{GRADE_LABELS[dp.grade]}｜{dp.assessmentType}｜{dp.paperCode}]{' '}
                    {dp.fileName}（共 {dp.questions.length} 題）
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <button
              type="button"
              onClick={() => setIsBankListExpanded((v) => !v)}
              className="w-full px-3 py-2 bg-slate-50 text-left text-xs font-semibold text-slate-800 flex items-center justify-between cursor-pointer"
            >
              <span>納入比對之歷屆及本學年已考題庫清單（{reportModel.activeBankPapers.length} 份）</span>
              <span className="no-print text-slate-500 inline-flex items-center gap-1">
                {isBankListExpanded ? (
                  <>
                    摺疊 <ChevronDown className="w-3.5 h-3.5" />
                  </>
                ) : (
                  <>
                    展開 <ChevronRight className="w-3.5 h-3.5" />
                  </>
                )}
              </span>
            </button>
            {isBankListExpanded && (
              <ul className="px-4 py-2 text-xs text-slate-700 space-y-1 list-disc list-inside bg-white">
                {reportModel.activeBankPapers.length === 0 ? (
                  <li className="text-slate-400">（僅執行同屆新卷草稿互相查重，未載入歷屆題庫）</li>
                ) : (
                  reportModel.activeBankPapers.map((bp) => (
                    <li key={bp.id}>
                      [{bp.academicYear}｜{GRADE_LABELS[bp.grade]}｜{bp.assessmentType}｜{bp.paperCode}]{' '}
                      {bp.fileName}（共 {bp.questions.length} 題）
                    </li>
                  ))
                )}
              </ul>
            )}
          </div>
        </section>

        {/* Section 2: Summary Statistics */}
        <section className="space-y-2 avoid-break-inside">
          <h2 className="text-sm font-bold text-slate-900">二、查重結果與審核進度統計摘要</h2>
          <table className="w-full text-xs border-collapse border border-slate-300 text-center">
            <thead>
              <tr>
                <th className="border border-slate-300 bg-red-50 text-red-900 px-2 py-2 font-bold">
                  紅燈｜高度重複
                </th>
                <th className="border border-slate-300 bg-amber-50 text-amber-900 px-2 py-2 font-bold">
                  黃燈｜結構相似
                </th>
                <th className="border border-slate-300 bg-blue-50 text-blue-900 px-2 py-2 font-bold">
                  藍燈｜資料／圖表重用
                </th>
                <th className="border border-slate-300 bg-emerald-50 text-emerald-900 px-2 py-2 font-bold">
                  已修改題目
                </th>
                <th className="border border-slate-300 bg-slate-100 text-slate-800 px-2 py-2 font-bold">
                  已確認非重複
                </th>
                <th className="border border-slate-300 bg-orange-50 text-orange-900 px-2 py-2 font-bold">
                  待審核處理
                </th>
              </tr>
            </thead>
            <tbody>
              <tr className="font-semibold text-sm">
                <td className="border border-slate-300 py-2">{reportModel.summaryCounts.redCount} 項</td>
                <td className="border border-slate-300 py-2">{reportModel.summaryCounts.yellowCount} 項</td>
                <td className="border border-slate-300 py-2">{reportModel.summaryCounts.blueCount} 項</td>
                <td className="border border-slate-300 py-2">{reportModel.summaryCounts.revisedCount} 項</td>
                <td className="border border-slate-300 py-2">
                  {reportModel.summaryCounts.confirmedDistinctCount} 項
                </td>
                <td className="border border-slate-300 py-2">{reportModel.summaryCounts.pendingCount} 項</td>
              </tr>
            </tbody>
          </table>
        </section>

        {/* Section 3: Detailed Match Records */}
        <section className="space-y-3">
          <h2 className="text-sm font-bold text-slate-900">
            三、查重比對與審核明細（共 {reportModel.visibleItems.length} 項）
          </h2>

          {reportModel.visibleItems.length === 0 ? (
            <div className="border border-emerald-300 bg-emerald-50/50 rounded-lg p-4 text-xs text-emerald-900 font-medium">
              在當前篩選範圍內，受檢新卷未發現任何紅燈、黃燈或藍燈重複項目。
            </div>
          ) : (
            <div className="space-y-3.5">
              {reportModel.visibleItems.map((item) => {
                const headerBg =
                  item.match.level === 'red'
                    ? 'bg-red-50 text-red-900'
                    : item.match.level === 'yellow'
                      ? 'bg-amber-50 text-amber-900'
                      : 'bg-blue-50 text-blue-900';

                const draftMeta = `${item.draftPaper.academicYear}｜${GRADE_LABELS[item.draftPaper.grade]}｜${item.draftPaper.assessmentType}（${item.draftPaper.paperCode}）第 ${item.draftQuestionNumber} 題`;
                const targetMeta = `${item.targetPaper.academicYear}｜${GRADE_LABELS[item.targetPaper.grade]}｜${item.targetPaper.assessmentType}（${item.targetPaper.paperCode}）第 ${item.targetQuestionNumber} 題`;

                return (
                  <div
                    key={item.match.id}
                    className="avoid-break-inside border border-slate-300 rounded-lg overflow-hidden text-xs"
                  >
                    <div
                      className={`${headerBg} px-3 py-2 border-b border-slate-300 flex flex-wrap items-center justify-between gap-2`}
                    >
                      <button
                        type="button"
                        onClick={() => onToggleExpandMatch(item.match.id)}
                        className="font-bold text-left inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <span className="no-print">
                          {item.isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                        </span>
                        <span>
                          #{item.index} {LEVEL_LABELS[item.match.level]}（吻合度 {item.match.score}%）｜
                          {SCOPE_LABELS[item.match.matchScope]}
                        </span>
                      </button>
                      <span className="font-bold px-2 py-0.5 rounded bg-white/90 text-slate-800 border border-slate-300">
                        審核狀態：{REVIEW_STATUS_LABELS[item.review.status]}
                      </span>
                    </div>

                    <table className="w-full border-collapse">
                      <tbody>
                        <tr className="border-b border-slate-200">
                          <td className="p-2.5 border-r border-slate-200 w-1/2">
                            <strong>本屆新卷題目位置：</strong>
                            {draftMeta}
                          </td>
                          <td className="p-2.5 w-1/2">
                            <strong>命中對照試卷位置：</strong>
                            {targetMeta}
                          </td>
                        </tr>
                        <tr className={item.isExpanded ? 'border-b border-slate-200' : ''}>
                          <td className="p-2.5 border-r border-slate-200">
                            <strong>相似處判定原因：</strong>
                            {item.match.reasons.join('；')}
                          </td>
                          <td className="p-2.5">
                            <strong>審卷備註：</strong>
                            {item.review.note || '—'}
                          </td>
                        </tr>

                        {item.isExpanded && (
                          <>
                            <tr className="border-b border-slate-200 align-top">
                              <td className="p-3 border-r border-slate-200 bg-white whitespace-pre-line">
                                <div className="font-bold text-slate-800 mb-1">【本屆新卷題目內容】</div>
                                {item.draftQuestionText}
                                {item.draftMcOptionsText.length > 0 && (
                                  <div className="mt-1.5 space-y-0.5 text-slate-700">
                                    {item.draftMcOptionsText.map((line, i) => (
                                      <div key={i}>{line}</div>
                                    ))}
                                  </div>
                                )}
                              </td>
                              <td className="p-3 bg-slate-50/70 whitespace-pre-line">
                                <div className="font-bold text-slate-800 mb-1">
                                  【命中舊卷／對照題目內容】
                                </div>
                                {item.targetQuestionText}
                                {item.targetMcOptionsText.length > 0 && (
                                  <div className="mt-1.5 space-y-0.5 text-slate-700">
                                    {item.targetMcOptionsText.map((line, i) => (
                                      <div key={i}>{line}</div>
                                    ))}
                                  </div>
                                )}
                              </td>
                            </tr>

                            {item.match.details.entityChanges &&
                              item.match.details.entityChanges.length > 0 && (
                                <tr className="bg-amber-50/60">
                                  <td className="p-2.5 border-r border-slate-200">
                                    <strong>數值／變數／人名替換對照：</strong>
                                    {item.match.details.entityChanges
                                      .map(
                                        (e) => `[${e.category}] 舊題「${e.targetVal}」→ 新題「${e.draftVal}」`
                                      )
                                      .join('； ')}
                                  </td>
                                  <td className="p-2.5">
                                    {item.match.details.mcOptionMapping
                                      ? `MC 選項對應：${item.match.details.mcOptionMapping
                                          .map((m) => `新 ${m.draftLabel} ↔ 舊 ${m.targetLabel}`)
                                          .join('、')}`
                                      : '算式與題幹骨架一致'}
                                  </td>
                                </tr>
                              )}

                            {!item.match.details.entityChanges?.length &&
                              (item.match.details.matchedPassageExcerpt ||
                                item.match.details.imageMatch) && (
                                <tr className="bg-blue-50/50">
                                  <td className="p-2.5 border-r border-slate-200">
                                    {item.match.details.matchedPassageExcerpt ? (
                                      <>
                                        <strong>共用閱讀篇章／史料摘錄：</strong>
                                        {item.match.details.matchedPassageExcerpt}
                                      </>
                                    ) : (
                                      '—'
                                    )}
                                  </td>
                                  <td className="p-2.5">
                                    {item.match.details.imageMatch ? (
                                      <>
                                        <strong>共用內嵌圖表：</strong>
                                        {item.match.details.imageMatch.draftImage.name} ↔{' '}
                                        {item.match.details.imageMatch.targetImage.name}（
                                        {Math.round(item.match.details.imageMatch.similarity * 100)}%）
                                      </>
                                    ) : (
                                      '篇章重用，題目提問屬新擬'
                                    )}
                                  </td>
                                </tr>
                              )}
                          </>
                        )}
                      </tbody>
                    </table>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Section 4: Department Head Sign-off Block */}
        <section className="space-y-2 pt-2 avoid-break-inside">
          <h2 className="text-sm font-bold text-slate-900">四、科務審卷及科主任簽核欄</h2>
          <table className="w-full text-xs border-collapse border border-slate-300">
            <thead>
              <tr className="bg-slate-100">
                <th className="border border-slate-300 px-3 py-2 text-left w-1/3">
                  擬題老師姓名及簽署
                </th>
                <th className="border border-slate-300 px-3 py-2 text-left w-1/3">
                  審卷／對卷老師姓名及簽署
                </th>
                <th className="border border-slate-300 px-3 py-2 text-left w-1/3">
                  科主任審核簽署
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-slate-300 px-3 pt-12 pb-2 text-slate-600">
                  日期：____ 年 ____ 月 ____ 日
                </td>
                <td className="border border-slate-300 px-3 pt-12 pb-2 text-slate-600">
                  日期：____ 年 ____ 月 ____ 日
                </td>
                <td className="border border-slate-300 px-3 pt-12 pb-2 text-slate-600">
                  日期：____ 年 ____ 月 ____ 日
                </td>
              </tr>
              <tr>
                <th className="border border-slate-300 bg-slate-100 px-3 py-2.5 text-left font-semibold">
                  科主任審核結論
                </th>
                <td colSpan={2} className="border border-slate-300 px-3 py-2.5 space-y-1.5 leading-relaxed">
                  <div>
                    □ 已審閱上述查重對照結果，確認試卷符合本科三年防撞題規定，准予付印。
                  </div>
                  <div>□ 須按審卷意見修訂標示題目後再行覆核。</div>
                </td>
              </tr>
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
};
