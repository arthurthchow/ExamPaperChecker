import React, { useRef, useState } from 'react';
import {
  ASSESSMENT_TYPES,
  GRADE_LABELS,
  type AssessmentType,
  type ExamPaperRecord,
  type GradeLevel,
  type PaperRole,
} from '../types';
import {
  classifyAcademicYearWindow,
  getProtectedThreeYearRangeLabels,
} from '../engine/similarityEngine';
import {
  collectFilesFromDataTransfer,
  type FileWithRelativePath,
} from '../engine/fileIngestor';
import {
  Archive,
  ChevronDown,
  ChevronRight,
  Download,
  FilePlus2,
  FileText,
  FilterX,
  FolderInput,
  Image as ImageIcon,
  Layers,
  Trash2,
  Upload,
} from 'lucide-react';

interface PaperBankPanelProps {
  papers: ExamPaperRecord[];
  baseAcademicYear: string;
  subject: string;
  isIngesting: boolean;
  ingestStatus: string;
  onIngestFiles: (files: FileWithRelativePath[], role: PaperRole) => void;
  onUpdatePaperMeta: (
    paperId: string,
    patch: Partial<Pick<ExamPaperRecord, 'academicYear' | 'grade' | 'assessmentType' | 'paperCode' | 'role' | 'subject'>>
  ) => void;
  onRemovePaper: (paperId: string) => void;
  onPruneOlderThanThreeYears: () => void;
  onExportBankJson: () => void;
}

const GRADES: GradeLevel[] = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', '跨年級'];

