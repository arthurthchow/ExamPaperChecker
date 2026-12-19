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

interface CoverPageProps {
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
        <div className="max-w-5xl mx-auto px-6 py-7 sm:py-9 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
              <BookOpenCheck className="w-6 h-6 text-[#E8C988]" />
            </div>
            <div>
              <div className="flex items-baseline gap-2.5 flex-wrap">
                <h1 className="font-academic-serif text-2xl sm:text-3xl font-bold tracking-wide text-white">
                  校卷易
                </h1>
                <span className="text-sm sm:text-base font-medium tracking-wider text-[#E8C988]">
                  exampaperchecker
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-300 mt-1">
                科務審卷查重平台・支援 Word (.docx)、電子版 PDF (.pdf) 及科目題庫 (.json)
              </p>
            </div>
          </div>

          {(bankCount > 0 || draftCount > 0) && (
            <div className="flex items-center gap-2 text-xs font-medium shrink-0">
              <span className="px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 text-slate-100">
                題庫 {bankCount} 份
              </span>
              <span className="px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 text-slate-100">
                草稿 {draftCount} 份
              </span>
            </div>
          )}
        </div>
      </header>

      {/* Main Ivory Workspace with Symmetric Three-Card Grid */}
      <main className="flex-1 flex flex-col items-center justify-center px-5 py-10 sm:py-14">
        <div className="w-full max-w-5xl space-y-8">
          {isIngesting && (
            <div className="mx-auto max-w-md text-center text-xs font-semibold text-[#0F2744] bg-[#E8EEF5] border border-[#BFD0E4] rounded-full px-5 py-2.5 shadow-2xs">
              正在讀取試卷：{ingestStatus}
            </div>
          )}

