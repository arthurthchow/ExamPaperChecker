import React, { useRef, useState } from 'react';
import {
  Archive,
  ArrowRight,
  BookOpenCheck,
  CalendarRange,
  FilePlus2,
  FolderInput,
  Sparkles,
} from 'lucide-react';
import type { ExamPaperRecord, PaperRole } from '../types';
import { collectFilesFromDataTransfer, type FileWithRelativePath } from '../engine/fileIngestor';
import { UI_TEXT, type UiLang } from '../i18n';

interface CoverPageProps {
  lang: UiLang;
  onChangeLang: (lang: UiLang) => void;
  papers: ExamPaperRecord[];
  isIngesting: boolean;
  ingestStatus: string;
  onIngestFiles: (
    files: FileWithRelativePath[],
    role: PaperRole,
    autoNavigateToChecker?: boolean
  ) => void;
  onOpenYearBrowser: () => void;
  onOpenChecker: () => void;
  onLoadSampleDataset: () => void;
}

export const CoverPage: React.FC<CoverPageProps> = ({
  lang,
  onChangeLang,
  papers,
  isIngesting,
  ingestStatus,
  onIngestFiles,
  onOpenYearBrowser,
  onOpenChecker,
  onLoadSampleDataset,
}) => {
  const bankFileRef = useRef<HTMLInputElement>(null);
  const bankFolderRef = useRef<HTMLInputElement>(null);
  const draftFileRef = useRef<HTMLInputElement>(null);
  const [dragZone, setDragZone] = useState<PaperRole | null>(null);

  const t = UI_TEXT[lang];
  const bankCount = papers.filter((p) => p.role === 'bank').length;
  const draftCount = papers.filter((p) => p.role === 'draft').length;

  function handleFileInput(fileList: FileList | null, role: PaperRole, autoNavigate: boolean) {
    if (!fileList || fileList.length === 0) return;
    const mapped: FileWithRelativePath[] = Array.from(fileList).map((f) => ({
      file: f,
      relativePath: (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name,
    }));
    onIngestFiles(mapped, role, autoNavigate);
  }

  async function handleDrop(e: React.DragEvent, role: PaperRole, autoNavigate: boolean) {
    e.preventDefault();
    e.stopPropagation();
    setDragZone(null);
    const collected = await collectFilesFromDataTransfer(e.dataTransfer);
    if (collected.length > 0) {
      onIngestFiles(collected, role, autoNavigate);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF9F5] flex flex-col">
      {/* Classic Academic Deep Navy Top Banner */}
      <header className="bg-[#0F2744] text-white border-b-4 border-[#B8924A] shadow-sm">
        <div className="max-w-[1380px] mx-auto px-6 sm:px-10 py-7 sm:py-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
              <BookOpenCheck className="w-6 h-6 text-[#E8C988]" />
            </div>
            <div>
              <h1 className="font-academic-serif text-2xl sm:text-3xl font-bold tracking-wide text-white">
                {t.brandTitle}
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 mt-1">{t.brandSubtitle}</p>
            </div>
          </div>

          {/* Right side: Badges + Language Switch (中 / EN) */}
          <div className="flex items-center gap-2.5 text-xs font-medium shrink-0 self-start sm:self-center">
            {(bankCount > 0 || draftCount > 0) && (
              <>
                <span className="px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 text-slate-100">
                  {t.bankBadge(bankCount)}
                </span>
                <span className="px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 text-slate-100">
                  {t.draftBadge(draftCount)}
                </span>
              </>
            )}

            <div
              className="inline-flex items-center rounded-lg bg-white/10 border border-white/20 p-0.5"
              role="group"
              aria-label="Language"
            >
              <button
                type="button"
                onClick={() => onChangeLang('zh')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  lang === 'zh'
                    ? 'bg-[#B8924A] text-white'
                    : 'text-slate-200 hover:text-white'
                }`}
              >
                中
              </button>
              <button
                type="button"
                onClick={() => onChangeLang('en')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  lang === 'en'
                    ? 'bg-[#B8924A] text-white'
                    : 'text-slate-200 hover:text-white'
                }`}
              >
                EN
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Ivory Workspace with Wide Symmetric Three-Card Grid */}
      <main className="flex-1 flex flex-col items-center justify-center px-6 sm:px-10 py-10 sm:py-14">
        <div className="w-full max-w-[1380px] space-y-9">
          {isIngesting && (
            <div className="mx-auto max-w-md text-center text-xs font-semibold text-[#0F2744] bg-[#E8EEF5] border border-[#BFD0E4] rounded-full px-5 py-2.5 shadow-2xs">
              {t.readingStatus(ingestStatus)}
            </div>
          )}

          {/* Three Main Action Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
            {/* Card 1: 上傳歷年考題庫 */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragZone('bank');
              }}
              onDragLeave={() => setDragZone(null)}
              onDrop={(e) => handleDrop(e, 'bank', false)}
              className={`group bg-white rounded-2xl border-t-4 border-t-[#0F2744] border transition-all duration-200 p-8 lg:p-9 min-h-[340px] flex flex-col justify-between ${
                dragZone === 'bank'
                  ? 'border-[#0F2744] ring-4 ring-[#0F2744]/10 -translate-y-0.5 shadow-lg'
                  : 'border-[#DCE2EA] shadow-[0_4px_20px_rgba(15,39,68,0.06)] hover:shadow-[0_10px_28px_rgba(15,39,68,0.10)] hover:-translate-y-0.5'
              }`}
            >
              <div>
                <div className="flex items-center justify-between mb-5">
                  <div className="w-13 h-13 rounded-xl bg-[#EEF3F9] text-[#0F2744] flex items-center justify-center border border-[#D4DFEC]">
                    <Archive className="w-6 h-6" />
                  </div>
                  <span className="text-[11px] font-bold tracking-wider uppercase px-2.5 py-1 rounded-full bg-slate-100 text-slate-600">
                    Step 01
                  </span>
                </div>
                <h2 className="font-academic-serif text-xl lg:text-2xl font-bold text-[#0F2744]">
                  {t.card1Title}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-2.5 leading-relaxed">{t.card1Desc}</p>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {['.docx', '.pdf', '.zip', '.json'].map((ext) => (
                    <span
                      key={ext}
                      className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-600"
                    >
                      {ext}
                    </span>
                  ))}
                </div>
                {bankCount > 0 && (
                  <div className="mt-4 inline-flex items-center text-xs font-semibold px-3 py-1 rounded-full bg-[#EEF3F9] text-[#0F2744] border border-[#CBD8E8]">
                    {t.card1Loaded(bankCount)}
                  </div>
                )}
              </div>

              <div className="mt-8 space-y-2.5">
                <button
                  type="button"
                  onClick={() => bankFileRef.current?.click()}
                  className="w-full py-3 px-4 rounded-xl bg-[#0F2744] hover:bg-[#193B66] text-white text-sm font-semibold transition-colors cursor-pointer shadow-xs"
                >
                  {t.card1BtnFile}
                </button>
                <button
                  type="button"
                  onClick={() => bankFolderRef.current?.click()}
                  className="w-full py-2.5 px-4 rounded-xl border border-[#D5DCE6] hover:bg-[#F4F6F9] text-[#1E293B] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <FolderInput className="w-3.5 h-3.5 text-[#0F2744]" />
                  {t.card1BtnFolder}
                </button>
              </div>

              <input
                ref={bankFileRef}
                type="file"
                accept=".docx,.pdf,.json,.zip"
                multiple
                className="hidden"
                onChange={(e) => {
                  handleFileInput(e.target.files, 'bank', false);
                  e.target.value = '';
                }}
              />
              <input
                ref={bankFolderRef}
                type="file"
                webkitdirectory=""
                multiple
                className="hidden"
                onChange={(e) => {
                  handleFileInput(e.target.files, 'bank', false);
                  e.target.value = '';
                }}
              />
            </div>

            {/* Card 2: 上傳新的草稿 */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragZone('draft');
              }}
              onDragLeave={() => setDragZone(null)}
              onDrop={(e) => handleDrop(e, 'draft', true)}
              className={`group bg-white rounded-2xl border-t-4 border-t-[#B91C1C] border transition-all duration-200 p-8 lg:p-9 min-h-[340px] flex flex-col justify-between ${
                dragZone === 'draft'
                  ? 'border-[#B91C1C] ring-4 ring-[#B91C1C]/10 -translate-y-0.5 shadow-lg'
                  : 'border-[#DCE2EA] shadow-[0_4px_20px_rgba(15,39,68,0.06)] hover:shadow-[0_10px_28px_rgba(15,39,68,0.10)] hover:-translate-y-0.5'
              }`}
            >
              <div>
                <div className="flex items-center justify-between mb-5">
                  <div className="w-13 h-13 rounded-xl bg-red-50 text-[#B91C1C] flex items-center justify-center border border-red-200/80">
                    <FilePlus2 className="w-6 h-6" />
                  </div>
                  <span className="text-[11px] font-bold tracking-wider uppercase px-2.5 py-1 rounded-full bg-red-50 text-[#B91C1C]">
                    Step 02
                  </span>
                </div>
                <h2 className="font-academic-serif text-xl lg:text-2xl font-bold text-[#0F2744]">
                  {t.card2Title}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-2.5 leading-relaxed">{t.card2Desc}</p>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {['.docx', '.pdf', '.zip'].map((ext) => (
                    <span
                      key={ext}
                      className="text-[11px] font-mono px-2 py-0.5 rounded bg-red-50/70 text-[#991B1B]"
                    >
                      {ext}
                    </span>
                  ))}
                </div>
                {draftCount > 0 && (
                  <div className="mt-4 inline-flex items-center text-xs font-semibold px-3 py-1 rounded-full bg-red-50 text-[#B91C1C] border border-red-200">
                    {t.card2Loaded(draftCount)}
                  </div>
                )}
              </div>

              <div className="mt-8 space-y-2.5">
                <button
                  type="button"
                  onClick={() => draftFileRef.current?.click()}
                  className="w-full py-3 px-4 rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] text-white text-sm font-semibold transition-colors cursor-pointer shadow-xs"
                >
                  {t.card2BtnFile}
                </button>
                {draftCount > 0 && (
                  <button
                    type="button"
                    onClick={onOpenChecker}
                    className="w-full py-2.5 px-4 rounded-xl border border-red-200 bg-red-50/60 hover:bg-red-50 text-[#991B1B] text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer"
                  >
                    {t.card2BtnEnter}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <input
                ref={draftFileRef}
                type="file"
                accept=".docx,.pdf,.zip"
                multiple
                className="hidden"
                onChange={(e) => {
                  handleFileInput(e.target.files, 'draft', true);
                  e.target.value = '';
                }}
              />
            </div>

            {/* Card 3: 查看不同年份的考卷 */}
            <div className="group bg-white rounded-2xl border-t-4 border-t-[#B8924A] border border-[#DCE2EA] shadow-[0_4px_20px_rgba(15,39,68,0.06)] hover:shadow-[0_10px_28px_rgba(15,39,68,0.10)] hover:-translate-y-0.5 transition-all duration-200 p-8 lg:p-9 min-h-[340px] flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-5">
                  <div className="w-13 h-13 rounded-xl bg-[#FBF6EC] text-[#8F6B28] flex items-center justify-center border border-[#E8D7B4]">
                    <CalendarRange className="w-6 h-6" />
                  </div>
                  <span className="text-[11px] font-bold tracking-wider uppercase px-2.5 py-1 rounded-full bg-amber-50 text-[#8F6B28]">
                    Archive
                  </span>
                </div>
                <h2 className="font-academic-serif text-xl lg:text-2xl font-bold text-[#0F2744]">
                  {t.card3Title}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-2.5 leading-relaxed">{t.card3Desc}</p>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {['S1–S6', '3 Years', '.json'].map((tag) => (
                    <span
                      key={tag}
                      className="text-[11px] font-mono px-2 py-0.5 rounded bg-amber-50/80 text-[#8F6B28]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-8">
                <button
                  type="button"
                  onClick={onOpenYearBrowser}
                  className="w-full py-3 px-4 rounded-xl border-2 border-[#0F2744] text-[#0F2744] hover:bg-[#0F2744] hover:text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  {t.card3Btn}
                </button>
              </div>
            </div>
          </div>

          {/* Subtle Demo Entry */}
          <div className="text-center pt-1">
            <button
              type="button"
              onClick={onLoadSampleDataset}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-[#0F2744] underline underline-offset-4 cursor-pointer transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#B8924A]" />
              {t.demoBtn}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};
