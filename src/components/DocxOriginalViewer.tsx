import React, { useEffect, useRef } from 'react';
import { renderAsync } from 'docx-preview';
import type { ParsedQuestion, SimilarityLevel, SimilarityMatch } from '../types';
import { getRawDocxBuffer } from '../engine/docxMemoryStore';
import { normalizeForComparison } from '../engine/textNormalizer';

interface DocxOriginalViewerProps {
  paperId: string;
  questions: ParsedQuestion[];
  matchesByQuestion: Map<string, SimilarityMatch[]>;
  matchIndexMap: Map<string, number>;
  selectedQuestionId: string | null;
  selectedMatchId: string | null;
  onSelectQuestion: (qId: string) => void;
  onSelectMatch: (matchId: string, qId: string) => void;
  registerQuestionRef: (qId: string, el: HTMLElement | null) => void;
}

const HIGHLIGHT_COLORS: Record<
  SimilarityLevel,
  { bg: string; border: string; badgeBg: string }
> = {
  red: {
    bg: 'rgba(254, 202, 202, 0.52)',
    border: '#dc2626',
    badgeBg: '#dc2626',
  },
  yellow: {
    bg: 'rgba(253, 230, 138, 0.62)',
    border: '#d97706',
    badgeBg: '#d97706',
  },
  blue: {
    bg: 'rgba(191, 219, 254, 0.58)',
    border: '#2563eb',
    badgeBg: '#2563eb',
  },
};

