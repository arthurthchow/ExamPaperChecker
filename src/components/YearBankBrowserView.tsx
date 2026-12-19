import React, { useMemo, useState } from 'react';
import {
  ASSESSMENT_TYPES,
  GRADE_LABELS,
  type AssessmentType,
  type ExamPaperRecord,
  type GradeLevel,
} from '../types';
import { classifyAcademicYearWindow } from '../engine/similarityEngine';
import {
  formatAssessmentType,
  formatGrade,
  UI_TEXT,
  type UiLang,
} from '../i18n';
import { ArrowLeft, Download, FileText, FilterX, Trash2 } from 'lucide-react';

interface YearBankBrowserViewProps {
  lang: UiLang;
  onChangeLang: (lang: UiLang) => void;
  papers: ExamPaperRecord[];
  baseAcademicYear: string;
  onBackHome: () => void;
  onUpdatePaperMeta: (
    paperId: string,
    patch: Partial<Pick<ExamPaperRecord, 'academicYear' | 'grade' | 'assessmentType' | 'paperCode' | 'role'>>
  ) => void;
  onRemovePaper: (paperId: string) => void;
  onPruneOlderThanThreeYears: () => void;
  onExportBankJson: () => void;
}

const GRADES: GradeLevel[] = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', '跨年級'];

