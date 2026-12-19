import type {
  CheckerThresholds,
  EmbeddedImageAsset,
  EntityMutationPair,
  ExamPaperRecord,
  MatchScope,
  MCOptionMapping,
  ParsedQuestion,
  SimilarityMatch,
  SourcePassageBlock,
  SubjectQuestionBankJson,
} from '../types';
import { compareImageAssets } from './imageFingerprint';
import {
  buildStructuralSkeleton,
  extractChineseStream,
  extractEnglishStream,
  normalizeForComparison,
} from './textNormalizer';

export const DEFAULT_THRESHOLDS: CheckerThresholds = {
  redSimilarity: 0.76,
  yellowSkeletonSimilarity: 0.78,
  bluePassageSimilarity: 0.64,
  blueImageSimilarity: 0.88,
  includeOlderThan3Years: false,
};

export function getCurrentAcademicYear(now = new Date()): string {
  const year = now.getFullYear();
  const month = now.getMonth() + 1; // Sept (9) starts new HK school academic year
  return month >= 8 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
}

export function getStartYearOfAcademicYear(academicYear: string): number {
  const m = academicYear.match(/(20\d{2})/);
  return m ? parseInt(m[1], 10) : 2026;
}

export function classifyAcademicYearWindow(
  paperAcademicYear: string,
  baseAcademicYear: string
): 'current_year' | 'past_3_years' | 'older_than_3_years' {
  const baseStart = getStartYearOfAcademicYear(baseAcademicYear);
  const paperStart = getStartYearOfAcademicYear(paperAcademicYear);
  const diff = baseStart - paperStart;
  if (diff <= 0) return 'current_year';
  if (diff >= 1 && diff <= 3) return 'past_3_years';
  return 'older_than_3_years';
}

export function getProtectedThreeYearRangeLabels(baseAcademicYear: string): string[] {
  const baseStart = getStartYearOfAcademicYear(baseAcademicYear);
  return [
    `${baseStart - 3}-${baseStart - 2}`,
    `${baseStart - 2}-${baseStart - 1}`,
    `${baseStart - 1}-${baseStart}`,
    `${baseStart}-${baseStart + 1}（本學年已考）`,
  ];
}

// Character n-gram Dice similarity (fast and order-sensitive)
function charNgramDice(a: string, b: string, n: number): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < n || b.length < n) {
    return a === b ? 1 : 0;
  }

  const countsA = new Map<string, number>();
  const totalA = a.length - n + 1;
  for (let i = 0; i < totalA; i++) {
    const gram = a.slice(i, i + n);
    countsA.set(gram, (countsA.get(gram) ?? 0) + 1);
  }

  let intersection = 0;
  const totalB = b.length - n + 1;
  for (let i = 0; i < totalB; i++) {
    const gram = b.slice(i, i + n);
    const c = countsA.get(gram);
    if (c && c > 0) {
      intersection++;
      countsA.set(gram, c - 1);
    }
  }

  return (2 * intersection) / (totalA + totalB);
}

function bigramCoverageRatio(subPart: string, whole: string): number {
  if (!subPart || !whole) return 0;
  if (whole.includes(subPart)) return 1;
  if (subPart.length < 2) return whole.includes(subPart) ? 1 : 0;
  let hits = 0;
  const total = subPart.length - 1;
  for (let i = 0; i < total; i++) {
    if (whole.includes(subPart.slice(i, i + 2))) hits++;
  }
  return hits / total;
}

export function compactStringSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const minLen = Math.min(a.length, b.length);
  const maxLen = Math.max(a.length, b.length);
  if (minLen < 4) return a === b ? 1 : 0;

  // Penalize drastic length imbalance so a 6-char snippet doesn't match a 90-char stem
  const lengthRatio = minLen / maxLen;
  if (lengthRatio < 0.28) return 0;

  const d2 = charNgramDice(a, b, 2);
  const d3 = minLen >= 6 ? charNgramDice(a, b, 3) : d2;
  return d2 * 0.58 + d3 * 0.42;
}

function englishChannelSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const wordsA = a.split(/\s+/).filter((w) => w.length >= 2);
  const wordsB = b.split(/\s+/).filter((w) => w.length >= 2);
  if (wordsA.length < 3 || wordsB.length < 3) return 0;

  const counts = new Map<string, number>();
  for (const w of wordsA) counts.set(w, (counts.get(w) ?? 0) + 1);
  let overlap = 0;
  for (const w of wordsB) {
    const c = counts.get(w);
    if (c && c > 0) {
      overlap++;
      counts.set(w, c - 1);
    }
  }
  const wordDice = (2 * overlap) / (wordsA.length + wordsB.length);
  const char3 = charNgramDice(a.replace(/\s+/g, ''), b.replace(/\s+/g, ''), 3);
  return wordDice * 0.55 + char3 * 0.45;
}

export function computeBestChannelSimilarity(qA: ParsedQuestion, qB: ParsedQuestion): number {
  const fullSim = compactStringSimilarity(qA.normFull, qB.normFull);

  let zhSim = 0;
  if (qA.normZh.length >= 8 && qB.normZh.length >= 8) {
    // Ensure both actually contain CJK characters (not just numbers)
    if (/[\u4e00-\u9fff]/.test(qA.normZh) && /[\u4e00-\u9fff]/.test(qB.normZh)) {
      zhSim = compactStringSimilarity(qA.normZh, qB.normZh);
    }
  }

  let enSim = 0;
  if (qA.normEn.length >= 16 && qB.normEn.length >= 16) {
    if (/[a-z]{3,}/.test(qA.normEn) && /[a-z]{3,}/.test(qB.normEn)) {
      enSim = englishChannelSimilarity(qA.normEn, qB.normEn);
    }
  }

  return Math.max(fullSim, zhSim, enSim);
}

// Order-invariant MC option set matching (detects shuffled options A/B/C/D!)
function compareMcOptionsOrderInvariant(
  qA: ParsedQuestion,
  qB: ParsedQuestion
): {
  optionSetSim: number;
  shuffled: boolean;
  mapping: MCOptionMapping[];
} | null {
  if (qA.mcOptions.length < 3 || qB.mcOptions.length < 3) return null;

  const candidates: { i: number; j: number; sim: number }[] = [];
  for (let i = 0; i < qA.mcOptions.length; i++) {
    for (let j = 0; j < qB.mcOptions.length; j++) {
      const aNorm = qA.mcOptions[i].normalizedText;
      const bNorm = qB.mcOptions[j].normalizedText;
      let sim = 0;
      if (aNorm && bNorm) {
        sim = aNorm === bNorm ? 1 : compactStringSimilarity(aNorm, bNorm);
      }
      candidates.push({ i, j, sim });
    }
  }

  candidates.sort((x, y) => y.sim - x.sim);
  const usedA = new Set<number>();
  const usedB = new Set<number>();
  const mapping: MCOptionMapping[] = [];

  for (const cand of candidates) {
    if (usedA.has(cand.i) || usedB.has(cand.j)) continue;
    usedA.add(cand.i);
    usedB.add(cand.j);
    mapping.push({
      draftLabel: qA.mcOptions[cand.i].label,
      targetLabel: qB.mcOptions[cand.j].label,
      similarity: cand.sim,
    });
  }

  mapping.sort((a, b) => a.draftLabel.localeCompare(b.draftLabel));
  const denom = Math.max(qA.mcOptions.length, qB.mcOptions.length);
  const sumSim = mapping.reduce((acc, m) => acc + m.similarity, 0);
  const optionSetSim = denom > 0 ? sumSim / denom : 0;

  const reorderedPairs = mapping.filter(
    (m) => m.draftLabel !== m.targetLabel && m.similarity >= 0.72
  ).length;

  return {
    optionSetSim,
    shuffled: reorderedPairs >= 2 && optionSetSim >= 0.74,
    mapping,
  };
}

