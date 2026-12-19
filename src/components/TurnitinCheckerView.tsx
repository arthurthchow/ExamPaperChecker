import React, { useMemo, useRef, useState } from 'react';
import {
  GRADE_LABELS,
  type ExamPaperRecord,
  type FormattedDocBlock,
  type FormattedDocRun,
  type PaperRole,
  type PaperVariant,
  type ParsedQuestion,
  type ReviewDecisionStatus,
  type ReviewRecord,
  type SimilarityLevel,
  type SimilarityMatch,
  type SourcePassageBlock,
} from '../types';
import { LEVEL_LABELS, SCOPE_LABELS } from '../engine/reportExporter';
import type { FileWithRelativePath } from '../engine/fileIngestor';
import { getRawDocxBuffer } from '../engine/docxMemoryStore';
import { DocxOriginalViewer } from './DocxOriginalViewer';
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
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  EyeOff,
  FileCheck2,
  FilePlus2,
  Image as ImageIcon,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';

interface TurnitinCheckerViewProps {
  lang: UiLang;
  onChangeLang: (lang: UiLang) => void;
  papers: ExamPaperRecord[];
  matches: SimilarityMatch[];
  reviews: Record<string, ReviewRecord>;
  selectedDraftId: string;
  onChangeSelectedDraftId: (id: string) => void;
  onUpdateReview: (matchId: string, status: ReviewDecisionStatus, note?: string) => void;
  onIngestFiles: (files: FileWithRelativePath[], role: PaperRole) => void;
  onRemovePaper: (paperId: string) => void;
  onBackHome: () => void;
  onOpenReportView: () => void;
}

const LEVEL_PRIORITY: Record<SimilarityLevel, number> = {
  red: 0,
  yellow: 1,
  blue: 2,
};

const VARIANT_LABELS: Record<PaperVariant, { zh: string; en: string }> = {
  cq: { zh: '問題卷 (cq)', en: 'Question Paper (cq)' },
  cs: { zh: '答案卷 (cs)', en: 'Marking Scheme (cs)' },
  cb: { zh: '題目連答案 (cb)', en: 'Q & A Combined (cb)' },
};

function getHighlightStyle(level: SimilarityLevel, isSelected: boolean) {
  if (level === 'red') {
    return {
      highlight: isSelected
        ? 'bg-red-200/95 ring-2 ring-red-600 rounded px-1.5 py-0.5 cursor-pointer transition-all'
        : 'bg-red-100/90 hover:bg-red-200/75 border-b-2 border-red-400 rounded-xs px-1.5 py-0.5 cursor-pointer transition-all',
      pdfOverlay: isSelected
        ? 'bg-red-500/30 border-2 border-red-600 ring-2 ring-red-500/50'
        : 'bg-red-500/20 border border-red-500/80 hover:bg-red-500/30',
      badge: 'bg-red-600 text-white',
      textAccent: 'text-red-700',
    };
  }
  if (level === 'yellow') {
    return {
      highlight: isSelected
        ? 'bg-amber-200/95 ring-2 ring-amber-600 rounded px-1.5 py-0.5 cursor-pointer transition-all'
        : 'bg-amber-100/90 hover:bg-amber-200/75 border-b-2 border-amber-400 rounded-xs px-1.5 py-0.5 cursor-pointer transition-all',
      pdfOverlay: isSelected
        ? 'bg-amber-400/35 border-2 border-amber-600 ring-2 ring-amber-500/50'
        : 'bg-amber-400/25 border border-amber-500/80 hover:bg-amber-400/35',
      badge: 'bg-amber-500 text-white',
      textAccent: 'text-amber-700',
    };
  }
  return {
    highlight: isSelected
      ? 'bg-blue-200/95 ring-2 ring-blue-600 rounded px-1.5 py-0.5 cursor-pointer transition-all'
      : 'bg-blue-100/85 hover:bg-blue-200/75 border-b-2 border-blue-400 rounded-xs px-1.5 py-0.5 cursor-pointer transition-all',
    pdfOverlay: isSelected
      ? 'bg-blue-500/30 border-2 border-blue-600 ring-2 ring-blue-500/50'
      : 'bg-blue-500/20 border border-blue-500/80 hover:bg-blue-500/30',
    badge: 'bg-blue-600 text-white',
    textAccent: 'text-blue-700',
  };
}

