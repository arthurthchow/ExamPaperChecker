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
import { computeSideBySideHighlights, type HighlightSegment } from '../engine/diffHighlighter';
import { LEVEL_LABELS, REVIEW_STATUS_LABELS, SCOPE_LABELS } from '../engine/reportExporter';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Edit3,
  FileCheck2,
  Image as ImageIcon,
  Layers,
  Search,
  SlidersHorizontal,
} from 'lucide-react';

interface MatchComparisonWorkbenchProps {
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
  onChangeLevelFilter: (v: 'all' | SimilarityLevel) => void;
  onChangeScopeFilter: (v: 'all' | MatchScope) => void;
  onChangeStatusFilter: (v: 'all' | ReviewDecisionStatus) => void;
  onChangeSelectedDraftId: (v: string) => void;
  onChangeSearchQuery: (v: string) => void;
  onChangeThresholds: (patch: Partial<CheckerThresholds>) => void;
  onUpdateReview: (matchId: string, status: ReviewDecisionStatus, note?: string) => void;
  onToggleExpandMatch: (matchId: string) => void;
  onExpandAllMatches: () => void;
  onCollapseAllMatches: () => void;
  onOpenReportView: () => void;
}

function renderHighlightedSegments(
  segments: HighlightSegment[],
  level: SimilarityLevel,
  side: 'draft' | 'target'
) {
  const sameClass =
    level === 'red'
      ? 'bg-red-100/90 text-red-950 rounded-xs px-0.5'
      : level === 'yellow'
        ? 'bg-amber-100/80 text-amber-950 rounded-xs px-0.5'
        : 'bg-slate-100 text-slate-800 rounded-xs';

  const changedClass =
    level === 'yellow'
      ? side === 'draft'
        ? 'bg-orange-200/80 text-orange-950 font-semibold rounded-xs px-0.5 underline decoration-orange-500'
        : 'bg-yellow-200/70 text-yellow-950 font-semibold rounded-xs px-0.5'
      : '';

  return segments.map((seg, idx) => {
    if (seg.kind === 'same') {
      return (
        <mark key={idx} className={sameClass}>
          {seg.text}
        </mark>
      );
    }
    if (seg.kind === 'changed' && changedClass) {
      return (
        <span key={idx} className={changedClass}>
          {seg.text}
        </span>
      );
    }
    return <span key={idx}>{seg.text}</span>;
  });
}

