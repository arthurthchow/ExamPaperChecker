import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  CheckerThresholds,
  ExamPaperRecord,
  PaperRole,
  ReviewDecisionStatus,
  ReviewRecord,
} from './types';
import {
  classifyAcademicYearWindow,
  DEFAULT_THRESHOLDS,
  getCurrentAcademicYear,
  runExamSimilarityCheck,
  serializeSubjectQuestionBank,
} from './engine/similarityEngine';
import { ingestExamFiles, type FileWithRelativePath } from './engine/fileIngestor';
import { createSampleSchoolDataset } from './engine/sampleData';
import { CoverPage } from './components/CoverPage';
import { YearBankBrowserView } from './components/YearBankBrowserView';
import { TurnitinCheckerView } from './components/TurnitinCheckerView';
import { AuditReportView } from './components/AuditReportView';
import type { UiLang } from './i18n';
import { X } from 'lucide-react';

type ActivePage = 'cover' | 'checker' | 'bank' | 'report';

export function App() {
  const [lang, setLang] = useState<UiLang>('zh');
  const [schoolName, setSchoolName] = useState<string>('');
  const [subject, setSubject] = useState<string>('數學');
  const [baseAcademicYear, setBaseAcademicYear] = useState<string>(() => getCurrentAcademicYear());

  const [papers, setPapers] = useState<ExamPaperRecord[]>([]);
  const [reviews, setReviews] = useState<Record<string, ReviewRecord>>({});
  const [thresholds] = useState<CheckerThresholds>(DEFAULT_THRESHOLDS);

  const [activePage, setActivePage] = useState<ActivePage>('cover');
  const [selectedDraftId, setSelectedDraftId] = useState<string>('all');
  const [expandedMatchIds, setExpandedMatchIds] = useState<Set<string>>(new Set());

  const [isIngesting, setIsIngesting] = useState<boolean>(false);
  const [ingestStatus, setIngestStatus] = useState<string>('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const cancelIngestRef = useRef<boolean>(false);

  function showToast(msg: string) {
    setToastMessage(msg);
  }

  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => setToastMessage(null), 4000);
    return () => clearTimeout(t);
  }, [toastMessage]);

  const matches = useMemo(
    () => runExamSimilarityCheck(papers, baseAcademicYear, thresholds),
    [papers, baseAcademicYear, thresholds]
  );

  useEffect(() => {
    if (matches.length > 0 && expandedMatchIds.size === 0) {
      setExpandedMatchIds(new Set(matches.map((m) => m.id)));
    }
  }, [matches, expandedMatchIds.size]);

  async function handleIngestFiles(
    files: FileWithRelativePath[],
    role: PaperRole,
    autoNavigateToChecker = false
  ) {
    cancelIngestRef.current = false;
    setIsIngesting(true);
    setIngestStatus('準備讀取檔案……');
    try {
      const res = await ingestExamFiles(files, {
        role,
        defaultAcademicYear: baseAcademicYear,
        defaultSubject: subject,
        onProgress: (cur, total, name) => {
          setIngestStatus(`(${cur}/${total}) ${name}`);
        },
        shouldCancel: () => cancelIngestRef.current,
      });

      if (res.loadedBankMeta) {
        if (res.loadedBankMeta.subject) setSubject(res.loadedBankMeta.subject);
        if (res.loadedBankMeta.schoolName && !schoolName) {
          setSchoolName(res.loadedBankMeta.schoolName);
        }
        if (res.loadedBankMeta.baseAcademicYear) {
          setBaseAcademicYear(res.loadedBankMeta.baseAcademicYear);
        }
      }

      if (res.cancelled) {
        if (res.papers.length > 0) {
          setPapers((prev) => [...prev, ...res.papers]);
        }
        showToast(lang === 'en' ? 'Upload cancelled.' : '已取消讀取其餘檔案。');
      } else if (res.papers.length > 0) {
        setPapers((prev) => [...prev, ...res.papers]);
        if (role === 'draft') {
          setSelectedDraftId(res.papers[0].id);
        }
        const totalQs = res.papers.reduce((s, p) => s + p.questions.length, 0);
        showToast(`已載入 ${res.papers.length} 份試卷（共 ${totalQs} 題）。`);
        if (autoNavigateToChecker) {
          setActivePage('checker');
        }
      } else if (res.errors.length > 0) {
        showToast(res.errors[0]);
      }
    } finally {
      setIsIngesting(false);
      setIngestStatus('');
    }
  }

  function handleCancelIngest() {
    cancelIngestRef.current = true;
  }

  function handleClearRolePapers(role: PaperRole) {
    setPapers((prev) => prev.filter((p) => p.role !== role));
    if (role === 'draft') {
      setSelectedDraftId('all');
    }
  }

  function handleUpdatePaperMeta(
    paperId: string,
    patch: Partial<
      Pick<
        ExamPaperRecord,
        'academicYear' | 'grade' | 'assessmentType' | 'paperCode' | 'role' | 'subject'
      >
    >
  ) {
    setPapers((prev) => prev.map((p) => (p.id === paperId ? { ...p, ...patch } : p)));
  }

  function handleRemovePaper(paperId: string) {
    setPapers((prev) => prev.filter((p) => p.id !== paperId));
    if (selectedDraftId === paperId) {
      setSelectedDraftId('all');
    }
  }

  function handlePruneOlderThanThreeYears() {
    const beforeCount = papers.length;
    const next = papers.filter((p) => {
      if (p.role !== 'bank') return true;
      return classifyAcademicYearWindow(p.academicYear, baseAcademicYear) !== 'older_than_3_years';
    });
    const removed = beforeCount - next.length;
    setPapers(next);
    showToast(`已篩除 ${removed} 份超過三年的舊試卷。`);
  }

  function handleExportBankJson() {
    const bankPapers = papers.filter((p) => p.role === 'bank');
    if (bankPapers.length === 0) {
      showToast('題庫區目前沒有試卷可供匯出。');
      return;
    }
    const jsonStr = serializeSubjectQuestionBank({
      subject,
      schoolName,
      baseAcademicYear,
      bankPapers,
    });
    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeSubj = (subject || '科目').replace(/[\\/:*?"<>|]/g, '_');
    a.download = `${safeSubj}_三年試卷題庫_${baseAcademicYear}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`已匯出「${safeSubj}_三年試卷題庫_${baseAcademicYear}.json」。`);
  }

  function handleLoadSampleDataset() {
    const samples = createSampleSchoolDataset();
    const firstDraft = samples.find((p) => p.role === 'draft');
    setSubject('綜合示範題庫');
    setBaseAcademicYear('2026-2027');
    setPapers(samples);
    setReviews({});
    setSelectedDraftId(firstDraft ? firstDraft.id : 'all');
    const sampleMatches = runExamSimilarityCheck(samples, '2026-2027', thresholds);
    setExpandedMatchIds(new Set(sampleMatches.map((m) => m.id)));
    setActivePage('checker');
  }

  function handleUpdateReview(matchId: string, status: ReviewDecisionStatus, note = '') {
    setReviews((prev) => ({
      ...prev,
      [matchId]: {
        matchId,
        status,
        note,
        updatedAt: new Date().toISOString(),
      },
    }));
  }

  function handleToggleExpandMatch(matchId: string) {
    setExpandedMatchIds((prev) => {
      const next = new Set(prev);
      if (next.has(matchId)) next.delete(matchId);
      else next.add(matchId);
      return next;
    });
  }

  return (
    <>
      {activePage === 'cover' && (
        <CoverPage
          lang={lang}
          onChangeLang={setLang}
          papers={papers}
          isIngesting={isIngesting}
          ingestStatus={ingestStatus}
          onIngestFiles={handleIngestFiles}
          onCancelIngest={handleCancelIngest}
          onRemovePaper={handleRemovePaper}
          onClearRolePapers={handleClearRolePapers}
          onOpenYearBrowser={() => setActivePage('bank')}
          onOpenChecker={() => setActivePage('checker')}
          onLoadSampleDataset={handleLoadSampleDataset}
        />
      )}

      {activePage === 'bank' && (
        <YearBankBrowserView
          lang={lang}
          onChangeLang={setLang}
          papers={papers}
          baseAcademicYear={baseAcademicYear}
          onBackHome={() => setActivePage('cover')}
          onUpdatePaperMeta={handleUpdatePaperMeta}
          onRemovePaper={handleRemovePaper}
          onPruneOlderThanThreeYears={handlePruneOlderThanThreeYears}
          onExportBankJson={handleExportBankJson}
        />
      )}

      {activePage === 'checker' && (
        <TurnitinCheckerView
          lang={lang}
          onChangeLang={setLang}
          papers={papers}
          matches={matches}
          reviews={reviews}
          selectedDraftId={selectedDraftId}
          onChangeSelectedDraftId={setSelectedDraftId}
          onUpdateReview={handleUpdateReview}
          onIngestFiles={(files, role) => handleIngestFiles(files, role, false)}
          onRemovePaper={handleRemovePaper}
          onBackHome={() => setActivePage('cover')}
          onOpenReportView={() => setActivePage('report')}
        />
      )}

      {activePage === 'report' && (
        <div className="min-h-screen bg-[#E8ECF2] p-4 sm:p-6">
          <div className="max-w-5xl mx-auto">
            <AuditReportView
              lang={lang}
              onChangeLang={setLang}
              schoolName={schoolName}
              subject={subject}
              baseAcademicYear={baseAcademicYear}
              papers={papers}
              matches={matches}
              reviews={reviews}
              levelFilter="all"
              scopeFilter="all"
              statusFilter="all"
              selectedDraftId={selectedDraftId}
              searchQuery=""
              thresholds={thresholds}
              expandedMatchIds={expandedMatchIds}
              onToggleExpandMatch={handleToggleExpandMatch}
              onExpandAllMatches={() =>
                setExpandedMatchIds(new Set(matches.map((m) => m.id)))
              }
              onCollapseAllMatches={() => setExpandedMatchIds(new Set())}
              onBackToWorkbench={() => setActivePage('checker')}
              onNotify={showToast}
            />
          </div>
        </div>
      )}

      {toastMessage && (
        <div className="no-print fixed bottom-5 right-5 z-50 max-w-md bg-slate-900 text-white text-xs font-medium px-4 py-3 rounded-xl shadow-lg flex items-center justify-between gap-3">
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </>
  );
}

export default App;