function computeEntityMutations(qDraft: ParsedQuestion, qTarget: ParsedQuestion): EntityMutationPair[] {
  const pairs: EntityMutationPair[] = [];

  function diffCategory(
    category: EntityMutationPair['category'],
    arrA: string[],
    arrB: string[]
  ): void {
    const setA = new Set(arrA);
    const setB = new Set(arrB);
    const onlyA = arrA.filter((x) => !setB.has(x));
    const onlyB = arrB.filter((x) => !setA.has(x));
    const len = Math.min(onlyA.length, onlyB.length, 4);
    for (let i = 0; i < len; i++) {
      const aVal = onlyA[i];
      const bVal = onlyB[i];
      if (aVal && bVal && aVal !== bVal) {
        pairs.push({
          category,
          draftVal: aVal,
          targetVal: bVal,
        });
      }
    }
  }

  diffCategory('人名／代稱', qDraft.extractedEntities.names, qTarget.extractedEntities.names);
  diffCategory('數值', qDraft.extractedEntities.numbers, qTarget.extractedEntities.numbers);
  diffCategory('單位', qDraft.extractedEntities.units, qTarget.extractedEntities.units);
  diffCategory('變數', qDraft.extractedEntities.variables, qTarget.extractedEntities.variables);

  return pairs;
}

function computeCrossLanguageSkeletonSimilarity(qA: ParsedQuestion, qB: ParsedQuestion): number {
  const fullSkelSim = compactStringSimilarity(qA.skeletonText, qB.skeletonText);

  // If one paper is bilingual and the other is monolingual, also check language-specific skeletons!
  if (qA.languageMode === 'bilingual' || qB.languageMode === 'bilingual') {
    const zhA = extractChineseStream(qA.stemText);
    const zhB = extractChineseStream(qB.stemText);
    let zhSkelSim = 0;
    if (/[\u4e00-\u9fff]{3,}/.test(zhA) && /[\u4e00-\u9fff]{3,}/.test(zhB)) {
      zhSkelSim = compactStringSimilarity(
        buildStructuralSkeleton(zhA).skeletonText,
        buildStructuralSkeleton(zhB).skeletonText
      );
    }

    const enA = extractEnglishStream(qA.stemText);
    const enB = extractEnglishStream(qB.stemText);
    let enSkelSim = 0;
    if (/[A-Za-z]{4,}/.test(enA) && /[A-Za-z]{4,}/.test(enB)) {
      enSkelSim = compactStringSimilarity(
        buildStructuralSkeleton(enA).skeletonText,
        buildStructuralSkeleton(enB).skeletonText
      );
    }

    return Math.max(fullSkelSim, zhSkelSim, enSkelSim);
  }

  return fullSkelSim;
}

function hasSufficientSkeletonSubstance(skeletonText: string): boolean {
  const withoutTags = skeletonText.replace(/<(?:NUM|UNIT|VAR|NAME)>/g, '');
  const hasMathOperators = /[=+\-*/^√]/.test(withoutTags);
  if (hasMathOperators && withoutTags.length >= 6 && skeletonText.length >= 16) {
    return true;
  }
  return withoutTags.length >= 12;
}

// Find a representative shared contiguous excerpt between two passages for visual inspection
function findSharedPassageExcerpt(textA: string, textB: string): string | undefined {
  const linesA = textA
    .split(/[。\n.!?！？]/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 14);
  const normB = normalizeForComparison(textB);
  for (const seg of linesA) {
    const normSeg = normalizeForComparison(seg);
    if (normSeg.length >= 12 && normB.includes(normSeg.slice(0, Math.min(24, normSeg.length)))) {
      return seg.slice(0, 120) + (seg.length > 120 ? '……' : '');
    }
  }
  return textA.slice(0, 120) + (textA.length > 120 ? '……' : '');
}

