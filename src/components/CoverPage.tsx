import React, { useRef } from 'react';
import { Archive, CalendarRange, FilePlus2, FolderInput, Sparkles, ArrowRight } from 'lucide-react';
import type { ExamPaperRecord, PaperRole } from '../types';
import { collectFilesFromDataTransfer, type FileWithRelativePath } from '../engine/fileIngestor';

interface CoverPageProps {
  papers: ExamPaperRecord[];
  isIngesting: boolean;
  ingestStatus: string;
  onIngestFiles: (files: FileWithRelativePath[], role: PaperRole, autoNavigateToChecker?: boolean) => void;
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
    const collected = await collectFilesFromDataTransfer(e.dataTransfer);
    if (collected.length > 0) {
      onIngestFiles(collected, role, autoNavigate);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-4xl space-y-8">
        {/* Clean Minimal Title */}
        <div className="text-center space-y-2">
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            全校跨年級三年試卷查重系統
          </h1>
          <p className="text-sm text-slate-500">
            支援 Word (.docx)、電子版 PDF (.pdf) 及科目題庫 (.json)
          </p>
        </div>

        {isIngesting && (
          <div className="mx-auto max-w-md text-center text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-full px-4 py-2">
            正在讀取試卷：{ingestStatus}
          </div>
        )}

        {/* Three Main Action Buttons on Cover Page */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Button 1: 上傳歷年考題庫 */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => handleDrop(e, 'bank', false)}
            className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs hover:border-teal-500 hover:shadow-md transition-all flex flex-col justify-between"
          >
            <div>
              <div className="w-11 h-11 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center mb-4">
                <Archive className="w-6 h-6" />
              </div>
              <h2 className="text-lg font-bold text-slate-900">1. 上傳歷年考題庫</h2>
              <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                放入過往三年及本學年已考完試卷（.docx / .pdf），或載入科目題庫檔 (.json)。
              </p>
              {bankCount > 0 && (
                <div className="mt-3 inline-block text-xs font-semibold px-2.5 py-1 rounded-full bg-teal-50 text-teal-800">
                  已載入 {bankCount} 份歷屆試卷
                </div>
              )}
            </div>

            <div className="mt-6 space-y-2">
              <button
                type="button"
                onClick={() => bankFileRef.current?.click()}
                className="w-full py-2.5 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                選擇題庫檔案
              </button>
              <button
                type="button"
                onClick={() => bankFolderRef.current?.click()}
                className="w-full py-2 px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <FolderInput className="w-3.5 h-3.5" />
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

          {/* Button 2: 上傳新的草稿 */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => handleDrop(e, 'draft', true)}
            className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs hover:border-red-500 hover:shadow-md transition-all flex flex-col justify-between"
          >
            <div>
              <div className="w-11 h-11 rounded-xl bg-red-50 text-red-600 flex items-center justify-center mb-4">
                <FilePlus2 className="w-6 h-6" />
              </div>
              <h2 className="text-lg font-bold text-slate-900">2. 上傳新的草稿</h2>
              <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                放入本屆待審新卷草稿（支援多份同屆互查），完成後直接顯示全文查重標記。
              </p>
              {draftCount > 0 && (
                <div className="mt-3 inline-block text-xs font-semibold px-2.5 py-1 rounded-full bg-red-50 text-red-700">
                  已載入 {draftCount} 份待審草稿
                </div>
              )}
            </div>

            <div className="mt-6 space-y-2">
              <button
                type="button"
                onClick={() => draftFileRef.current?.click()}
                className="w-full py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                上傳新卷草稿
              </button>
              {draftCount > 0 && (
                <button
                  type="button"
                  onClick={onOpenChecker}
                  className="w-full py-2 px-4 rounded-xl border border-red-200 bg-red-50/50 hover:bg-red-50 text-red-700 text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer"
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

          {/* Button 3: 查看不同年份的考卷 */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs hover:border-slate-400 hover:shadow-md transition-all flex flex-col justify-between">
            <div>
              <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center mb-4">
                <CalendarRange className="w-6 h-6" />
              </div>
              <h2 className="text-lg font-bold text-slate-900">3. 查看不同年份的考卷</h2>
              <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                依學年與年級瀏覽歷屆考卷題目、一鍵篩除超過三年舊卷，或匯出科目題庫檔。
              </p>
            </div>

            <div className="mt-6">
              <button
                type="button"
                onClick={onOpenYearBrowser}
                className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                查看各年份考卷
              </button>
            </div>
          </div>
        </div>

        {/* Subtle Demo Entry */}
        <div className="text-center pt-2">
          <button
            type="button"
            onClick={onLoadSampleDataset}
            className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800 underline underline-offset-4 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            載入跨年級示範試卷直接預覽查重效果
          </button>
        </div>
      </div>
    </div>
  );
};