const SingleMatchCard: React.FC<{
  index: number;
  match: SimilarityMatch;
  draftPaper: ExamPaperRecord;
  targetPaper: ExamPaperRecord;
  draftQ: ParsedQuestion;
  targetQ: ParsedQuestion;
  review: ReviewRecord;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onUpdateReview: (status: ReviewDecisionStatus, note?: string) => void;
}> = ({
  index,
  match,
  draftPaper,
  targetPaper,
  draftQ,
  targetQ,
  review,
  isExpanded,
  onToggleExpand,
  onUpdateReview,
}) => {
  const highlights = useMemo(() => {
    if (!isExpanded) return null;
    return computeSideBySideHighlights(draftQ.stemText, targetQ.stemText);
  }, [isExpanded, draftQ.stemText, targetQ.stemText]);

  const levelStyles =
    match.level === 'red'
      ? {
          cardBorder: 'border-red-300',
          headerBg: 'bg-red-50/90 border-b border-red-200',
          badge: 'bg-red-600 text-white',
          dot: 'bg-red-600',
        }
      : match.level === 'yellow'
        ? {
            cardBorder: 'border-amber-300',
            headerBg: 'bg-amber-50/90 border-b border-amber-200',
            badge: 'bg-amber-500 text-white',
            dot: 'bg-amber-500',
          }
        : {
            cardBorder: 'border-blue-300',
            headerBg: 'bg-blue-50/90 border-b border-blue-200',
            badge: 'bg-blue-600 text-white',
            dot: 'bg-blue-600',
          };

  return (
    <article className={`bg-white rounded-xl border ${levelStyles.cardBorder} shadow-xs overflow-hidden`}>
      {/* Card Header */}
      <div className={`${levelStyles.headerBg} px-4 py-3 flex flex-wrap items-center justify-between gap-3`}>
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={onToggleExpand}
            className="p-1 rounded hover:bg-black/5 text-slate-700 cursor-pointer"
            title={isExpanded ? '摺疊並排題目詳情' : '展開並排題目詳情'}
          >
            {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
          <span className="text-xs font-bold text-slate-500">#{index}</span>
          <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${levelStyles.badge}`}>
            {LEVEL_LABELS[match.level]}・{match.score}%
          </span>
          <span
            className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
              match.matchScope === 'peer_draft'
                ? 'bg-purple-100 text-purple-900 border-purple-300'
                : match.matchScope === 'bank_current_yr_completed'
                  ? 'bg-teal-100 text-teal-900 border-teal-300'
                  : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            {SCOPE_LABELS[match.matchScope]}
          </span>
          <div className="text-xs text-slate-700 font-medium flex items-center gap-1.5 flex-wrap">
            <span>
              新卷：{GRADE_LABELS[draftPaper.grade]} {draftPaper.paperCode} 第 {draftQ.questionNumber} 題
            </span>
            <span className="text-slate-400">↔</span>
            <span>
              命中：{targetPaper.academicYear} {GRADE_LABELS[targetPaper.grade]} {targetPaper.assessmentType} 第{' '}
              {targetQ.questionNumber} 題
            </span>
          </div>
        </div>

        {/* Review Decision Controls */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => onUpdateReview('pending')}
            className={`text-xs px-2.5 py-1 rounded-lg border font-medium cursor-pointer transition-colors ${
              review.status === 'pending'
                ? 'bg-orange-600 text-white border-orange-600'
                : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
            }`}
          >
            待審核
          </button>
          <button
            type="button"
            onClick={() => onUpdateReview('revised')}
            className={`inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg border font-medium cursor-pointer transition-colors ${
              review.status === 'revised'
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <Edit3 className="w-3 h-3" />
            已修改
          </button>
          <button
            type="button"
            onClick={() => onUpdateReview('confirmed_distinct')}
            className={`inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg border font-medium cursor-pointer transition-colors ${
              review.status === 'confirmed_distinct'
                ? 'bg-slate-800 text-white border-slate-800'
                : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <CheckCircle2 className="w-3 h-3" />
            已確認非重複
          </button>
        </div>
      </div>

      {/* Reason Tags & Moderator Note Bar */}
      <div className="px-4 py-2 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          {match.reasons.map((r, idx) => (
            <span
              key={idx}
              className="text-xs px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700 font-medium"
            >
              {r}
            </span>
          ))}
        </div>
        <div className="flex items-center gap-2 min-w-[240px] flex-1 max-w-md ml-auto">
          <label className="text-xs text-slate-500 shrink-0">審卷備註：</label>
          <input
            type="text"
            value={review.note}
            onChange={(e) => onUpdateReview(review.status, e.target.value)}
            placeholder="可填寫修改說明或保留原因（將同步載入審核報告）"
            className="w-full text-xs px-2.5 py-1 rounded border border-slate-200 bg-white text-slate-800 focus:outline-none focus:border-teal-600"
          />
        </div>
      </div>

      {/* Collapsible Side-by-Side Comparison Body */}
      {isExpanded && (
        <div className="p-4 space-y-3">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* LEFT: New Draft Question */}
            <div className="rounded-lg border border-indigo-200 bg-indigo-50/20 p-3.5 flex flex-col">
              <div className="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-indigo-100 flex-wrap">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-indigo-700 text-white">
                    本屆新卷草稿
                  </span>
                  <span className="text-xs font-semibold text-slate-800">
                    {draftPaper.academicYear}｜{GRADE_LABELS[draftPaper.grade]}｜{draftPaper.assessmentType}（
                    {draftPaper.paperCode}）
                  </span>
                </div>
                <span className="text-xs font-bold px-2 py-0.5 rounded bg-indigo-100 text-indigo-900">
                  第 {draftQ.questionNumber} 題 {draftQ.marks ? `[${draftQ.marks}]` : ''}
                </span>
              </div>

              <div className="text-xs text-slate-500 mb-2 truncate" title={draftPaper.fileName}>
                檔案：{draftPaper.fileName}
              </div>

              <div className="text-sm text-slate-900 leading-relaxed whitespace-pre-line flex-1">
                {highlights
                  ? renderHighlightedSegments(highlights.draftSegments, match.level, 'draft')
                  : draftQ.stemText}
              </div>

              {/* Formulas */}
              {draftQ.formulas.length > 0 && (
                <div className="mt-2.5 pt-2 border-t border-slate-200/80 text-xs text-slate-700 font-mono bg-white/80 rounded px-2.5 py-1.5">
                  算式結構：{draftQ.formulas.join('  ;  ')}
                </div>
              )}

              {/* Tables */}
              {draftQ.tables.length > 0 && (
                <div className="mt-2.5 overflow-x-auto">
                  {draftQ.tables.map((tbl, tIdx) => (
                    <table key={tIdx} className="w-full text-xs border-collapse border border-slate-300 mt-1">
                      <tbody>
                        {tbl.map((row, rIdx) => (
                          <tr key={rIdx}>
                            {row.map((cell, cIdx) => (
                              <td key={cIdx} className="border border-slate-300 px-2 py-1 bg-white">
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ))}
                </div>
              )}

              {/* MC Options with Shuffled Mapping Indicator */}
              {draftQ.mcOptions.length > 0 && (
                <div className="mt-3 pt-2.5 border-t border-indigo-100 space-y-1.5">
                  {draftQ.mcOptions.map((opt) => {
                    const mapped = match.details.mcOptionMapping?.find(
                      (m) => m.draftLabel === opt.label
                    );
                    const isReordered =
                      mapped && mapped.targetLabel !== opt.label && mapped.similarity >= 0.72;
                    return (
                      <div
                        key={opt.label}
                        className="text-xs flex items-start justify-between gap-2 bg-white border border-slate-200 rounded px-2.5 py-1.5"
                      >
                        <span>
                          <strong className="text-slate-800 mr-1.5">{opt.label}.</strong>
                          <span className="text-slate-700">{opt.text}</span>
                        </span>
                        {mapped && mapped.similarity >= 0.72 && (
                          <span
                            className={`text-[11px] px-1.5 py-0.5 rounded font-medium shrink-0 ${
                              isReordered
                                ? 'bg-red-100 text-red-800'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            對應舊題 {mapped.targetLabel}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* RIGHT: Matched Bank / Peer Question */}
            <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 flex flex-col">
              <div className="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-slate-200 flex-wrap">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded text-white ${
                      match.matchScope === 'peer_draft' ? 'bg-purple-700' : 'bg-teal-700'
                    }`}
                  >
                    {match.matchScope === 'peer_draft' ? '同屆另一份新卷' : '命中題庫試卷'}
                  </span>
                  <span className="text-xs font-semibold text-slate-800">
                    {targetPaper.academicYear}｜{GRADE_LABELS[targetPaper.grade]}｜
                    {targetPaper.assessmentType}（{targetPaper.paperCode}）
                  </span>
                </div>
                <span className="text-xs font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-800">
                  第 {targetQ.questionNumber} 題 {targetQ.marks ? `[${targetQ.marks}]` : ''}
                </span>
              </div>

              <div className="text-xs text-slate-500 mb-2 truncate" title={targetPaper.fileName}>
                檔案：{targetPaper.fileName}
              </div>

              <div className="text-sm text-slate-900 leading-relaxed whitespace-pre-line flex-1">
                {highlights
                  ? renderHighlightedSegments(highlights.targetSegments, match.level, 'target')
                  : targetQ.stemText}
              </div>

              {targetQ.formulas.length > 0 && (
                <div className="mt-2.5 pt-2 border-t border-slate-200/80 text-xs text-slate-700 font-mono bg-white rounded px-2.5 py-1.5">
                  算式結構：{targetQ.formulas.join('  ;  ')}
                </div>
              )}

              {targetQ.tables.length > 0 && (
                <div className="mt-2.5 overflow-x-auto">
                  {targetQ.tables.map((tbl, tIdx) => (
                    <table key={tIdx} className="w-full text-xs border-collapse border border-slate-300 mt-1">
                      <tbody>
                        {tbl.map((row, rIdx) => (
                          <tr key={rIdx}>
                            {row.map((cell, cIdx) => (
                              <td key={cIdx} className="border border-slate-300 px-2 py-1 bg-white">
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ))}
                </div>
              )}

              {targetQ.mcOptions.length > 0 && (
                <div className="mt-3 pt-2.5 border-t border-slate-200 space-y-1.5">
                  {targetQ.mcOptions.map((opt) => (
                    <div
                      key={opt.label}
                      className="text-xs bg-white border border-slate-200 rounded px-2.5 py-1.5"
                    >
                      <strong className="text-slate-800 mr-1.5">{opt.label}.</strong>
                      <span className="text-slate-700">{opt.text}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Evidence Box 1: Yellow Structural Entity Mutations */}
          {match.details.entityChanges && match.details.entityChanges.length > 0 && (
            <div className="rounded-lg bg-amber-50/80 border border-amber-200 px-3.5 py-2.5">
              <div className="text-xs font-bold text-amber-900 mb-1.5">
                數理題幹骨架一致 — 偵測到以下數值／單位／變數／人名替換：
              </div>
              <div className="flex flex-wrap gap-2">
                {match.details.entityChanges.map((ec, i) => (
                  <span
                    key={i}
                    className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md bg-white border border-amber-200 text-slate-800"
                  >
                    <span className="text-[11px] font-semibold text-amber-800">[{ec.category}]</span>
                    <span className="text-slate-500">舊題：{ec.targetVal}</span>
                    <span className="text-amber-700 font-bold">→</span>
                    <span className="font-semibold text-slate-900">新題：{ec.draftVal}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Evidence Box 2: Blue Shared Reading Passage / Historical Source */}
          {match.details.matchedPassageExcerpt && (
            <div className="rounded-lg bg-blue-50/70 border border-blue-200 px-3.5 py-2.5">
              <div className="text-xs font-bold text-blue-900 flex items-center gap-1.5 mb-1">
                <BookOpen className="w-3.5 h-3.5" />
                重用閱讀篇章／史料摘錄（篇章吻合度{' '}
                {Math.round((match.details.passageSimilarity ?? 0) * 100)}%）：
              </div>
              <p className="text-xs text-slate-700 leading-relaxed bg-white/90 rounded p-2 border border-blue-100">
                {match.details.matchedPassageExcerpt}
              </p>
            </div>
          )}

          {/* Evidence Box 3: Embedded Diagram / Chart Side-by-Side Preview */}
          {match.details.imageMatch && (
            <div className="rounded-lg bg-sky-50/80 border border-sky-200 px-3.5 py-2.5">
              <div className="text-xs font-bold text-sky-900 flex items-center gap-1.5 mb-2">
                <ImageIcon className="w-3.5 h-3.5" />
                內嵌配圖／圖表重用比對（圖表指紋吻合度{' '}
                {Math.round(match.details.imageMatch.similarity * 100)}%）：
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-white border border-sky-100 rounded p-2 flex flex-col items-center">
                  <span className="text-[11px] text-slate-500 mb-1">
                    新卷配圖：{match.details.imageMatch.draftImage.name}
                  </span>
                  {match.details.imageMatch.draftImage.thumbnailDataUrl ? (
                    <img
                      src={match.details.imageMatch.draftImage.thumbnailDataUrl}
                      alt="新卷配圖預覽"
                      className="max-h-32 object-contain"
                    />
                  ) : (
                    <span className="text-xs text-slate-400 py-4">
                      圖表指紋：{match.details.imageMatch.draftImage.sha256.slice(0, 12)}
                    </span>
                  )}
                </div>
                <div className="bg-white border border-sky-100 rounded p-2 flex flex-col items-center">
                  <span className="text-[11px] text-slate-500 mb-1">
                    命中試卷配圖：{match.details.imageMatch.targetImage.name}
                  </span>
                  {match.details.imageMatch.targetImage.thumbnailDataUrl ? (
                    <img
                      src={match.details.imageMatch.targetImage.thumbnailDataUrl}
                      alt="舊卷配圖預覽"
                      className="max-h-32 object-contain"
                    />
                  ) : (
                    <span className="text-xs text-slate-400 py-4">
                      圖表指紋：{match.details.imageMatch.targetImage.sha256.slice(0, 12)}
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </article>
  );
};

export const MatchComparisonWorkbench: React.FC<MatchComparisonWorkbenchProps> = ({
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
  onChangeLevelFilter,
  onChangeScopeFilter,
  onChangeStatusFilter,
  onChangeSelectedDraftId,
  onChangeSearchQuery,
  onChangeThresholds,
  onUpdateReview,
  onToggleExpandMatch,
  onExpandAllMatches,
  onCollapseAllMatches,
  onOpenReportView,
}) => {
  const [showAdvancedThresholds, setShowAdvancedThresholds] = useState(false);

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

  const draftPapers = useMemo(() => papers.filter((p) => p.role === 'draft'), [papers]);

  // Global counts across all matches
  const totalRed = matches.filter((m) => m.level === 'red').length;
  const totalYellow = matches.filter((m) => m.level === 'yellow').length;
  const totalBlue = matches.filter((m) => m.level === 'blue').length;
  const totalPeerDraft = matches.filter((m) => m.matchScope === 'peer_draft').length;

  const filteredMatches = useMemo(() => {
    const qLower = searchQuery.trim().toLowerCase();
    return matches.filter((m) => {
      if (levelFilter !== 'all' && m.level !== levelFilter) return false;
      if (scopeFilter !== 'all' && m.matchScope !== scopeFilter) return false;
      if (
        selectedDraftId !== 'all' &&
        m.draftPaperId !== selectedDraftId &&
        !(m.matchScope === 'peer_draft' && m.targetPaperId === selectedDraftId)
      ) {
        return false;
      }
      const rev = reviews[m.id]?.status ?? 'pending';
      if (statusFilter !== 'all' && rev !== statusFilter) return false;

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
  }, [
    matches,
    levelFilter,
    scopeFilter,
    selectedDraftId,
    statusFilter,
    searchQuery,
    reviews,
    questionMap,
    paperMap,
  ]);

  if (draftPapers.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
        <Layers className="w-10 h-10 text-slate-300 mx-auto mb-2.5" />
        <h3 className="text-base font-bold text-slate-800">尚未放入待審新卷草稿</h3>
        <p className="text-sm text-slate-500 mt-1 max-w-xl mx-auto">
          請於上方「二、本屆待審新卷草稿」放入至少一份試卷（或點擊右上角「載入跨年級示範試卷組」體驗完整紅、黃、藍三級查重效果）。
        </p>
      </div>
    );
  }

  return (
    <section className="space-y-4">
      {/* Three-Tier Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => onChangeLevelFilter('all')}
          className={`text-left rounded-xl border p-3.5 transition-all cursor-pointer ${
            levelFilter === 'all'
              ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
              : 'bg-white text-slate-800 border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="text-xs opacity-80 font-medium">全部查重命中</div>
          <div className="text-2xl font-bold mt-1">{matches.length}</div>
          <div className="text-[11px] opacity-75 mt-0.5">
            {totalPeerDraft > 0 ? `含同屆新卷互撞 ${totalPeerDraft} 項` : '跨年級三年題庫比對'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onChangeLevelFilter(levelFilter === 'red' ? 'all' : 'red')}
          className={`text-left rounded-xl border p-3.5 transition-all cursor-pointer ${
            levelFilter === 'red'
              ? 'bg-red-600 text-white border-red-600 shadow-sm'
              : 'bg-white text-slate-800 border-red-200 hover:bg-red-50/40'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-xs font-bold ${levelFilter === 'red' ? 'text-white' : 'text-red-700'}`}>
              紅燈｜高度重複
            </span>
            <AlertTriangle className={`w-4 h-4 ${levelFilter === 'red' ? 'text-white' : 'text-red-600'}`} />
          </div>
          <div className="text-2xl font-bold mt-1">{totalRed}</div>
          <div className={`text-[11px] mt-0.5 ${levelFilter === 'red' ? 'text-red-100' : 'text-slate-500'}`}>
            原題照搬・微調字眼・打亂 MC
          </div>
        </button>

        <button
          type="button"
          onClick={() => onChangeLevelFilter(levelFilter === 'yellow' ? 'all' : 'yellow')}
          className={`text-left rounded-xl border p-3.5 transition-all cursor-pointer ${
            levelFilter === 'yellow'
              ? 'bg-amber-500 text-white border-amber-500 shadow-sm'
              : 'bg-white text-slate-800 border-amber-200 hover:bg-amber-50/40'
          }`}
        >
          <div className="flex items-center justify-between">
            <span
              className={`text-xs font-bold ${levelFilter === 'yellow' ? 'text-white' : 'text-amber-700'}`}
            >
              黃燈｜結構相似
            </span>
            <Layers className={`w-4 h-4 ${levelFilter === 'yellow' ? 'text-white' : 'text-amber-500'}`} />
          </div>
          <div className="text-2xl font-bold mt-1">{totalYellow}</div>
          <div
            className={`text-[11px] mt-0.5 ${levelFilter === 'yellow' ? 'text-amber-50' : 'text-slate-500'}`}
          >
            改數字／單位／變數／人名
          </div>
        </button>

        <button
          type="button"
          onClick={() => onChangeLevelFilter(levelFilter === 'blue' ? 'all' : 'blue')}
          className={`text-left rounded-xl border p-3.5 transition-all cursor-pointer ${
            levelFilter === 'blue'
              ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
              : 'bg-white text-slate-800 border-blue-200 hover:bg-blue-50/40'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-xs font-bold ${levelFilter === 'blue' ? 'text-white' : 'text-blue-700'}`}>
              藍燈｜資料／圖表重用
            </span>
            <BookOpen className={`w-4 h-4 ${levelFilter === 'blue' ? 'text-white' : 'text-blue-600'}`} />
          </div>
          <div className="text-2xl font-bold mt-1">{totalBlue}</div>
          <div className={`text-[11px] mt-0.5 ${levelFilter === 'blue' ? 'text-blue-100' : 'text-slate-500'}`}>
            共用篇章／史料／相同配圖
          </div>
        </button>

        <button
          type="button"
          onClick={onOpenReportView}
          className="text-left rounded-xl border border-teal-600 bg-teal-700 hover:bg-teal-800 text-white p-3.5 transition-all cursor-pointer flex flex-col justify-between shadow-xs"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold">產生簽核報告</span>
            <FileCheck2 className="w-4 h-4" />
          </div>
          <div className="text-sm font-bold mt-1">《試卷查重審核報告》</div>
          <div className="text-[11px] text-teal-100 mt-0.5">預覽 A4 列印／匯出 Word 供科主任簽核</div>
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onChangeSearchQuery(e.target.value)}
              placeholder="搜尋題目關鍵字、檔名、算式或審卷備註……"
              className="w-full text-xs pl-9 pr-3 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-teal-600"
            />
          </div>

          <select
            value={selectedDraftId}
            onChange={(e) => onChangeSelectedDraftId(e.target.value)}
            className="text-xs px-2.5 py-2 rounded-lg border border-slate-200 bg-slate-50 text-slate-800"
          >
            <option value="all">受檢新卷：全部本屆草稿（{draftPapers.length} 份）</option>
            {draftPapers.map((dp) => (
              <option key={dp.id} value={dp.id}>
                {GRADE_LABELS[dp.grade]}｜{dp.fileName}
              </option>
            ))}
          </select>

          <select
            value={scopeFilter}
            onChange={(e) => onChangeScopeFilter(e.target.value as 'all' | MatchScope)}
            className="text-xs px-2.5 py-2 rounded-lg border border-slate-200 bg-slate-50 text-slate-800"
          >
            <option value="all">比對範圍：全部來源</option>
            <option value="bank_past_3yr">過往三學年題庫</option>
            <option value="bank_current_yr_completed">本學年已考完試卷</option>
            <option value="peer_draft">同屆新卷草稿互撞</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => onChangeStatusFilter(e.target.value as 'all' | ReviewDecisionStatus)}
            className="text-xs px-2.5 py-2 rounded-lg border border-slate-200 bg-slate-50 text-slate-800"
          >
            <option value="all">審核狀態：全部</option>
            <option value="pending">{REVIEW_STATUS_LABELS.pending}</option>
            <option value="revised">{REVIEW_STATUS_LABELS.revised}</option>
            <option value="confirmed_distinct">{REVIEW_STATUS_LABELS.confirmed_distinct}</option>
          </select>

          <div className="flex items-center gap-1.5 ml-auto">
            <button
              type="button"
              onClick={onExpandAllMatches}
              className="text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer"
            >
              全部展開
            </button>
            <button
              type="button"
              onClick={onCollapseAllMatches}
              className="text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer"
            >
              全部摺疊
            </button>
            <button
              type="button"
              onClick={() => setShowAdvancedThresholds((s) => !s)}
              className="inline-flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              進階判準設定
            </button>
          </div>
        </div>

        {/* Collapsible Advanced Sensitivity Controls (Default folded per Rule 3) */}
        {showAdvancedThresholds && (
          <div className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <label className="flex flex-col gap-1 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
              <span className="font-medium text-slate-700">
                紅燈（高度重複）門檻：{Math.round(thresholds.redSimilarity * 100)}%
              </span>
              <input
                type="range"
                min={65}
                max={92}
                value={Math.round(thresholds.redSimilarity * 100)}
                onChange={(e) => onChangeThresholds({ redSimilarity: Number(e.target.value) / 100 })}
              />
            </label>
            <label className="flex flex-col gap-1 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
              <span className="font-medium text-slate-700">
                黃燈（數理骨架相似）門檻：{Math.round(thresholds.yellowSkeletonSimilarity * 100)}%
              </span>
              <input
                type="range"
                min={68}
                max={92}
                value={Math.round(thresholds.yellowSkeletonSimilarity * 100)}
                onChange={(e) =>
                  onChangeThresholds({ yellowSkeletonSimilarity: Number(e.target.value) / 100 })
                }
              />
            </label>
            <label className="flex flex-col gap-1 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
              <span className="font-medium text-slate-700">
                藍燈（篇章／史料重用）門檻：{Math.round(thresholds.bluePassageSimilarity * 100)}%
              </span>
              <input
                type="range"
                min={50}
                max={88}
                value={Math.round(thresholds.bluePassageSimilarity * 100)}
                onChange={(e) =>
                  onChangeThresholds({ bluePassageSimilarity: Number(e.target.value) / 100 })
                }
              />
            </label>
            <label className="flex items-center gap-2 bg-slate-50 p-2.5 rounded-lg border border-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={thresholds.includeOlderThan3Years}
                onChange={(e) =>
                  onChangeThresholds({ includeOlderThan3Years: e.target.checked })
                }
                className="rounded text-teal-700"
              />
              <span className="font-medium text-slate-700">
                同時納入超過三年舊卷作參考比對
              </span>
            </label>
          </div>
        )}
      </div>

      {/* Match List */}
      {filteredMatches.length === 0 ? (
        <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-8 text-center">
          <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto mb-2" />
          <h3 className="text-base font-bold text-emerald-950">
            {matches.length === 0
              ? '查重完成：本屆新卷未發現與三年題庫或同屆新卷重複之題目'
              : '沒有符合目前篩選條件的查重項目'}
          </h3>
          <p className="text-xs text-emerald-800 mt-1">
            你仍可點擊右上方「產生簽核報告」匯出正式《試卷查重審核報告》存檔及供科主任簽核。
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredMatches.map((m, idx) => {
            const dp = paperMap.get(m.draftPaperId);
            const tp = paperMap.get(m.targetPaperId);
            const dq = questionMap.get(m.draftQuestionId);
            const tq = questionMap.get(m.targetQuestionId);
            if (!dp || !tp || !dq || !tq) return null;

            const rev: ReviewRecord = reviews[m.id] ?? {
              matchId: m.id,
              status: 'pending',
              note: '',
              updatedAt: '',
            };

            return (
              <SingleMatchCard
                key={m.id}
                index={idx + 1}
                match={m}
                draftPaper={dp}
                targetPaper={tp}
                draftQ={dq}
                targetQ={tq}
                review={rev}
                isExpanded={expandedMatchIds.has(m.id)}
                onToggleExpand={() => onToggleExpandMatch(m.id)}
                onUpdateReview={(status, note) =>
                  onUpdateReview(m.id, status, note !== undefined ? note : rev.note)
                }
              />
            );
          })}
        </div>
      )}
    </section>
  );
};
