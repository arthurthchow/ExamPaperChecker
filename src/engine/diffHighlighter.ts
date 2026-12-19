export interface HighlightSegment {
  text: string;
  kind: 'same' | 'changed' | 'normal';
}

// Tokenize CJK character-by-character and ASCII words/numbers as tokens for clean side-by-side diff highlighting
function tokenizeForDisplayDiff(text: string): string[] {
  const re = /[\u4e00-\u9fff]|[A-Za-z]+|\d+(?:\.\d+)?|\s+|[^\s\u4e00-\u9fffA-Za-z\d]/g;
  return text.match(re) ?? [];
}

function isCompareToken(tok: string): boolean {
  return /[\u4e00-\u9fffA-Za-z0-9=+\-*/^√]/.test(tok);
}

// LCS-based highlight builder for side-by-side comparison
export function computeSideBySideHighlights(
  draftText: string,
  targetText: string
): {
  draftSegments: HighlightSegment[];
  targetSegments: HighlightSegment[];
} {
  const toksA = tokenizeForDisplayDiff(draftText);
  const toksB = tokenizeForDisplayDiff(targetText);

  // Guard against overly huge passages (cap LCS matrix size for instant UI rendering)
  if (toksA.length * toksB.length > 260000) {
    return {
      draftSegments: [{ text: draftText, kind: 'normal' }],
      targetSegments: [{ text: targetText, kind: 'normal' }],
    };
  }

  // Extract indices of substantive tokens
  const subA: { origIdx: number; norm: string }[] = [];
  const subB: { origIdx: number; norm: string }[] = [];

  for (let i = 0; i < toksA.length; i++) {
    if (isCompareToken(toksA[i])) {
      subA.push({ origIdx: i, norm: toksA[i].toLowerCase() });
    }
  }
  for (let j = 0; j < toksB.length; j++) {
    if (isCompareToken(toksB[j])) {
      subB.push({ origIdx: j, norm: toksB[j].toLowerCase() });
    }
  }

  const m = subA.length;
  const n = subB.length;
  const dp = new Uint16Array((m + 1) * (n + 1));
  const width = n + 1;

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (subA[i].norm === subB[j].norm) {
        dp[i * width + j] = dp[(i + 1) * width + (j + 1)] + 1;
      } else {
        const down = dp[(i + 1) * width + j];
        const right = dp[i * width + (j + 1)];
        dp[i * width + j] = down >= right ? down : right;
      }
    }
  }

  const matchedOrigA = new Set<number>();
  const matchedOrigB = new Set<number>();
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (subA[i].norm === subB[j].norm) {
      matchedOrigA.add(subA[i].origIdx);
      matchedOrigB.add(subB[j].origIdx);
      i++;
      j++;
    } else if (dp[(i + 1) * width + j] >= dp[i * width + (j + 1)]) {
      i++;
    } else {
      j++;
    }
  }

  function buildMergedSegments(toks: string[], matchedSet: Set<number>): HighlightSegment[] {
    const out: HighlightSegment[] = [];
    for (let k = 0; k < toks.length; k++) {
      const tok = toks[k];
      let kind: HighlightSegment['kind'] = 'normal';
      if (isCompareToken(tok)) {
        kind = matchedSet.has(k) ? 'same' : 'changed';
      } else if (out.length > 0 && /^\s+$/.test(tok)) {
        // Carry over highlight across single space between two matched English words
        const prevKind = out[out.length - 1].kind;
        const nextIsSame = k + 1 < toks.length && matchedSet.has(k + 1);
        kind = prevKind === 'same' && nextIsSame ? 'same' : 'normal';
      }

      if (out.length > 0 && out[out.length - 1].kind === kind) {
        out[out.length - 1].text += tok;
      } else {
        out.push({ text: tok, kind });
      }
    }
    return out;
  }

  return {
    draftSegments: buildMergedSegments(toksA, matchedOrigA),
    targetSegments: buildMergedSegments(toksB, matchedOrigB),
  };
}