export const PaperBankPanel: React.FC<PaperBankPanelProps> = ({
  papers,
  baseAcademicYear,
  isIngesting,
  ingestStatus,
  onIngestFiles,
  onUpdatePaperMeta,
  onRemovePaper,
  onPruneOlderThanThreeYears,
  onExportBankJson,
}) => {
  const [dragTarget, setDragTarget] = useState<PaperRole | null>(null);
  const [expandedPaperId, setExpandedPaperId] = useState<string | null>(null);

  const bankFileInputRef = useRef<HTMLInputElement>(null);
  const bankFolderInputRef = useRef<HTMLInputElement>(null);
  const bankJsonInputRef = useRef<HTMLInputElement>(null);
  const draftFileInputRef = useRef<HTMLInputElement>(null);
  const draftFolderInputRef = useRef<HTMLInputElement>(null);

  const bankPapers = papers.filter((p) => p.role === 'bank');
  const draftPapers = papers.filter((p) => p.role === 'draft');

  const olderThan3YrPapers = bankPapers.filter(
    (p) => classifyAcademicYearWindow(p.academicYear, baseAcademicYear) === 'older_than_3_years'
  );

  const protectedRanges = getProtectedThreeYearRangeLabels(baseAcademicYear);

  async function handleDrop(e: React.DragEvent, role: PaperRole) {
    e.preventDefault();
    e.stopPropagation();
    setDragTarget(null);
    const collected = await collectFilesFromDataTransfer(e.dataTransfer);
    if (collected.length > 0) {
      onIngestFiles(collected, role);
    }
  }

  function handleInputFiles(fileList: FileList | null, role: PaperRole) {
    if (!fileList || fileList.length === 0) return;
    const mapped: FileWithRelativePath[] = Array.from(fileList).map((f) => ({
      file: f,
      relativePath: (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name,
    }));
    onIngestFiles(mapped, role);
  }

  function renderPaperRow(paper: ExamPaperRecord) {
    const win = classifyAcademicYearWindow(paper.academicYear, baseAcademicYear);
    const isExpanded = expandedPaperId === paper.id;
    const mcCount = paper.questions.filter((q) => q.questionType === 'mc').length;

    return (
      <div
        key={paper.id}
        className={`rounded-lg border transition-colors ${
          win === 'older_than_3_years' && paper.role === 'bank'
            ? 'border-amber-300 bg-amber-50/50'
            : 'border-slate-200 bg-white hover:border-slate-300'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setExpandedPaperId(isExpanded ? null : paper.id)}
              className="p-1 rounded hover:bg-slate-100 text-slate-500 shrink-0"
              title="預覽拆題結果"
            >
              {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
            <FileText className="w-4 h-4 text-teal-700 shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-medium text-sm text-slate-800 truncate max-w-[260px] sm:max-w-[360px]" title={paper.fileName}>
                  {paper.fileName}
                </span>
                {paper.role === 'bank' && win === 'current_year' && (
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-teal-100 text-teal-800 font-medium">
                    本學年已考
                  </span>
                )}
                {paper.role === 'bank' && win === 'older_than_3_years' && (
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-200 text-amber-900 font-medium">
                    已超逾三年（預設不納入比對）
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-500 flex items-center gap-2 mt-0.5 flex-wrap">
                <span>拆解 {paper.questions.length} 題</span>
                {mcCount > 0 && <span>・MC {mcCount} 題</span>}
                {paper.sourceBlocks.length > 0 && <span>・篇章／資料 {paper.sourceBlocks.length} 則</span>}
                {paper.totalImagesCount > 0 && (
                  <span className="inline-flex items-center gap-0.5 text-sky-700">
                    ・<ImageIcon className="w-3 h-3" /> 圖表 {paper.totalImagesCount} 幅
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Inline Metadata Controls */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <input
              type="text"
              value={paper.academicYear}
              onChange={(e) => onUpdatePaperMeta(paper.id, { academicYear: e.target.value })}
              className="w-24 text-xs px-2 py-1 rounded border border-slate-200 bg-slate-50 text-slate-800 focus:outline-none focus:border-teal-600"
              title="學年 (YYYY-YYYY)"
              aria-label="學年"
            />
            <select
              value={paper.grade}
              onChange={(e) => onUpdatePaperMeta(paper.id, { grade: e.target.value as GradeLevel })}
              className="text-xs px-1.5 py-1 rounded border border-slate-200 bg-slate-50 text-slate-800 focus:outline-none focus:border-teal-600"
              title="年級"
            >
              {GRADES.map((g) => (
                <option key={g} value={g}>
                  {GRADE_LABELS[g]}
                </option>
              ))}
            </select>
            <select
              value={paper.assessmentType}
              onChange={(e) =>
                onUpdatePaperMeta(paper.id, { assessmentType: e.target.value as AssessmentType })
              }
              className="text-xs px-1.5 py-1 rounded border border-slate-200 bg-slate-50 text-slate-800 focus:outline-none focus:border-teal-600"
              title="評估類別"
            >
              {ASSESSMENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={paper.paperCode}
              onChange={(e) => onUpdatePaperMeta(paper.id, { paperCode: e.target.value })}
              className="w-14 text-xs px-1.5 py-1 rounded border border-slate-200 bg-slate-50 text-slate-800 focus:outline-none focus:border-teal-600"
              title="卷別（如：卷一、卷二）"
              placeholder="卷別"
            />
            <button
              type="button"
              onClick={() =>
                onUpdatePaperMeta(paper.id, { role: paper.role === 'bank' ? 'draft' : 'bank' })
              }
              className="text-xs px-2 py-1 rounded border border-slate-200 hover:bg-slate-100 text-slate-600"
              title={paper.role === 'bank' ? '移至待審新卷草稿區' : '移至歷屆／已考題庫區'}
            >
              {paper.role === 'bank' ? '轉為新卷' : '轉入題庫'}
            </button>
            <button
              type="button"
              onClick={() => onRemovePaper(paper.id)}
              className="p-1.5 rounded hover:bg-red-50 text-slate-400 hover:text-red-600"
              title="移除此試卷"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {paper.parseWarnings && paper.parseWarnings.length > 0 && (
          <div className="mx-3 mb-2 px-2.5 py-1.5 rounded bg-amber-50 border border-amber-200 text-xs text-amber-800">
            {paper.parseWarnings.join(' ')}
          </div>
        )}

        {/* Collapsible Parsed Questions Preview */}
        {isExpanded && (
          <div className="border-t border-slate-100 bg-slate-50/70 px-3.5 py-2.5 space-y-2 max-h-64 overflow-y-auto">
            <div className="text-xs font-semibold text-slate-600">
              自動拆題預覽（共 {paper.questions.length} 題，供核對拆題準確度）：
            </div>
            {paper.questions.map((q) => (
              <div key={q.id} className="text-xs bg-white border border-slate-200 rounded p-2">
                <div className="flex items-center gap-2 font-medium text-slate-700 mb-0.5 flex-wrap">
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800">
                    題 {q.questionNumber}
                  </span>
                  {q.sectionLabel && <span className="text-slate-500">{q.sectionLabel}</span>}
                  {q.languageMode === 'bilingual' && (
                    <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700">中英雙語</span>
                  )}
                  {q.questionType === 'mc' && (
                    <span className="px-1.5 py-0.5 rounded bg-teal-50 text-teal-700">
                      MC（{q.mcOptions.length} 選項）
                    </span>
                  )}
                  {q.sourceLabel && (
                    <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700">
                      附篇章：{q.sourceLabel}
                    </span>
                  )}
                  {q.images.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700">
                      配圖 ×{q.images.length}
                    </span>
                  )}
                  {q.marks && <span className="text-slate-400 ml-auto">[{q.marks}]</span>}
                </div>
                <p className="text-slate-600 whitespace-pre-line line-clamp-3">{q.stemText}</p>
                {q.mcOptions.length > 0 && (
                  <div className="mt-1 grid grid-cols-1 sm:grid-cols-2 gap-1 text-slate-500">
                    {q.mcOptions.map((o) => (
                      <span key={o.label} className="truncate">
                        {o.label}. {o.text}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <section className="space-y-4">
      {/* Protection Window Banner */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-2.5 text-sm">
          <Layers className="w-4 h-4 text-teal-700 shrink-0" />
          <span className="font-semibold text-slate-800">三年防撞題涵蓋學年：</span>
          <div className="flex items-center gap-1.5 flex-wrap">
            {protectedRanges.map((label) => (
              <span
                key={label}
                className="text-xs px-2.5 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200 font-medium"
              >
                {label}
              </span>
            ))}
          </div>
        </div>

        {isIngesting && (
          <div className="text-xs font-medium text-teal-700 bg-teal-50 px-3 py-1 rounded-full animate-pulse">
            正在於本機記憶體解析試卷：{ingestStatus}
          </div>
        )}
      </div>

      {/* Dual Dropzone Columns */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* LEFT: 3-Year Past & Completed Exam Question Bank */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragTarget('bank');
          }}
          onDragLeave={() => setDragTarget(null)}
          onDrop={(e) => handleDrop(e, 'bank')}
          className={`bg-white rounded-xl border-2 transition-all p-4 flex flex-col ${
            dragTarget === 'bank'
              ? 'border-teal-600 bg-teal-50/40 ring-4 ring-teal-500/10'
              : 'border-slate-200'
          }`}
        >
          <div className="flex items-start justify-between gap-2 mb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Archive className="w-4 h-4 text-teal-700" />
                一、歷屆三年＋本學年已考題庫
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                支援 1 秒載入科目題庫檔 (.json)，或直接拖入整個舊卷資料夾（含中四至中六統測／期考／模擬試）
              </p>
            </div>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 shrink-0">
              {bankPapers.length} 份試卷（{bankPapers.reduce((s, p) => s + p.questions.length, 0)} 題）
            </span>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap gap-2 mb-3">
            <button
              type="button"
              onClick={() => bankJsonInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-teal-700 text-white hover:bg-teal-800 shadow-xs cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              載入科目三年題庫檔 (.json)
            </button>
            <button
              type="button"
              onClick={() => bankFolderInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-slate-100 text-slate-800 hover:bg-slate-200 cursor-pointer"
            >
              <FolderInput className="w-3.5 h-3.5 text-teal-700" />
              匯入整個舊卷資料夾
            </button>
            <button
              type="button"
              onClick={() => bankFileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-slate-100 text-slate-800 hover:bg-slate-200 cursor-pointer"
            >
              <FilePlus2 className="w-3.5 h-3.5 text-slate-600" />
              加入舊卷 (.docx / .pdf)
            </button>
            {bankPapers.length > 0 && (
              <button
                type="button"
                onClick={onExportBankJson}
                className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border border-teal-300 bg-teal-50 text-teal-800 hover:bg-teal-100 ml-auto cursor-pointer"
                title="儲存至學校共用資料夾，下次各級老師可 1 秒載入比對"
              >
                <Download className="w-3.5 h-3.5" />
                匯出三年題庫檔 (.json)
              </button>
            )}
          </div>

          {/* Hidden Inputs */}
          <input
            ref={bankJsonInputRef}
            type="file"
            accept=".json"
            multiple
            className="hidden"
            onChange={(e) => {
              handleInputFiles(e.target.files, 'bank');
              e.target.value = '';
            }}
          />
          <input
            ref={bankFileInputRef}
            type="file"
            accept=".docx,.pdf,.json"
            multiple
            className="hidden"
            onChange={(e) => {
              handleInputFiles(e.target.files, 'bank');
              e.target.value = '';
            }}
          />
          <input
            ref={bankFolderInputRef}
            type="file"
            webkitdirectory=""
            multiple
            className="hidden"
            onChange={(e) => {
              handleInputFiles(e.target.files, 'bank');
              e.target.value = '';
            }}
          />

          {/* Over-3-Years Pruning Alert */}
          {olderThan3YrPapers.length > 0 && (
            <div className="mb-3 px-3 py-2 rounded-lg bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-amber-900 font-medium">
                題庫內有 {olderThan3YrPapers.length} 份試卷已超過三年防撞題範圍（早於{' '}
                {protectedRanges[0]} 學年）。
              </span>
              <button
                type="button"
                onClick={onPruneOlderThanThreeYears}
                className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded bg-amber-700 text-white hover:bg-amber-800 cursor-pointer"
              >
                <FilterX className="w-3.5 h-3.5" />
                一鍵篩除超過三年舊卷
              </button>
            </div>
          )}

          {/* Drop Hint or Paper List */}
          {bankPapers.length === 0 ? (
            <div className="flex-1 min-h-[150px] border border-dashed border-slate-300 rounded-lg bg-slate-50/70 flex flex-col items-center justify-center p-5 text-center">
              <FolderInput className="w-8 h-8 text-slate-400 mb-2" />
              <p className="text-sm font-medium text-slate-700">
                將「科目三年題庫檔 (.json)」或「整個舊卷資料夾」拖放至此
              </p>
              <p className="text-xs text-slate-500 mt-1">
                自動識別子資料夾與檔名中的學年、中一至中六級別及統測／期考／模擬試卷別
              </p>
            </div>
          ) : (
            <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
              {bankPapers.map(renderPaperRow)}
            </div>
          )}
        </div>

        {/* RIGHT: Current Term New Exam Drafts (Cross-Grade Multi-Paper Check) */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragTarget('draft');
          }}
          onDragLeave={() => setDragTarget(null)}
          onDrop={(e) => handleDrop(e, 'draft')}
          className={`bg-white rounded-xl border-2 transition-all p-4 flex flex-col ${
            dragTarget === 'draft'
              ? 'border-indigo-600 bg-indigo-50/40 ring-4 ring-indigo-500/10'
              : 'border-slate-200'
          }`}
        >
          <div className="flex items-start justify-between gap-2 mb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <FilePlus2 className="w-4 h-4 text-indigo-700" />
                二、本屆待審新卷草稿（支援多份同屆互查）
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                可一次放入中一至中六多份新卷草稿（.docx / .pdf），同時與三年題庫及同屆各卷互相查重
              </p>
            </div>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-800 shrink-0">
              {draftPapers.length} 份新卷（{draftPapers.reduce((s, p) => s + p.questions.length, 0)} 題）
            </span>
          </div>

          <div className="flex flex-wrap gap-2 mb-3">
            <button
              type="button"
              onClick={() => draftFileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-indigo-700 text-white hover:bg-indigo-800 shadow-xs cursor-pointer"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              放入待審新卷草稿 (.docx / .pdf)
            </button>
            <button
              type="button"
              onClick={() => draftFolderInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-slate-100 text-slate-800 hover:bg-slate-200 cursor-pointer"
            >
              <FolderInput className="w-3.5 h-3.5 text-indigo-700" />
              放入整個本屆新卷資料夾
            </button>
          </div>

          <input
            ref={draftFileInputRef}
            type="file"
            accept=".docx,.pdf"
            multiple
            className="hidden"
            onChange={(e) => {
              handleInputFiles(e.target.files, 'draft');
              e.target.value = '';
            }}
          />
          <input
            ref={draftFolderInputRef}
            type="file"
            webkitdirectory=""
            multiple
            className="hidden"
            onChange={(e) => {
              handleInputFiles(e.target.files, 'draft');
              e.target.value = '';
            }}
          />

          {draftPapers.length === 0 ? (
            <div className="flex-1 min-h-[150px] border border-dashed border-slate-300 rounded-lg bg-slate-50/70 flex flex-col items-center justify-center p-5 text-center">
              <FilePlus2 className="w-8 h-8 text-slate-400 mb-2" />
              <p className="text-sm font-medium text-slate-700">
                將本屆擬題新卷草稿（可多份同時拖放，如中一至中六新卷）拖放至此
              </p>
              <p className="text-xs text-slate-500 mt-1">
                支援純中文、純英文及中英雙語對照卷，自動拆解文字、表格、數學公式、MC 選項與配圖
              </p>
            </div>
          ) : (
            <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
              {draftPapers.map(renderPaperRow)}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