          {/* Three Main Action Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Card 1: 上傳歷年考題庫 */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragZone('bank');
              }}
              onDragLeave={() => setDragZone(null)}
              onDrop={(e) => handleDrop(e, 'bank', false)}
              className={`group bg-white rounded-2xl border-t-4 border-t-[#0F2744] border transition-all duration-200 p-7 flex flex-col justify-between ${
                dragZone === 'bank'
                  ? 'border-[#0F2744] ring-4 ring-[#0F2744]/10 -translate-y-0.5 shadow-lg'
                  : 'border-[#DCE2EA] shadow-[0_4px_20px_rgba(15,39,68,0.06)] hover:shadow-[0_10px_28px_rgba(15,39,68,0.10)] hover:-translate-y-0.5'
              }`}
            >
              <div>
                <div className="flex items-center justify-between mb-5">
                  <div className="w-12 h-12 rounded-xl bg-[#EEF3F9] text-[#0F2744] flex items-center justify-center border border-[#D4DFEC]">
                    <Archive className="w-6 h-6" />
                  </div>
                  <span className="text-[11px] font-bold tracking-wider uppercase px-2.5 py-1 rounded-full bg-slate-100 text-slate-600">
                    Step 01
                  </span>
                </div>
                <h2 className="font-academic-serif text-xl font-bold text-[#0F2744]">
                  上傳歷年考題庫
                </h2>
                <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                  拖入或選取過往三年及本學年已考完試卷（.docx / .pdf），或載入科目題庫檔 (.json)。
                </p>
                {bankCount > 0 && (
                  <div className="mt-4 inline-flex items-center text-xs font-semibold px-3 py-1 rounded-full bg-[#EEF3F9] text-[#0F2744] border border-[#CBD8E8]">
                    已載入 {bankCount} 份歷屆試卷
                  </div>
                )}
              </div>

              <div className="mt-7 space-y-2.5">
                <button
                  type="button"
                  onClick={() => bankFileRef.current?.click()}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#0F2744] hover:bg-[#193B66] text-white text-sm font-semibold transition-colors cursor-pointer shadow-xs"
                >
                  選擇題庫檔案
                </button>
                <button
                  type="button"
                  onClick={() => bankFolderRef.current?.click()}
                  className="w-full py-2 px-4 rounded-xl border border-[#D5DCE6] hover:bg-[#F4F6F9] text-[#1E293B] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <FolderInput className="w-3.5 h-3.5 text-[#0F2744]" />
                  匯入整個舊卷資料夾
                </button>
              </div>

              <input
                ref={bankFileRef}
                type="file"
                accept=".docx,.pdf,.json"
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
              className={`group bg-white rounded-2xl border-t-4 border-t-[#B91C1C] border transition-all duration-200 p-7 flex flex-col justify-between ${
                dragZone === 'draft'
                  ? 'border-[#B91C1C] ring-4 ring-[#B91C1C]/10 -translate-y-0.5 shadow-lg'
                  : 'border-[#DCE2EA] shadow-[0_4px_20px_rgba(15,39,68,0.06)] hover:shadow-[0_10px_28px_rgba(15,39,68,0.10)] hover:-translate-y-0.5'
              }`}
            >
              <div>
                <div className="flex items-center justify-between mb-5">
                  <div className="w-12 h-12 rounded-xl bg-red-50 text-[#B91C1C] flex items-center justify-center border border-red-200/80">
                    <FilePlus2 className="w-6 h-6" />
                  </div>
                  <span className="text-[11px] font-bold tracking-wider uppercase px-2.5 py-1 rounded-full bg-red-50 text-[#B91C1C]">
                    Step 02
                  </span>
                </div>
                <h2 className="font-academic-serif text-xl font-bold text-[#0F2744]">
                  上傳新的草稿
                </h2>
                <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                  拖入或選取本屆待審新卷草稿（支援多份同屆互查），隨即以原版排版顯示查重螢光標記。
                </p>
                {draftCount > 0 && (
                  <div className="mt-4 inline-flex items-center text-xs font-semibold px-3 py-1 rounded-full bg-red-50 text-[#B91C1C] border border-red-200">
                    已載入 {draftCount} 份待審草稿
                  </div>
                )}
              </div>

              <div className="mt-7 space-y-2.5">
                <button
                  type="button"
                  onClick={() => draftFileRef.current?.click()}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] text-white text-sm font-semibold transition-colors cursor-pointer shadow-xs"
                >
                  上傳新卷草稿
                </button>
                {draftCount > 0 && (
                  <button
                    type="button"
                    onClick={onOpenChecker}
                    className="w-full py-2 px-4 rounded-xl border border-red-200 bg-red-50/60 hover:bg-red-50 text-[#991B1B] text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer"
                  >
                    進入查重對照檢視
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <input
                ref={draftFileRef}
                type="file"
                accept=".docx,.pdf"
                multiple
                className="hidden"
                onChange={(e) => {
                  handleFileInput(e.target.files, 'draft', true);
                  e.target.value = '';
                }}
              />
            </div>

            {/* Card 3: 查看不同年份的考卷 */}
            <div className="group bg-white rounded-2xl border-t-4 border-t-[#B8924A] border border-[#DCE2EA] shadow-[0_4px_20px_rgba(15,39,68,0.06)] hover:shadow-[0_10px_28px_rgba(15,39,68,0.10)] hover:-translate-y-0.5 transition-all duration-200 p-7 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-5">
                  <div className="w-12 h-12 rounded-xl bg-[#FBF6EC] text-[#8F6B28] flex items-center justify-center border border-[#E8D7B4]">
                    <CalendarRange className="w-6 h-6" />
                  </div>
                  <span className="text-[11px] font-bold tracking-wider uppercase px-2.5 py-1 rounded-full bg-amber-50 text-[#8F6B28]">
                    Archive
                  </span>
                </div>
                <h2 className="font-academic-serif text-xl font-bold text-[#0F2744]">
                  查看不同年份的考卷
                </h2>
                <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                  按學年與年級瀏覽歷屆試卷內容、一鍵篩除超過三年舊卷，或匯出科目題庫檔。
                </p>
              </div>

              <div className="mt-7">
                <button
                  type="button"
                  onClick={onOpenYearBrowser}
                  className="w-full py-2.5 px-4 rounded-xl border-2 border-[#0F2744] text-[#0F2744] hover:bg-[#0F2744] hover:text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  查看各年份考卷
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
              載入跨年級示範試卷直接預覽查重效果
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};