function renderFormattedRuns(runs?: FormattedDocRun[]) {
  if (!runs || runs.length === 0) return null;
  return runs.map((r, i) => {
    let content: React.ReactNode = r.text;
    if (r.sup) content = <sup>{content}</sup>;
    if (r.sub) content = <sub>{content}</sub>;
    return (
      <span
        key={i}
        className={[
          r.bold ? 'font-bold' : '',
          r.italic ? 'italic' : '',
          r.underline ? 'underline' : '',
          r.isFormula ? 'font-serif bg-slate-100/70 px-1 rounded' : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        {content}
      </span>
    );
  });
}

export const TurnitinCheckerView: React.FC<TurnitinCheckerViewProps> = ({
  lang,
  onChangeLang,
  papers,
  matches,
  reviews,
  selectedDraftId,
  onChangeSelectedDraftId,
  onUpdateReview,
  onIngestFiles,
  onRemovePaper,
  onBackHome,
  onOpenReportView,
}) => {
  const t = UI_TEXT[lang];
  const draftUploadRef = useRef<HTMLInputElement>(null);
  const questionRefs = useRef<Record<string, HTMLElement | null>>({});

  const [levelFilter, setLevelFilter] = useState<'all' | SimilarityLevel>('all');
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [selectedQuestionId, setSelectedQuestionId] = useState<string | null>(null);
  const [showDismissed, setShowDismissed] = useState<boolean>(false);

  const draftPapers = useMemo(() => papers.filter((p) => p.role === 'draft'), [papers]);
  const paperMap = useMemo(() => new Map(papers.map((p) => [p.id, p])), [papers]);
  const questionMap = useMemo(() => {
    const m = new Map<string, ParsedQuestion>();
    for (const p of papers) {
      for (const q of p.questions) m.set(q.id, q);
    }
    return m;
  }, [papers]);

  const activeDraft = useMemo(() => {
    if (draftPapers.length === 0) return null;
    return draftPapers.find((d) => d.id === selectedDraftId) ?? draftPapers[0];
  }, [draftPapers, selectedDraftId]);

  const allDraftMatches = useMemo(() => {
    if (!activeDraft) return [];
    return matches.filter(
      (m) =>
        m.draftPaperId === activeDraft.id ||
        (m.matchScope === 'peer_draft' && m.targetPaperId === activeDraft.id)
    );
  }, [matches, activeDraft]);

  // Exclude false-positive dismissed matches from active highlights & similarity score
  const draftMatches = useMemo(
    () => allDraftMatches.filter((m) => reviews[m.id]?.status !== 'confirmed_distinct'),
    [allDraftMatches, reviews]
  );

  const dismissedMatches = useMemo(
    () => allDraftMatches.filter((m) => reviews[m.id]?.status === 'confirmed_distinct'),
    [allDraftMatches, reviews]
  );

  const matchesByDraftQuestion = useMemo(() => {
    const map = new Map<string, SimilarityMatch[]>();
    if (!activeDraft) return map;
    for (const m of draftMatches) {
      const qId = m.draftPaperId === activeDraft.id ? m.draftQuestionId : m.targetQuestionId;
      const arr = map.get(qId) ?? [];
      arr.push(m);
      map.set(qId, arr);
    }
    for (const arr of map.values()) {
      arr.sort((a, b) => LEVEL_PRIORITY[a.level] - LEVEL_PRIORITY[b.level] || b.score - a.score);
    }
    return map;
  }, [draftMatches, activeDraft]);

  const matchIndexMap = useMemo(() => {
    const m = new Map<string, number>();
    draftMatches.forEach((item, idx) => m.set(item.id, idx + 1));
    return m;
  }, [draftMatches]);

  const filteredMatches = useMemo(() => {
    if (levelFilter === 'all') return draftMatches;
    return draftMatches.filter((m) => m.level === levelFilter);
  }, [draftMatches, levelFilter]);

  const redCount = draftMatches.filter((m) => m.level === 'red').length;
  const yellowCount = draftMatches.filter((m) => m.level === 'yellow').length;
  const blueCount = draftMatches.filter((m) => m.level === 'blue').length;

  const overallSimilarityPct = useMemo(() => {
    if (!activeDraft || activeDraft.questions.length === 0) return 0;
    return Math.round((matchesByDraftQuestion.size / activeDraft.questions.length) * 100);
  }, [activeDraft, matchesByDraftQuestion]);

  const activeMatch = useMemo(() => {
    if (!selectedMatchId) return null;
    return draftMatches.find((m) => m.id === selectedMatchId) ?? null;
  }, [draftMatches, selectedMatchId]);

  function getMatchDisplaySide(m: SimilarityMatch): {
    draftQId: string;
    targetPaper: ExamPaperRecord | undefined;
    targetQ: ParsedQuestion | undefined;
  } {
    if (!activeDraft || m.draftPaperId === activeDraft.id) {
      return {
        draftQId: m.draftQuestionId,
        targetPaper: paperMap.get(m.targetPaperId),
        targetQ: questionMap.get(m.targetQuestionId),
      };
    }
    return {
      draftQId: m.targetQuestionId,
      targetPaper: paperMap.get(m.draftPaperId),
      targetQ: questionMap.get(m.draftQuestionId),
    };
  }

  function handleSelectQuestionInDocument(qId: string) {
    setSelectedQuestionId(qId);
    const qMatches = matchesByDraftQuestion.get(qId);
    if (qMatches && qMatches.length > 0) {
      setSelectedMatchId(qMatches[0].id);
    } else {
      setSelectedMatchId(null);
    }
  }

  function handleSelectMatchFromSidebar(m: SimilarityMatch) {
    const { draftQId } = getMatchDisplaySide(m);
    setSelectedMatchId(m.id);
    setSelectedQuestionId(draftQId);
    const el = questionRefs.current[draftQId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  // Fallback structured rendering when neither pdfPages nor formattedBlocks exist (e.g. sample papers)
  const fallbackDocumentItems = useMemo(() => {
    if (!activeDraft) return [];
    const sourceMap = new Map<string, SourcePassageBlock>(
      activeDraft.sourceBlocks.map((s) => [s.id, s])
    );
    const items: (
      | { kind: 'section'; label: string }
      | { kind: 'source'; block: SourcePassageBlock; linkedQuestionIds: string[] }
      | { kind: 'question'; question: ParsedQuestion }
    )[] = [];

    let lastSection: string | undefined;
    const emittedSources = new Set<string>();

    for (const q of activeDraft.questions) {
      if (q.sectionLabel && q.sectionLabel !== lastSection) {
        items.push({ kind: 'section', label: q.sectionLabel });
        lastSection = q.sectionLabel;
      }
      if (q.sourceBlockId && !emittedSources.has(q.sourceBlockId)) {
        const sb = sourceMap.get(q.sourceBlockId);
        if (sb) {
          emittedSources.add(q.sourceBlockId);
          const linkedQs = activeDraft.questions
            .filter((x) => x.sourceBlockId === sb.id)
            .map((x) => x.id);
          items.push({ kind: 'source', block: sb, linkedQuestionIds: linkedQs });
        }
      }
      items.push({ kind: 'question', question: q });
    }
    return items;
  }, [activeDraft]);

  if (!activeDraft) {
    return (
      <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-center p-6 text-center">
        <p className="text-sm text-slate-600 mb-4">尚未上傳任何新卷草稿。</p>
        <button
          type="button"
          onClick={onBackHome}
          className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
        >
          返回首頁上傳
        </button>
      </div>
    );
  }

  const activeSide = activeMatch ? getMatchDisplaySide(activeMatch) : null;
  const activeReview: ReviewRecord | null = activeMatch
    ? reviews[activeMatch.id] ?? {
        matchId: activeMatch.id,
        status: 'pending',
        note: '',
        updatedAt: '',
      }
    : null;

  const hasPdfOriginalPages = Boolean(
    activeDraft.pdfPages && activeDraft.pdfPages.some((p) => Boolean(p.imageDataUrl))
  );
  const hasRawDocxOriginal = Boolean(
    !hasPdfOriginalPages && activeDraft.fileFormat === 'docx' && getRawDocxBuffer(activeDraft.id)
  );
  const hasFormattedDocxBlocks = Boolean(
    !hasPdfOriginalPages &&
      !hasRawDocxOriginal &&
      activeDraft.formattedBlocks &&
      activeDraft.formattedBlocks.length > 0
  );

  // Build map from sourceBlockId -> blue passage match
  const sourceBlockBlueMatch = new Map<string, SimilarityMatch>();
  for (const q of activeDraft.questions) {
    if (!q.sourceBlockId) continue;
    const ms = matchesByDraftQuestion.get(q.id) ?? [];
    const found = ms.find((m) => m.details.matchedPassageExcerpt);
    if (found && !sourceBlockBlueMatch.has(q.sourceBlockId)) {
      sourceBlockBlueMatch.set(q.sourceBlockId, found);
    }
  }

  function renderFormattedDocxBlock(blk: FormattedDocBlock, idx: number) {
    const qMatches = blk.linkedQuestionId
      ? matchesByDraftQuestion.get(blk.linkedQuestionId) ?? []
      : [];
    const topMatch = qMatches[0];
    const blueSourceMatch = blk.linkedSourceBlockId
      ? sourceBlockBlueMatch.get(blk.linkedSourceBlockId)
      : undefined;

    const effectiveMatch = topMatch ?? blueSourceMatch;
    const isSelected =
      (blk.linkedQuestionId && selectedQuestionId === blk.linkedQuestionId) ||
      (effectiveMatch !== undefined && selectedMatchId === effectiveMatch.id);
    const style = effectiveMatch ? getHighlightStyle(effectiveMatch.level, isSelected) : null;

    // Check if this is the first formattedBlock for its linkedQuestionId so badge only renders once per question
    const isFirstForQuestion =
      Boolean(blk.linkedQuestionId) &&
      activeDraft!.formattedBlocks!.findIndex(
        (b) => b.linkedQuestionId === blk.linkedQuestionId
      ) === idx;

    const alignClass =
      blk.align === 'center'
        ? 'text-center'
        : blk.align === 'right'
          ? 'text-right'
          : blk.align === 'justify'
            ? 'text-justify'
            : 'text-left';

    const fontSizeStyle = blk.fontSizePt ? { fontSize: `${Math.min(24, Math.max(11, blk.fontSizePt * 1.25))}px` } : undefined;

    return (
      <div key={idx}>
        {blk.isPageBreakBefore && idx > 0 && (
          <div className="my-6 border-t-2 border-dashed border-slate-300 relative">
            <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 bg-white px-2 text-[10px] text-slate-400">
              分頁線
            </span>
          </div>
        )}

        {blk.isCoverBlock && idx === 0 && (
          <div className="mb-3 inline-block text-[11px] font-semibold px-2.5 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-200">
            {t.coverPageBadge}
          </div>
        )}

        <div
          ref={
            isFirstForQuestion && blk.linkedQuestionId
              ? (el) => {
                  questionRefs.current[blk.linkedQuestionId!] = el;
                }
              : undefined
          }
          onClick={() => {
            if (blk.linkedQuestionId && topMatch) {
              handleSelectQuestionInDocument(blk.linkedQuestionId);
            } else if (blueSourceMatch) {
              setSelectedMatchId(blueSourceMatch.id);
              setSelectedQuestionId(getMatchDisplaySide(blueSourceMatch).draftQId);
            }
          }}
          style={fontSizeStyle}
          className={[
            alignClass,
            blk.isCoverBlock ? 'opacity-65 text-slate-600' : 'text-slate-900',
            style ? style.highlight : 'py-0.5',
            'leading-relaxed',
          ].join(' ')}
        >
          {isFirstForQuestion && qMatches.length > 0 && (
            <span className="inline-flex items-center gap-1 mr-1.5 align-middle">
              {qMatches.slice(0, 3).map((m) => (
                <span
                  key={m.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedMatchId(m.id);
                    setSelectedQuestionId(blk.linkedQuestionId ?? null);
                  }}
                  className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1 rounded-full text-[11px] font-bold ${
                    getHighlightStyle(m.level, selectedMatchId === m.id).badge
                  }`}
                >
                  {matchIndexMap.get(m.id)}
                </span>
              ))}
            </span>
          )}

          {blk.kind === 'table' && blk.tableRows ? (
            <table className="w-full text-sm border-collapse border border-slate-400 my-2 bg-white/90">
              <tbody>
                {blk.tableRows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className="border border-slate-400 px-2.5 py-1.5 align-top whitespace-pre-line"
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <span className="whitespace-pre-line">{renderFormattedRuns(blk.runs)}</span>
          )}

          {blk.images && blk.images.filter((i) => !i.isDecorative && i.thumbnailDataUrl).length > 0 && (
            <div className="mt-2 flex flex-wrap gap-3">
              {blk.images
                .filter((i) => !i.isDecorative && i.thumbnailDataUrl)
                .map((img) => (
                  <img
                    key={img.id}
                    src={img.thumbnailDataUrl}
                    alt={img.name}
                    className="max-h-44 border border-slate-200 rounded bg-white p-1"
                  />
                ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  const totalHits = Math.max(1, draftMatches.length);
  const redPctBar = (redCount / totalHits) * 100;
  const yellowPctBar = (yellowCount / totalHits) * 100;
  const bluePctBar = (blueCount / totalHits) * 100;

  return (
    <div className="h-screen flex flex-col bg-[#E8ECF2] overflow-hidden">
      {/* Classic Academic Deep Navy Top Bar */}
      <header className="bg-[#0F2744] text-white border-b-2 border-[#B8924A] px-4 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0 z-20 shadow-xs">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 hover:bg-white/20 text-white cursor-pointer shrink-0 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {t.homeBtn}
          </button>

          {draftPapers.length > 1 ? (
            <select
              value={activeDraft.id}
              onChange={(e) => {
                onChangeSelectedDraftId(e.target.value);
                setSelectedMatchId(null);
                setSelectedQuestionId(null);
              }}
              className="text-sm font-bold text-white bg-white/10 border border-white/20 rounded-lg px-3 py-1 max-w-xs sm:max-w-md truncate focus:outline-none [&>option]:text-slate-900"
            >
              {draftPapers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.fileName}（{formatGrade(d.grade, lang)}・{formatSubject(d.subject, lang)}）
                </option>
              ))}
            </select>
          ) : (
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm font-bold text-white truncate max-w-xs sm:max-w-md">
                {activeDraft.fileName}
              </span>
              {activeDraft.paperVariant && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[#B8924A]/25 text-[#F6DFAD] border border-[#B8924A]/40 shrink-0">
                  {VARIANT_LABELS[activeDraft.paperVariant][lang]}
                </span>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => draftUploadRef.current?.click()}
            className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 rounded-lg bg-white/10 border border-white/15 hover:bg-white/20 text-slate-100 cursor-pointer shrink-0 transition-colors"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            {t.addDraftBtn}
          </button>
          <button
            type="button"
            onClick={() => {
              onRemovePaper(activeDraft.id);
              setSelectedMatchId(null);
              setSelectedQuestionId(null);
              if (draftPapers.length <= 1) {
                onBackHome();
              }
            }}
            className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 rounded-lg bg-red-500/20 border border-red-400/30 hover:bg-red-500/35 text-red-100 cursor-pointer shrink-0 transition-colors"
            title={t.removeFileTitle}
          >
            <Trash2 className="w-3.5 h-3.5" />
            {t.removeFileTitle}
          </button>
          <input
            ref={draftUploadRef}
            type="file"
            accept=".docx,.pdf,.zip"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                const mapped = Array.from(e.target.files).map((f) => ({
                  file: f,
                  relativePath: f.name,
                }));
                onIngestFiles(mapped, 'draft');
              }
              e.target.value = '';
            }}
          />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div
            className="inline-flex items-center rounded-lg bg-white/10 border border-white/20 p-0.5"
            role="group"
            aria-label="Language"
          >
            <button
              type="button"
              onClick={() => onChangeLang('zh')}
              className={`px-2 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                lang === 'zh' ? 'bg-[#B8924A] text-white' : 'text-slate-200 hover:text-white'
              }`}
            >
              中
            </button>
            <button
              type="button"
              onClick={() => onChangeLang('en')}
              className={`px-2 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                lang === 'en' ? 'bg-[#B8924A] text-white' : 'text-slate-200 hover:text-white'
              }`}
            >
              EN
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenReportView}
            className="inline-flex items-center gap-1.5 text-xs font-bold px-4 py-1.5 rounded-lg bg-[#B8924A] hover:bg-[#A6803B] text-white cursor-pointer shrink-0 shadow-xs transition-colors"
          >
            <FileCheck2 className="w-3.5 h-3.5" />
            {t.reportBtn}
          </button>
        </div>
      </header>

      {/* Main Split Workspace: Left Original-Format Document + Right Turnitin Match Overview */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        {/* LEFT: Original-Format Paper Document Viewer */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-7 space-y-6">
          {hasPdfOriginalPages ? (
            /* MODE A: Original PDF Page Canvas Render with Interactive Highlight Overlays */
            <div className="space-y-6 max-w-3xl mx-auto">
              {activeDraft.pdfPages!.map((pg) => {
                // Collect all matched questions whose bounding boxes sit on this page
                const pageOverlays: {
                  q: ParsedQuestion;
                  match: SimilarityMatch;
                  box: NonNullable<ParsedQuestion['pdfBoxes']>[number];
                }[] = [];

                if (!pg.isCoverPage) {
                  for (const q of activeDraft.questions) {
                    const qMs = matchesByDraftQuestion.get(q.id);
                    if (!qMs || qMs.length === 0 || !q.pdfBoxes) continue;
                    const topM = qMs[0];
                    for (const box of q.pdfBoxes) {
                      if (box.pageNum === pg.pageNum) {
                        pageOverlays.push({ q, match: topM, box });
                      }
                    }
                  }
                }

                return (
                  <div
                    key={pg.pageNum}
                    className="relative bg-white shadow-md border border-slate-300 mx-auto overflow-hidden"
                  >
                    <div className="bg-slate-100 border-b border-slate-200 px-3 py-1 flex items-center justify-between text-[11px] text-slate-500">
                      <span>第 {pg.pageNum} 頁</span>
                      {pg.isCoverPage && (
                        <span className="font-semibold text-slate-600">
                          試卷封面頁（已自動排除查重）
                        </span>
                      )}
                    </div>

                    <div className="relative w-full">
                      <img
                        src={pg.imageDataUrl}
                        alt={`試卷第 ${pg.pageNum} 頁`}
                        className="w-full h-auto block select-none"
                      />

                      {/* Interactive Color Highlight Overlays mapped to PDF coordinates */}
                      {pageOverlays.map(({ q, match, box }, oIdx) => {
                        const isSel = selectedQuestionId === q.id || selectedMatchId === match.id;
                        const st = getHighlightStyle(match.level, isSel);
                        return (
                          <div
                            key={`${q.id}_${oIdx}`}
                            ref={(el) => {
                              if (!questionRefs.current[q.id]) {
                                questionRefs.current[q.id] = el;
                              }
                            }}
                            onClick={() => handleSelectQuestionInDocument(q.id)}
                            style={{
                              left: `${box.xPct}%`,
                              top: `${box.yPct}%`,
                              width: `${box.wPct}%`,
                              height: `${box.hPct}%`,
                            }}
                            className={`absolute rounded-xs cursor-pointer transition-all ${st.pdfOverlay}`}
                            title={`第 ${q.questionNumber} 題：點擊於右側查看相似題目`}
                          >
                            <span
                              className={`absolute -left-2.5 -top-2.5 inline-flex items-center justify-center min-w-[20px] h-5 px-1 rounded-full text-[11px] font-bold shadow ${st.badge}`}
                            >
                              {matchIndexMap.get(match.id)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : hasRawDocxOriginal ? (
            /* MODE B1: 100% Exact Word (.docx) Original Layout via docx-preview + Turnitin Highlights */
            <DocxOriginalViewer
              paperId={activeDraft.id}
              questions={activeDraft.questions}
              matchesByQuestion={matchesByDraftQuestion}
              matchIndexMap={matchIndexMap}
              selectedQuestionId={selectedQuestionId}
              selectedMatchId={selectedMatchId}
              onSelectQuestion={handleSelectQuestionInDocument}
              onSelectMatch={(mId, qId) => {
                setSelectedMatchId(mId);
                setSelectedQuestionId(qId);
              }}
              registerQuestionRef={(qId, el) => {
                questionRefs.current[qId] = el;
              }}
            />
          ) : hasFormattedDocxBlocks ? (
            /* MODE B2: Structured Word Layout Fallback */
            <div className="bg-white shadow-md border border-slate-300/80 max-w-3xl mx-auto px-8 sm:px-14 py-10 min-h-full space-y-2.5">
              {activeDraft.formattedBlocks!.map((blk, idx) => renderFormattedDocxBlock(blk, idx))}
            </div>
          ) : (
            /* MODE C: Fallback Paper Sheet View (for Sample / Legacy JSON) */
            <div className="bg-white shadow-md border border-slate-300/80 max-w-3xl mx-auto px-8 sm:px-12 py-10 min-h-full rounded-xs">
              <div className="text-center border-b border-slate-200 pb-4 mb-7">
                <div className="text-xs text-slate-500 font-medium">
                  {activeDraft.academicYear}學年｜{GRADE_LABELS[activeDraft.grade]}｜
                  {activeDraft.subject}｜{activeDraft.assessmentType}（{activeDraft.paperCode}）
                </div>
                <h2 className="text-lg font-bold text-slate-900 mt-1">{activeDraft.fileName}</h2>
              </div>

              <div className="space-y-5 text-[15px] leading-relaxed text-slate-900">
                {fallbackDocumentItems.map((item, idx) => {
                  if (item.kind === 'section') {
                    return (
                      <div
                        key={`sec_${idx}`}
                        className="pt-3 pb-1 text-base font-bold text-slate-900 border-b border-slate-200"
                      >
                        {item.label}
                      </div>
                    );
                  }

                  if (item.kind === 'source') {
                    const bluePassageMatch = item.linkedQuestionIds
                      .flatMap((qid) => matchesByDraftQuestion.get(qid) ?? [])
                      .find((m) => m.details.matchedPassageExcerpt);
                    const isSelected =
                      bluePassageMatch !== undefined && selectedMatchId === bluePassageMatch.id;

                    return (
                      <div
                        key={item.block.id}
                        onClick={() => {
                          if (bluePassageMatch) {
                            setSelectedMatchId(bluePassageMatch.id);
                            setSelectedQuestionId(
                              getMatchDisplaySide(bluePassageMatch).draftQId
                            );
                          }
                        }}
                        className={`p-4 rounded-md border text-sm whitespace-pre-line ${
                          bluePassageMatch
                            ? isSelected
                              ? 'bg-blue-100 border-blue-500 ring-2 ring-blue-500/40 cursor-pointer'
                              : 'bg-blue-50/90 border-blue-300 hover:bg-blue-100/80 cursor-pointer'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="flex items-center gap-2 font-bold text-slate-800 mb-1.5">
                          {bluePassageMatch && (
                            <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] font-bold">
                              {matchIndexMap.get(bluePassageMatch.id)}
                            </span>
                          )}
                          <span>{item.block.label}</span>
                        </div>
                        {item.block.text}
                      </div>
                    );
                  }

                  const q = item.question;
                  const qMatches = matchesByDraftQuestion.get(q.id) ?? [];
                  const topMatch = qMatches[0];
                  const isSelected = selectedQuestionId === q.id;
                  const style = topMatch ? getHighlightStyle(topMatch.level, isSelected) : null;

                  return (
                    <div
                      key={q.id}
                      ref={(el) => {
                        questionRefs.current[q.id] = el;
                      }}
                      onClick={() => {
                        if (topMatch) handleSelectQuestionInDocument(q.id);
                      }}
                      className={topMatch ? 'cursor-pointer' : ''}
                    >
                      <div className={style ? style.highlight : 'py-0.5'}>
                        {qMatches.length > 0 && (
                          <span className="inline-flex items-center gap-1 mr-1.5 align-middle">
                            {qMatches.slice(0, 3).map((m) => (
                              <span
                                key={m.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedMatchId(m.id);
                                  setSelectedQuestionId(q.id);
                                }}
                                className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1 rounded-full text-[11px] font-bold ${
                                  getHighlightStyle(m.level, selectedMatchId === m.id).badge
                                }`}
                              >
                                {matchIndexMap.get(m.id)}
                              </span>
                            ))}
                          </span>
                        )}
                        <span className="font-bold mr-1.5">{q.questionNumber}.</span>
                        <span className="whitespace-pre-line">{q.stemText}</span>
                      </div>

                      {q.mcOptions.length > 0 && (
                        <div className="mt-1.5 pl-6 grid grid-cols-1 sm:grid-cols-2 gap-1 text-sm">
                          {q.mcOptions.map((o) => (
                            <div
                              key={o.label}
                              className={
                                topMatch?.level === 'red' ? 'bg-red-50/90 px-1.5 py-0.5 rounded' : ''
                              }
                            >
                              <strong>{o.label}.</strong> {o.text}
                            </div>
                          ))}
                        </div>
                      )}

                      {q.images.filter((i) => !i.isDecorative && i.thumbnailDataUrl).length > 0 && (
                        <div className="mt-2.5 pl-6 flex flex-wrap gap-3">
                          {q.images
                            .filter((i) => !i.isDecorative && i.thumbnailDataUrl)
                            .map((img) => (
                              <img
                                key={img.id}
                                src={img.thumbnailDataUrl}
                                alt={img.name}
                                className="max-h-36 border border-slate-200 rounded bg-white p-1"
                              />
                            ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </main>

        {/* RIGHT: Classic Academic Turnitin-style Match Overview Sidebar */}
        <aside className="w-full lg:w-[400px] xl:w-[430px] bg-[#FAF9F5] border-t lg:border-t-0 lg:border-l border-[#CBD5E1] flex flex-col shrink-0 h-[44vh] lg:h-full shadow-[-4px_0_18px_rgba(15,39,68,0.06)]">
          <div className="bg-[#163A63] text-white px-4 py-3 flex items-center justify-between shrink-0 border-b border-[#0F2744]">
            <div className="flex items-center gap-2">
              {activeMatch ? (
                <button
                  type="button"
                  onClick={() => setSelectedMatchId(null)}
                  className="inline-flex items-center gap-1 text-xs font-semibold bg-white/15 hover:bg-white/25 px-2.5 py-1 rounded-md cursor-pointer transition-colors"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  {t.allSources}
                </button>
              ) : (
                <SlidersHorizontal className="w-4 h-4 text-[#E8C988]" />
              )}
              <span className="text-sm font-bold tracking-wide">
                {activeMatch ? t.matchDetail : t.matchOverview}
              </span>
            </div>
            <span className="text-xs font-medium px-2 py-0.5 rounded bg-white/10 text-slate-100">
              {t.hitsCount(draftMatches.length)}
            </span>
          </div>

          {!activeMatch && (
            <div className="border-b border-[#DCE2EA] px-5 py-4 text-center bg-white shrink-0">
              <div
                className={`text-4xl font-extrabold tracking-tight ${
                  redCount > 0
                    ? 'text-[#B91C1C]'
                    : yellowCount > 0
                      ? 'text-[#B45309]'
                      : blueCount > 0
                        ? 'text-[#1D4ED8]'
                        : 'text-emerald-700'
                }`}
              >
                {overallSimilarityPct}%
              </div>
              <div className="text-xs text-slate-500 mt-0.5">{t.overallSimHint}</div>

              {/* Stacked Red/Yellow/Blue Ratio Bar */}
              {draftMatches.length > 0 && (
                <div className="mt-3 h-2 w-full rounded-full bg-slate-100 overflow-hidden flex">
                  {redCount > 0 && (
                    <div style={{ width: `${redPctBar}%` }} className="bg-[#DC2626] h-full" />
                  )}
                  {yellowCount > 0 && (
                    <div style={{ width: `${yellowPctBar}%` }} className="bg-[#D97706] h-full" />
                  )}
                  {blueCount > 0 && (
                    <div style={{ width: `${bluePctBar}%` }} className="bg-[#2563EB] h-full" />
                  )}
                </div>
              )}

              <div className="mt-3.5 flex items-center justify-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setLevelFilter('all')}
                  className={`text-[11px] font-semibold px-2.5 py-1 rounded-full cursor-pointer transition-colors ${
                    levelFilter === 'all'
                      ? 'bg-[#0F2744] text-white'
                      : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {t.filterAll(draftMatches.length)}
                </button>
                <button
                  type="button"
                  onClick={() => setLevelFilter(levelFilter === 'red' ? 'all' : 'red')}
                  className={`text-[11px] font-semibold px-2.5 py-1 rounded-full cursor-pointer transition-colors ${
                    levelFilter === 'red'
                      ? 'bg-[#DC2626] text-white'
                      : 'bg-red-50 text-[#B91C1C] border border-red-200 hover:bg-red-100'
                  }`}
                >
                  {t.filterRed(redCount)}
                </button>
                <button
                  type="button"
                  onClick={() => setLevelFilter(levelFilter === 'yellow' ? 'all' : 'yellow')}
                  className={`text-[11px] font-semibold px-2.5 py-1 rounded-full cursor-pointer transition-colors ${
                    levelFilter === 'yellow'
                      ? 'bg-[#D97706] text-white'
                      : 'bg-amber-50 text-[#B45309] border border-amber-200 hover:bg-amber-100'
                  }`}
                >
                  {t.filterYellow(yellowCount)}
                </button>
                <button
                  type="button"
                  onClick={() => setLevelFilter(levelFilter === 'blue' ? 'all' : 'blue')}
                  className={`text-[11px] font-semibold px-2.5 py-1 rounded-full cursor-pointer transition-colors ${
                    levelFilter === 'blue'
                      ? 'bg-[#2563EB] text-white'
                      : 'bg-blue-50 text-[#1D4ED8] border border-blue-200 hover:bg-blue-100'
                  }`}
                >
                  {t.filterBlue(blueCount)}
                </button>
              </div>
            </div>
          )}

          <div className="flex-1 overflow-y-auto">
            {activeMatch && activeSide && activeReview ? (
              <div className="p-4 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ${
                          getHighlightStyle(activeMatch.level, true).badge
                        }`}
                      >
                        {matchIndexMap.get(activeMatch.id)}
                      </span>
                      <span className="text-xs font-bold text-slate-800">
                        {formatLevelLabel(activeMatch.level, lang)}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500">
                      {formatScopeLabel(activeMatch.matchScope, lang)}
                    </div>
                  </div>
                  <div
                    className={`text-2xl font-extrabold ${
                      getHighlightStyle(activeMatch.level, true).textAccent
                    }`}
                  >
                    {activeMatch.score}%
                  </div>
                </div>

                {activeSide.targetPaper && activeSide.targetQ && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                    <div className="text-xs font-bold text-slate-900">
                      {t.matchedSourceLabel}
                      <span className="text-teal-800">
                        {activeSide.targetPaper.academicYear} |{' '}
                        {formatGrade(activeSide.targetPaper.grade, lang)} |{' '}
                        {formatSubject(activeSide.targetPaper.subject, lang)} |{' '}
                        {formatAssessmentType(activeSide.targetPaper.assessmentType, lang)} (
                        {formatPaperCode(activeSide.targetPaper.paperCode, lang)}){' '}
                        {lang === 'en'
                          ? `Q${activeSide.targetQ.questionNumber}`
                          : `第 ${activeSide.targetQ.questionNumber} 題`}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {t.fileLabel}
                      {activeSide.targetPaper.fileName}
                    </div>
                    <div className="bg-white border border-slate-200 rounded-lg p-3 text-xs text-slate-800 leading-relaxed whitespace-pre-line">
                      {activeSide.targetQ.stemText}
                      {activeSide.targetQ.tables.length > 0 && (
                        <div className="mt-2 space-y-2 overflow-x-auto">
                          {activeSide.targetQ.tables.map((tbl, tIdx) => (
                            <table
                              key={tIdx}
                              className="w-full text-[11px] border-collapse border border-slate-300"
                            >
                              <tbody>
                                {tbl.map((row, rIdx) => (
                                  <tr key={rIdx}>
                                    {row.map((cell, cIdx) => (
                                      <td
                                        key={cIdx}
                                        className="border border-slate-300 px-2 py-1 bg-slate-50/50 align-top"
                                      >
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
                      {activeSide.targetQ.mcOptions.length > 0 && (
                        <div className="mt-2 pt-2 border-t border-slate-100 space-y-1">
                          {activeSide.targetQ.mcOptions.map((o) => (
                            <div key={o.label}>
                              <strong>{o.label}.</strong> {o.text}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-slate-700">{t.reasonsLabel}</div>
                  {activeMatch.reasons.map((r, i) => (
                    <div
                      key={i}
                      className="text-xs px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-800"
                    >
                      {translateMatchReason(r, lang)}
                    </div>
                  ))}
                </div>

                {activeMatch.details.entityChanges &&
                  activeMatch.details.entityChanges.length > 0 && (
                    <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 space-y-1.5">
                      <div className="text-xs font-bold text-amber-900">
                        {t.entityMutationLabel}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {activeMatch.details.entityChanges.map((ec, i) => (
                          <span
                            key={i}
                            className="text-[11px] px-2 py-0.5 rounded bg-white border border-amber-200 text-slate-800"
                          >
                            {ec.targetVal} → <strong>{ec.draftVal}</strong>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                {activeMatch.details.imageMatch && (
                  <div className="rounded-lg bg-blue-50 border border-blue-200 p-3 space-y-2">
                    <div className="text-xs font-bold text-blue-900 flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5" />
                      {t.originalImageLabel(Math.round(activeMatch.details.imageMatch.similarity * 100))}
                    </div>
                    {activeMatch.details.imageMatch.targetImage.thumbnailDataUrl && (
                      <img
                        src={activeMatch.details.imageMatch.targetImage.thumbnailDataUrl}
                        alt="Matched figure"
                        className="max-h-32 mx-auto bg-white border border-blue-100 rounded p-1"
                      />
                    )}
                  </div>
                )}

                <div className="pt-3 border-t border-slate-200 space-y-2.5">
                  <input
                    type="text"
                    value={activeReview.note}
                    onChange={(e) =>
                      onUpdateReview(activeMatch.id, activeReview.status, e.target.value)
                    }
                    placeholder={t.notePlaceholder}
                    className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-teal-600"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateReview(activeMatch.id, 'confirmed_distinct', activeReview.note);
                      setSelectedMatchId(null);
                      setSelectedQuestionId(null);
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 text-xs py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer transition-colors"
                  >
                    <EyeOff className="w-3.5 h-3.5" />
                    {t.dismissMatchBtn}
                  </button>
                </div>
              </div>
            ) : (
              <div>
                {filteredMatches.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    {t.noMatchesInFilter}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {filteredMatches.map((m) => {
                      const num = matchIndexMap.get(m.id) ?? 0;
                      const side = getMatchDisplaySide(m);
                      const style = getHighlightStyle(m.level, false);

                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => handleSelectMatchFromSidebar(m)}
                          className="w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <span
                              className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold shrink-0 mt-0.5 ${style.badge}`}
                            >
                              {num}
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-900 truncate">
                                {side.targetPaper
                                  ? `${side.targetPaper.academicYear} ${formatGrade(side.targetPaper.grade, lang)} ${formatSubject(side.targetPaper.subject, lang)} ${formatAssessmentType(side.targetPaper.assessmentType, lang)}`
                                  : t.pastPaperFallback}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate mt-0.5">
                                {t.matchedQuestionShort(side.targetQ?.questionNumber ?? '?')} ·{' '}
                                {translateMatchReason(m.reasons[0] ?? '', lang)}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <span className={`text-sm font-bold ${style.textAccent}`}>{m.score}%</span>
                            <ChevronRight className="w-4 h-4 text-slate-400" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {dismissedMatches.length > 0 && (
                  <div className="border-t border-slate-200 bg-slate-50/70">
                    <button
                      type="button"
                      onClick={() => setShowDismissed((v) => !v)}
                      className="w-full px-4 py-2.5 text-xs font-semibold text-slate-600 hover:text-slate-900 flex items-center justify-between cursor-pointer"
                    >
                      <span>{t.dismissedSection(dismissedMatches.length)}</span>
                      {showDismissed ? (
                        <ChevronDown className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" />
                      )}
                    </button>
                    {showDismissed && (
                      <div className="divide-y divide-slate-200 border-t border-slate-200 bg-white">
                        {dismissedMatches.map((dm) => {
                          const side = getMatchDisplaySide(dm);
                          return (
                            <div
                              key={dm.id}
                              className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0 text-slate-500">
                                <div className="truncate font-medium">
                                  {side.targetPaper
                                    ? `${side.targetPaper.academicYear} ${formatGrade(side.targetPaper.grade, lang)}`
                                    : t.pastPaperFallback}{' '}
                                  · {t.matchedQuestionShort(side.targetQ?.questionNumber ?? '?')}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateReview(dm.id, 'pending', reviews[dm.id]?.note ?? '')
                                }
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F2744] hover:underline shrink-0 cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                                {t.restoreMatchBtn}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