export function runExamSimilarityCheck(
  allPapers: ExamPaperRecord[],
  baseAcademicYear: string,
  thresholds: CheckerThresholds = DEFAULT_THRESHOLDS
): SimilarityMatch[] {
  const drafts = allPapers.filter((p) => p.role === 'draft');
  const bankPapers = allPapers.filter((p) => p.role === 'bank');

  if (drafts.length === 0) return [];

  // Map sourceBlockId -> SourcePassageBlock for fast lookup
  const sourceBlockMap = new Map<string, SourcePassageBlock>();
  for (const p of allPapers) {
    for (const sb of p.sourceBlocks) {
      sourceBlockMap.set(sb.id, sb);
    }
  }

  const rawMatches: SimilarityMatch[] = [];
  // Prevent reversed duplicate pairs when checking peer draft A vs peer draft B
  const visitedDraftPairs = new Set<string>();
  // Deduplicate redundant reading-passage-only Blue alerts per (draftQuestionId, targetPaperId, draftSourceId)
  const seenPassageBlueKeys = new Set<string>();

  for (const draftPaper of drafts) {
    // Candidate target papers: all active bank papers + other peer drafts
    const candidateTargets: { paper: ExamPaperRecord; scope: MatchScope }[] = [];

    for (const bp of bankPapers) {
      const win = classifyAcademicYearWindow(bp.academicYear, baseAcademicYear);
      if (win === 'older_than_3_years' && !thresholds.includeOlderThan3Years) {
        continue;
      }
      const scope: MatchScope =
        win === 'current_year'
          ? 'bank_current_yr_completed'
          : win === 'past_3_years'
            ? 'bank_past_3yr'
            : 'bank_older_than_3yr';
      candidateTargets.push({ paper: bp, scope });
    }

    for (const peerDraft of drafts) {
      if (peerDraft.id === draftPaper.id) continue;
      candidateTargets.push({ paper: peerDraft, scope: 'peer_draft' });
    }

    for (const draftQ of draftPaper.questions) {
      for (const { paper: targetPaper, scope } of candidateTargets) {
        for (const targetQ of targetPaper.questions) {
          if (scope === 'peer_draft') {
            const undirectedKey =
              draftQ.id < targetQ.id
                ? `${draftQ.id}::${targetQ.id}`
                : `${targetQ.id}::${draftQ.id}`;
            if (visitedDraftPairs.has(undirectedKey)) continue;
            visitedDraftPairs.add(undirectedKey);
          }

          // 1. Direct Text & Bilingual Channel Similarity
          let textSim = computeBestChannelSimilarity(draftQ, targetQ);

          // Sub-question guard:
          // Case 1: Both are sub-questions -> blend ownText vs ownText so Q5(a) doesn't match Q5(b) purely via shared parent stem
          // Case 2: One is standalone and one is sub-question -> ensure the sub-question's own prompt is actually covered by the standalone question
          if (draftQ.parentContextText && targetQ.parentContextText) {
            const ownNormA = normalizeForComparison(draftQ.ownText);
            const ownNormB = normalizeForComparison(targetQ.ownText);
            if (ownNormA.length >= 4 && ownNormB.length >= 4) {
              const ownSubPromptSim = compactStringSimilarity(ownNormA, ownNormB);
              textSim = ownSubPromptSim * 0.68 + textSim * 0.32;
            }
          } else if (draftQ.parentContextText || targetQ.parentContextText) {
            const subOwn = normalizeForComparison(
              draftQ.parentContextText ? draftQ.ownText : targetQ.ownText
            );
            const standaloneFull = draftQ.parentContextText ? targetQ.normFull : draftQ.normFull;
            if (subOwn.length >= 4 && standaloneFull.length >= 6) {
              const cov = bigramCoverageRatio(subOwn, standaloneFull);
              textSim = textSim * (0.45 + 0.55 * cov);
            }
          }

          // 2. MC Shuffled Options Detection
          const mcComparison = compareMcOptionsOrderInvariant(draftQ, targetQ);
          let stemOnlySim = 0;
          if (mcComparison) {
            const stemA = normalizeForComparison(draftQ.stemText);
            const stemB = normalizeForComparison(targetQ.stemText);
            stemOnlySim = compactStringSimilarity(stemA, stemB);
            if (stemOnlySim >= 0.66 && mcComparison.optionSetSim >= 0.75) {
              const mcBoosted = stemOnlySim * 0.56 + mcComparison.optionSetSim * 0.44;
              textSim = Math.max(textSim, mcBoosted);
            }
          }

          // 3. Math / Science Structural Skeleton Similarity
          let skeletonSim = computeCrossLanguageSkeletonSimilarity(draftQ, targetQ);
          if (draftQ.parentContextText && targetQ.parentContextText) {
            const ownSkelA = buildStructuralSkeleton(draftQ.ownText).skeletonText;
            const ownSkelB = buildStructuralSkeleton(targetQ.ownText).skeletonText;
            if (ownSkelA.length >= 6 && ownSkelB.length >= 6) {
              const ownSkelSim = compactStringSimilarity(ownSkelA, ownSkelB);
              skeletonSim = ownSkelSim * 0.68 + skeletonSim * 0.32;
            }
          } else if (draftQ.parentContextText || targetQ.parentContextText) {
            const subSkel = buildStructuralSkeleton(
              draftQ.parentContextText ? draftQ.ownText : targetQ.ownText
            ).skeletonText;
            const standaloneSkel = draftQ.parentContextText
              ? targetQ.skeletonText
              : draftQ.skeletonText;
            if (subSkel.length >= 6 && standaloneSkel.length >= 8) {
              const cov = bigramCoverageRatio(subSkel, standaloneSkel);
              skeletonSim = skeletonSim * (0.45 + 0.55 * cov);
            }
          }
          const entityChanges = computeEntityMutations(draftQ, targetQ);

          // 4. Embedded Image / Figure Comparison (Question images + attached SourceBlock images)
          const draftSrc = draftQ.sourceBlockId ? sourceBlockMap.get(draftQ.sourceBlockId) : undefined;
          const targetSrc = targetQ.sourceBlockId ? sourceBlockMap.get(targetQ.sourceBlockId) : undefined;

          const draftImgs: EmbeddedImageAsset[] = [
            ...draftQ.images,
            ...(draftSrc?.images ?? []),
          ].filter((i) => !i.isDecorative);
          const targetImgs: EmbeddedImageAsset[] = [
            ...targetQ.images,
            ...(targetSrc?.images ?? []),
          ].filter((i) => !i.isDecorative);

          let bestImgMatch: SimilarityMatch['details']['imageMatch'];
          for (const imgA of draftImgs) {
            for (const imgB of targetImgs) {
              const iSim = compareImageAssets(imgA, imgB);
              if (iSim >= thresholds.blueImageSimilarity) {
                if (!bestImgMatch || iSim > bestImgMatch.similarity) {
                  bestImgMatch = {
                    draftImage: imgA,
                    targetImage: imgB,
                    similarity: iSim,
                  };
                }
              }
            }
          }

          // 5. Shared Reading Passage / Historical Source / Shared Scenario Comparison
          let passageSim = 0;
          let matchedPassageExcerpt: string | undefined;
          if (
            draftSrc &&
            targetSrc &&
            draftSrc.normalizedText.length >= 38 &&
            targetSrc.normalizedText.length >= 38
          ) {
            passageSim = compactStringSimilarity(draftSrc.normalizedText, targetSrc.normalizedText);
            // Also check substring containment (e.g. excerpting 2 paragraphs out of a 5-paragraph passage)
            if (passageSim < thresholds.bluePassageSimilarity) {
              const shorter =
                draftSrc.normalizedText.length <= targetSrc.normalizedText.length
                  ? draftSrc.normalizedText
                  : targetSrc.normalizedText;
              const longer =
                shorter === draftSrc.normalizedText
                  ? targetSrc.normalizedText
                  : draftSrc.normalizedText;
              if (shorter.length >= 42 && longer.includes(shorter.slice(6, Math.min(46, shorter.length)))) {
                passageSim = Math.max(passageSim, 0.78);
              }
            }
            if (passageSim >= thresholds.bluePassageSimilarity) {
              matchedPassageExcerpt = findSharedPassageExcerpt(draftSrc.text, targetSrc.text);
            }
          } else if (
            draftQ.parentContextText &&
            targetQ.parentContextText &&
            draftQ.parentContextText.length >= 50 &&
            targetQ.parentContextText.length >= 50
          ) {
            const pNormA = normalizeForComparison(draftQ.parentContextText);
            const pNormB = normalizeForComparison(targetQ.parentContextText);
            if (pNormA.length >= 40 && pNormB.length >= 40) {
              const pSim = compactStringSimilarity(pNormA, pNormB);
              if (pSim >= 0.74) {
                passageSim = pSim;
                matchedPassageExcerpt = findSharedPassageExcerpt(
                  draftQ.parentContextText,
                  targetQ.parentContextText
                );
              }
            }
          }

          // 5b. Data Table Reuse Comparison (e.g. reused science experiment table with brand-new questions)
          let tableReuseSim = 0;
          if (draftQ.tables.length > 0 && targetQ.tables.length > 0) {
            const tblNormA = normalizeForComparison(
              draftQ.tables.map((t) => t.map((r) => r.join(' ')).join(' ')).join(' ')
            );
            const tblNormB = normalizeForComparison(
              targetQ.tables.map((t) => t.map((r) => r.join(' ')).join(' ')).join(' ')
            );
            if (tblNormA.length >= 16 && tblNormB.length >= 16) {
              tableReuseSim = compactStringSimilarity(tblNormA, tblNormB);
            }
          }

          // === THREE-TIER CLASSIFICATION ===

          const numericUnitVarChanges = entityChanges.filter(
            (e) => e.category === '數值' || e.category === '單位' || e.category === '變數'
          );

          // Check Yellow-first when numbers/units/variables were genuinely mutated on an identical math/science stem & formula skeleton
          const isMutatedMathYellow =
            !(mcComparison && mcComparison.shuffled && numericUnitVarChanges.length === 0) &&
            hasSufficientSkeletonSubstance(draftQ.skeletonText) &&
            hasSufficientSkeletonSubstance(targetQ.skeletonText) &&
            skeletonSim >= thresholds.yellowSkeletonSimilarity &&
            numericUnitVarChanges.length >= 1 &&
            textSim < 0.96 &&
            skeletonSim >= textSim + 0.03;

          // TIER 1: 🔴 RED (高度重複：原題照搬、微調字眼、打亂 MC 選項，且未改動數理運算參數)
          const isRed =
            !isMutatedMathYellow &&
            ((draftQ.normFull.length >= 10 &&
              targetQ.normFull.length >= 10 &&
              textSim >= thresholds.redSimilarity) ||
              Boolean(
                mcComparison &&
                  stemOnlySim >= 0.68 &&
                  mcComparison.optionSetSim >= 0.78
              ));

          if (isRed) {
            const reasons: string[] = [];
            if (textSim >= 0.92 && (!mcComparison || !mcComparison.shuffled)) {
              reasons.push(`原題高度吻合（相似度 ${Math.round(textSim * 100)}%）`);
            } else {
              reasons.push(`題幹字眼高度相近／微調改寫（相似度 ${Math.round(textSim * 100)}%）`);
            }
            if (mcComparison?.shuffled) {
              reasons.push('MC 選擇題選項順序打亂重排');
            }
            if (bestImgMatch) {
              reasons.push(`同時重用相同配圖（${Math.round(bestImgMatch.similarity * 100)}%）`);
            }

            rawMatches.push({
              id: `${draftQ.id}__${targetQ.id}`,
              level: 'red',
              matchScope: scope,
              score: Math.min(100, Math.round(textSim * 100)),
              reasons,
              draftPaperId: draftPaper.id,
              draftQuestionId: draftQ.id,
              targetPaperId: targetPaper.id,
              targetQuestionId: targetQ.id,
              details: {
                textSimilarity: textSim,
                mcOptionSetSimilarity: mcComparison?.optionSetSim,
                mcOptionShuffled: mcComparison?.shuffled,
                mcOptionMapping: mcComparison?.mapping,
                skeletonSimilarity: skeletonSim,
                entityChanges: entityChanges.length > 0 ? entityChanges : undefined,
                passageSimilarity: passageSim > 0 ? passageSim : undefined,
                matchedPassageExcerpt,
                imageMatch: bestImgMatch,
              },
            });
            continue;
          }

          // TIER 2: 🟡 YELLOW (結構相似：數理科只改數字、單位、變數或人名，但題幹與算式結構相同)
          const isYellow =
            hasSufficientSkeletonSubstance(draftQ.skeletonText) &&
            hasSufficientSkeletonSubstance(targetQ.skeletonText) &&
            skeletonSim >= thresholds.yellowSkeletonSimilarity &&
            (entityChanges.length >= 1 || skeletonSim - textSim >= 0.08);

          if (isYellow) {
            const reasons: string[] = [
              `題幹與算式結構相同（骨架吻合度 ${Math.round(skeletonSim * 100)}%）`,
            ];
            if (entityChanges.length > 0) {
              const summary = entityChanges
                .slice(0, 3)
                .map((e) => `${e.targetVal} → ${e.draftVal}`)
                .join('、');
              reasons.push(`僅替換數值／變數／人名（${summary}）`);
            }
            if (bestImgMatch) {
              reasons.push(`共用相同或相似配圖（${Math.round(bestImgMatch.similarity * 100)}%）`);
            }

            rawMatches.push({
              id: `${draftQ.id}__${targetQ.id}`,
              level: 'yellow',
              matchScope: scope,
              score: Math.min(99, Math.round(skeletonSim * 100)),
              reasons,
              draftPaperId: draftPaper.id,
              draftQuestionId: draftQ.id,
              targetPaperId: targetPaper.id,
              targetQuestionId: targetQ.id,
              details: {
                textSimilarity: textSim,
                skeletonSimilarity: skeletonSim,
                entityChanges,
                passageSimilarity: passageSim > 0 ? passageSim : undefined,
                matchedPassageExcerpt,
                imageMatch: bestImgMatch,
              },
            });
            continue;
          }

          // TIER 3: 🔵 BLUE (資料／圖表重用：重用同一篇閱讀篇章、史料、表格或相同配圖；同課題全新題目不誤報)
          const hasImageReuse = Boolean(bestImgMatch);
          const hasPassageReuse = passageSim >= thresholds.bluePassageSimilarity;
          const hasTableReuse = tableReuseSim >= 0.72;

          if (hasImageReuse || hasPassageReuse || hasTableReuse) {
            // Avoid generating N duplicate passage-only alerts against every subquestion of the same old passage
            if (hasPassageReuse && !hasImageReuse && !hasTableReuse) {
              const dedupKey = `${draftQ.id}::${targetPaper.id}::${draftQ.sourceBlockId ?? 'parent'}`;
              if (seenPassageBlueKeys.has(dedupKey)) {
                continue;
              }
              seenPassageBlueKeys.add(dedupKey);
            }

            const reasons: string[] = [];
            let blueScore = 0;

            if (hasPassageReuse) {
              reasons.push(
                `重用相同閱讀篇章／史料或情境資料（資料吻合度 ${Math.round(passageSim * 100)}%），提問屬新擬`
              );
              blueScore = Math.max(blueScore, Math.round(passageSim * 100));
            }
            if (hasTableReuse) {
              reasons.push(`重用相同或高度相似表格資料（表格吻合度 ${Math.round(tableReuseSim * 100)}%）`);
              blueScore = Math.max(blueScore, Math.round(tableReuseSim * 100));
            }
            if (bestImgMatch) {
              reasons.push(
                `重用相同或高度相似內嵌圖表（圖表吻合度 ${Math.round(bestImgMatch.similarity * 100)}%）`
              );
              blueScore = Math.max(blueScore, Math.round(bestImgMatch.similarity * 100));
            }

            rawMatches.push({
              id: `${draftQ.id}__${targetQ.id}`,
              level: 'blue',
              matchScope: scope,
              score: Math.min(100, blueScore),
              reasons,
              draftPaperId: draftPaper.id,
              draftQuestionId: draftQ.id,
              targetPaperId: targetPaper.id,
              targetQuestionId: targetQ.id,
              details: {
                textSimilarity: textSim,
                skeletonSimilarity: skeletonSim,
                passageSimilarity: hasPassageReuse ? passageSim : undefined,
                matchedPassageExcerpt,
                imageMatch: bestImgMatch,
              },
            });
          }
        }
      }
    }
  }

  // Sort: Red -> Yellow -> Blue, then descending score
  const LEVEL_PRIORITY = { red: 0, yellow: 1, blue: 2 };
  rawMatches.sort((a, b) => {
    const lp = LEVEL_PRIORITY[a.level] - LEVEL_PRIORITY[b.level];
    if (lp !== 0) return lp;
    return b.score - a.score;
  });

  return rawMatches;
}

export function serializeSubjectQuestionBank(params: {
  subject: string;
  schoolName: string;
  baseAcademicYear: string;
  bankPapers: ExamPaperRecord[];
}): string {
  const payload: SubjectQuestionBankJson = {
    schemaVersion: 'hk-exam-bank-v1',
    subject: params.subject,
    schoolName: params.schoolName,
    baseAcademicYear: params.baseAcademicYear,
    exportedAt: new Date().toISOString(),
    papers: params.bankPapers.map((p) => ({
      ...p,
      role: 'bank',
    })),
  };
  return JSON.stringify(payload, null, 2);
}