export const YearBankBrowserView: React.FC<YearBankBrowserViewProps> = ({
  lang,
  onChangeLang,
  papers,
  baseAcademicYear,
  onBackHome,
  onUpdatePaperMeta,
  onRemovePaper,
  onPruneOlderThanThreeYears,
  onExportBankJson,
}) => {
  const t = UI_TEXT[lang];
  const [selectedYear, setSelectedYear] = useState<string>('all');
  const [selectedPaperId, setSelectedPaperId] = useState<string | null>(null);

  const bankPapers = useMemo(() => papers.filter((p) => p.role === 'bank'), [papers]);

  const availableYears = useMemo(() => {
    const yrs = Array.from(new Set(bankPapers.map((p) => p.academicYear)));
    yrs.sort((a, b) => b.localeCompare(a));
    return yrs;
  }, [bankPapers]);

  const olderCount = useMemo(
    () =>
      bankPapers.filter(
        (p) => classifyAcademicYearWindow(p.academicYear, baseAcademicYear) === 'older_than_3_years'
      ).length,
    [bankPapers, baseAcademicYear]
  );

  const visiblePapers = useMemo(() => {
    if (selectedYear === 'all') return bankPapers;
    return bankPapers.filter((p) => p.academicYear === selectedYear);
  }, [bankPapers, selectedYear]);

  const activePaper =
    visiblePapers.find((p) => p.id === selectedPaperId) ?? visiblePapers[0] ?? null;

  return (
    <div className="min-h-screen bg-[#FAF9F5] flex flex-col">
      {/* Classic Academic Deep Navy Top Bar */}
      <header className="bg-[#0F2744] text-white border-b-2 border-[#B8924A] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 hover:bg-white/20 text-white cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {t.backHomeBtn}
          </button>
          <h1 className="font-academic-serif text-lg font-bold tracking-wide text-white">
            {t.yearBrowserTitle(bankPapers.length)}
          </h1>
        </div>

        <div className="flex items-center gap-2">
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
          {olderCount > 0 && (
            <button
              type="button"
              onClick={onPruneOlderThanThreeYears}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white cursor-pointer"
            >
              <FilterX className="w-3.5 h-3.5" />
              {t.pruneOlderBtn(olderCount)}
            </button>
          )}
          {bankPapers.length > 0 && (
            <button
              type="button"
              onClick={onExportBankJson}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-1.5 rounded-lg bg-[#B8924A] hover:bg-[#A6803B] text-white cursor-pointer shadow-xs transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              {t.exportBankBtn}
            </button>
          )}
        </div>
      </header>

      {/* Main Split View */}
      <div className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Year Filter & Paper List */}
        <aside className="lg:col-span-4 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedYear('all')}
              className={`text-xs px-3 py-1.5 rounded-full font-semibold cursor-pointer transition-colors ${
                selectedYear === 'all'
                  ? 'bg-[#0F2744] text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {t.allYearsPill(bankPapers.length)}
            </button>
            {availableYears.map((yr) => {
              const cnt = bankPapers.filter((p) => p.academicYear === yr).length;
              const win = classifyAcademicYearWindow(yr, baseAcademicYear);
              return (
                <button
                  key={yr}
                  type="button"
                  onClick={() => setSelectedYear(yr)}
                  className={`text-xs px-3 py-1.5 rounded-full font-semibold cursor-pointer transition-colors ${
                    selectedYear === yr
                      ? 'bg-[#163A63] text-white'
                      : win === 'older_than_3_years'
                        ? 'bg-amber-50 border border-amber-300 text-amber-900'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {yr} ({cnt})
                </button>
              );
            })}
          </div>

          <div className="space-y-2">
            {visiblePapers.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-xs text-slate-500">
                {t.emptyBankMsg}
              </div>
            ) : (
              visiblePapers.map((p) => {
                const isSelected = activePaper?.id === p.id;
                const win = classifyAcademicYearWindow(p.academicYear, baseAcademicYear);
                return (
                  <div
                    key={p.id}
                    onClick={() => setSelectedPaperId(p.id)}
                    className={`rounded-xl border p-3.5 cursor-pointer transition-all ${
                      isSelected
                        ? 'bg-white border-[#0F2744] ring-2 ring-[#0F2744]/15 shadow-xs'
                        : 'bg-white border-[#DCE2EA] hover:border-[#94A3B8]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="w-4 h-4 text-teal-700 shrink-0" />
                        <span className="text-sm font-semibold text-slate-900 truncate">
                          {p.fileName}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemovePaper(p.id);
                        }}
                        className="p-1 text-slate-400 hover:text-red-600 rounded"
                        title="Remove"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2 flex-wrap text-xs text-slate-500">
                      <span className="font-medium text-slate-700">{p.academicYear}</span>
                      <span>· {formatGrade(p.grade, lang)}</span>
                      <span>· {formatAssessmentType(p.assessmentType, lang)}</span>
                      <span>· {t.questionCountTag(p.questions.length)}</span>
                      {win === 'older_than_3_years' && (
                        <span className="text-[11px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                          {t.over3YrTag}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Right: Paper Content Viewer */}
        <section className="lg:col-span-8">
          {!activePaper ? (
            <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500">
              {t.selectPaperMsg}
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
              {/* Editable Metadata Bar */}
              <div className="bg-slate-50 border-b border-slate-200 px-5 py-3 flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold text-slate-800 mr-2">{activePaper.fileName}</span>
                <input
                  type="text"
                  value={activePaper.academicYear}
                  onChange={(e) =>
                    onUpdatePaperMeta(activePaper.id, { academicYear: e.target.value })
                  }
                  className="w-24 px-2 py-1 rounded border border-slate-200 bg-white"
                  title="學年"
                />
                <select
                  value={activePaper.grade}
                  onChange={(e) =>
                    onUpdatePaperMeta(activePaper.id, { grade: e.target.value as GradeLevel })
                  }
                  className="px-2 py-1 rounded border border-slate-200 bg-white"
                >
                  {GRADES.map((g) => (
                    <option key={g} value={g}>
                      {formatGrade(g, lang)}
                    </option>
                  ))}
                </select>
                <select
                  value={activePaper.assessmentType}
                  onChange={(e) =>
                    onUpdatePaperMeta(activePaper.id, {
                      assessmentType: e.target.value as AssessmentType,
                    })
                  }
                  className="px-2 py-1 rounded border border-slate-200 bg-white"
                >
                  {ASSESSMENT_TYPES.map((typeOpt) => (
                    <option key={typeOpt} value={typeOpt}>
                      {formatAssessmentType(typeOpt, lang)}
                    </option>
                  ))}
                </select>
              </div>

              {/* Paper Questions Body */}
              <div className="p-6 sm:p-8 space-y-5 max-h-[75vh] overflow-y-auto">
                {activePaper.sourceBlocks.map((sb) => (
                  <div
                    key={sb.id}
                    className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-800 whitespace-pre-line leading-relaxed"
                  >
                    <div className="text-xs font-bold text-slate-600 mb-1">{sb.label}</div>
                    {sb.text}
                  </div>
                ))}

                {activePaper.questions.map((q) => (
                  <div key={q.id} className="border-b border-slate-100 pb-4 last:border-b-0">
                    <div className="text-sm text-slate-900 leading-relaxed whitespace-pre-line">
                      <span className="font-bold mr-2">{q.questionNumber}.</span>
                      {q.stemText}
                    </div>
                    {q.tables.length > 0 && (
                      <div className="mt-2.5 pl-5 space-y-2 overflow-x-auto">
                        {q.tables.map((tbl, tIdx) => (
                          <table
                            key={tIdx}
                            className="w-full text-xs border-collapse border border-slate-300"
                          >
                            <tbody>
                              {tbl.map((row, rIdx) => (
                                <tr key={rIdx}>
                                  {row.map((cell, cIdx) => (
                                    <td
                                      key={cIdx}
                                      className="border border-slate-300 px-2.5 py-1.5 bg-slate-50/50 align-top"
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
                    {q.mcOptions.length > 0 && (
                      <div className="mt-2 pl-5 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-700">
                        {q.mcOptions.map((o) => (
                          <div key={o.label}>
                            <strong>{o.label}.</strong> {o.text}
                          </div>
                        ))}
                      </div>
                    )}
                    {q.images.length > 0 && (
                      <div className="mt-2 pl-5 flex flex-wrap gap-3">
                        {q.images
                          .filter((i) => !i.isDecorative && i.thumbnailDataUrl)
                          .map((img) => (
                            <img
                              key={img.id}
                              src={img.thumbnailDataUrl}
                              alt={img.name}
                              className="max-h-32 border border-slate-200 rounded bg-white p-1"
                            />
                          ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