export const DocxOriginalViewer: React.FC<DocxOriginalViewerProps> = ({
  paperId,
  questions,
  matchesByQuestion,
  matchIndexMap,
  selectedQuestionId,
  selectedMatchId,
  onSelectQuestion,
  onSelectMatch,
  registerQuestionRef,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const renderedPaperIdRef = useRef<string | null>(null);

  // 1. Render exact original Word document once per paperId using docx-preview
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const buffer = getRawDocxBuffer(paperId);
    if (!buffer) return;

    let cancelled = false;
    el.innerHTML = '';
    renderedPaperIdRef.current = null;

    renderAsync(buffer, el, undefined, {
      className: 'docx-original',
      inWrapper: true,
      ignoreWidth: false,
      ignoreHeight: false,
      ignoreFonts: false,
      breakPages: true,
      experimental: true,
      useBase64URL: true,
    })
      .then(() => {
        if (!cancelled) {
          renderedPaperIdRef.current = paperId;
          applyTurnitinHighlights();
        }
      })
      .catch(() => {
        // Fallback handled by parent if needed
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paperId]);

  // 2. Apply & update Turnitin color highlights + clickable badges onto every paragraph/option of each matched question
  function applyTurnitinHighlights() {
    const el = containerRef.current;
    if (!el || renderedPaperIdRef.current !== paperId) return;

    // Clear previous badges and inline highlight styles
    el.querySelectorAll('.turnitin-docx-badge').forEach((b) => b.remove());
    el.querySelectorAll<HTMLElement>('[data-turnitin-qid]').forEach((node) => {
      node.style.backgroundColor = '';
      node.style.boxShadow = '';
      node.style.outline = '';
      node.style.borderRadius = '';
      node.style.cursor = '';
      delete node.dataset.turnitinQid;
      node.onclick = null;
    });

    const sections = Array.from(el.querySelectorAll<HTMLElement>('section.docx-original'));
    const candidateNodes: { node: HTMLElement; norm: string }[] = [];
    const candidateTables: { node: HTMLTableElement; norm: string }[] = [];

    sections.forEach((sec, sIdx) => {
      const secText = (sec.textContent ?? '').trim();
      const isCoverSec =
        sIdx === 0 &&
        sections.length > 1 &&
        /(?:考生須知|Instructions?\s+to\s+Candidates?|Time\s+allowed|Total\s+Marks?|姓名|班別)/i.test(
          secText
        ) &&
        !/^\s*A\.\s+/m.test(secText);
      if (isCoverSec) return;

      // Include all <p> elements (including inside table cells!) so multi-line stems and MC options are all captured
      sec.querySelectorAll<HTMLElement>('p').forEach((p) => {
        const norm = normalizeForComparison(p.textContent ?? '');
        if (norm.length >= 2) {
          candidateNodes.push({ node: p, norm });
        }
      });

      sec.querySelectorAll<HTMLTableElement>('table').forEach((tbl) => {
        const norm = normalizeForComparison(tbl.textContent ?? '');
        if (norm.length >= 4) {
          candidateTables.push({ node: tbl, norm });
        }
      });
    });

    let searchCursor = 0;

    function findParagraphForLine(lineNorm: string, startFrom: number): number {
      if (lineNorm.length < 3) return -1;
      const anchor = lineNorm.slice(0, Math.min(16, lineNorm.length));

      // Forward search from current cursor first to preserve document order
      for (let i = startFrom; i < candidateNodes.length; i++) {
        if (
          candidateNodes[i].norm.includes(anchor) ||
          (candidateNodes[i].norm.length >= 5 && lineNorm.includes(candidateNodes[i].norm))
        ) {
          return i;
        }
      }
      // Fallback wrap-around search if question order shifted
      for (let i = 0; i < Math.min(startFrom, candidateNodes.length); i++) {
        if (
          candidateNodes[i].norm.includes(anchor) ||
          (candidateNodes[i].norm.length >= 5 && lineNorm.includes(candidateNodes[i].norm))
        ) {
          return i;
        }
      }
      return -1;
    }

    for (const q of questions) {
      const qMs = matchesByQuestion.get(q.id);
      if (!qMs || qMs.length === 0) continue;
      const topMatch = qMs[0];
      const colors = HIGHLIGHT_COLORS[topMatch.level];

      // Build ordered list of text lines belonging to this question (stem lines + MC options)
      const lineNorms: string[] = [];
      for (const rawLine of q.ownText.split(/\r?\n/)) {
        const n = normalizeForComparison(rawLine);
        if (n.length >= 3) lineNorms.push(n);
      }
      for (const opt of q.mcOptions) {
        const n = opt.normalizedText || normalizeForComparison(opt.text);
        if (n.length >= 2) lineNorms.push(n);
      }

      if (lineNorms.length === 0) {
        const fallback = normalizeForComparison(q.stemText);
        if (fallback.length >= 4) lineNorms.push(fallback);
      }

      const matchedIndices = new Set<number>();
      let localCursor = searchCursor;

      for (const ln of lineNorms) {
        const foundIdx = findParagraphForLine(ln, localCursor);
        if (foundIdx >= 0) {
          matchedIndices.add(foundIdx);
          localCursor = foundIdx + 1;
        }
      }

      if (matchedIndices.size === 0) continue;

      const sortedIdx = Array.from(matchedIndices).sort((a, b) => a - b);
      searchCursor = sortedIdx[sortedIdx.length - 1] + 1;

      const isSelected = selectedQuestionId === q.id || selectedMatchId === topMatch.id;

      // Highlight every matched paragraph & MC option of this question
      sortedIdx.forEach((nIdx, pos) => {
        const targetNode = candidateNodes[nIdx].node;
        // Do not overwrite a higher-priority highlight already applied to the same paragraph
        if (targetNode.dataset.turnitinQid && targetNode.dataset.turnitinQid !== q.id) {
          return;
        }

        targetNode.dataset.turnitinQid = q.id;
        targetNode.style.backgroundColor = colors.bg;
        targetNode.style.boxShadow = isSelected
          ? `inset 4px 0 0 ${colors.border}, 0 0 0 2px ${colors.border}`
          : `inset 4px 0 0 ${colors.border}`;
        targetNode.style.borderRadius = '2px';
        targetNode.style.cursor = 'pointer';

        targetNode.onclick = (e) => {
          e.stopPropagation();
          onSelectQuestion(q.id);
        };

        // Also highlight any inner <span> elements that have an explicit Word highlight (e.g. cb answer green highlight)
        // by slightly tinting them so the Turnitin red/yellow/blue status remains unmistakable
        if (pos === 0) {
          registerQuestionRef(q.id, targetNode);

          const badgeWrap = document.createElement('span');
          badgeWrap.className = 'turnitin-docx-badge';
          badgeWrap.style.display = 'inline-flex';
          badgeWrap.style.alignItems = 'center';
          badgeWrap.style.gap = '3px';
          badgeWrap.style.marginRight = '6px';
          badgeWrap.style.verticalAlign = 'middle';

          qMs.slice(0, 3).forEach((m) => {
            const b = document.createElement('span');
            const mColors = HIGHLIGHT_COLORS[m.level];
            b.textContent = String(matchIndexMap.get(m.id) ?? '');
            b.style.display = 'inline-flex';
            b.style.alignItems = 'center';
            b.style.justifyContent = 'center';
            b.style.minWidth = '18px';
            b.style.height = '18px';
            b.style.padding = '0 4px';
            b.style.borderRadius = '9999px';
            b.style.backgroundColor = mColors.badgeBg;
            b.style.color = '#ffffff';
            b.style.fontSize = '11px';
            b.style.fontWeight = '700';
            b.style.fontFamily = 'sans-serif';
            b.style.lineHeight = '1';
            b.style.cursor = 'pointer';
            b.onclick = (ev) => {
              ev.stopPropagation();
              onSelectMatch(m.id, q.id);
            };
            badgeWrap.appendChild(b);
          });

          targetNode.prepend(badgeWrap);
        }
      });

      // Highlight any data tables belonging to this matched question!
      if (q.tables.length > 0) {
        for (const tblData of q.tables) {
          const tblNorm = normalizeForComparison(tblData.map((r) => r.join(' ')).join(' '));
          const tblAnchor = tblNorm.slice(0, Math.min(18, tblNorm.length));
          if (tblAnchor.length < 4) continue;
          const foundTbl = candidateTables.find(
            (ct) => !ct.node.dataset.turnitinQid && ct.norm.includes(tblAnchor)
          );
          if (foundTbl) {
            foundTbl.node.dataset.turnitinQid = q.id;
            foundTbl.node.style.backgroundColor = colors.bg;
            foundTbl.node.style.boxShadow = isSelected
              ? `inset 4px 0 0 ${colors.border}, 0 0 0 2px ${colors.border}`
              : `inset 4px 0 0 ${colors.border}`;
            foundTbl.node.style.cursor = 'pointer';
            foundTbl.node.onclick = (e) => {
              e.stopPropagation();
              onSelectQuestion(q.id);
            };
          }
        }
      }
    }
  }

  useEffect(() => {
    applyTurnitinHighlights();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [questions, matchesByQuestion, selectedQuestionId, selectedMatchId]);

  return (
    <div
      ref={containerRef}
      className="docx-original-host w-full overflow-x-auto [&_.docx-original-wrapper]:bg-transparent [&_.docx-original-wrapper]:p-0 [&_.docx-original]:mx-auto [&_.docx-original]:shadow-md [&_.docx-original]:mb-6"
    />
  );
};
