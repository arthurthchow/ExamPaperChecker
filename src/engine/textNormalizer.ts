import type { ExtractedEntities } from '../types';

const SUPERSCRIPT_MAP: Record<string, string> = {
  '⁰': '^(0)',
  '¹': '^(1)',
  '²': '^(2)',
  '³': '^(3)',
  '⁴': '^(4)',
  '⁵': '^(5)',
  '⁶': '^(6)',
  '⁷': '^(7)',
  '⁸': '^(8)',
  '⁹': '^(9)',
  '⁺': '^(+)',
  '⁻': '^(-)',
  'ⁿ': '^(n)',
};

const SUBSCRIPT_MAP: Record<string, string> = {
  '₀': '_(0)',
  '₁': '_(1)',
  '₂': '_(2)',
  '₃': '_(3)',
  '₄': '_(4)',
  '₅': '_(5)',
  '₆': '_(6)',
  '₇': '_(7)',
  '₈': '_(8)',
  '₉': '_(9)',
};

export function unifyUnicodeMathAndPunctuation(input: string): string {
  let s = input.normalize('NFKC');
  s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿ]/g, (ch) => SUPERSCRIPT_MAP[ch] ?? ch);
  s = s.replace(/[₀₁₂₃₄₅₆₇₈₉]/g, (ch) => SUBSCRIPT_MAP[ch] ?? ch);
  s = s
    .replace(/[×✕]/g, '*')
    .replace(/÷/g, '/')
    .replace(/[−–—]/g, '-')
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=')
    .replace(/≠/g, '!=')
    .replace(/≈/g, '~=');
  return s;
}

// Common boilerplate instructions in HK secondary exams that should not inflate stem similarity
const BOILERPLATE_PATTERNS: RegExp[] = [
  /[(\[（【]\s*(?:共\s*)?\d+\s*(?:分|marks?|pts?|%)\s*[)\]）】]/gi,
  /\b\d+\s*marks?\b/gi,
  /試根據以上資料[，,]?(?:回答下列問題|並就你所知)?[。:：]?/g,
  /細閱以下資料[，,]?然後回答問題[。:：]?/g,
  /參考資料\s*[A-Z一二三四甲乙丙]\s*(?:及資料\s*[A-Z一二三四甲乙丙])?[，,]?/g,
  /試加以(?:說明|解釋|分析|評論)[。.]?/g,
  /並加以(?:說明|解釋)[。.]?/g,
  /(?:須|請)?(?:列式計算|寫出計算步驟|顯示計算步驟)[。.]?/g,
  /答案須準確至[一二三四兩234]位(?:有效數字|小數)[。.]?/g,
  /with reference to (?:source|data|figure|table)\s*[a-z0-9]+(?:\s*and\s*(?:source|data)\s*[a-z0-9]+)?[,\s]*/gi,
  /explain your answer(?:\s+with\s+reference\s+to\s+the\s+above\s+information)?[.\s]*/gi,
  /show your (?:working|steps|calculations)(?:\s+clearly)?[.\s]*/gi,
  /correct your answer to \d+ (?:significant figures|decimal places)[.\s]*/gi,
  /give (?:one|two|three|\d+) reasons? to support your answer[.\s]*/gi,
];

export function extractMarksText(text: string): string | undefined {
  const m = text.match(/[(\[（【]\s*((?:共\s*)?\d+\s*(?:分|marks?|pts?))\s*[)\]）】]/i);
  return m ? m[1].trim() : undefined;
}

export function stripExamBoilerplate(text: string): string {
  let s = unifyUnicodeMathAndPunctuation(text);
  // Strip leading question number labels like "1.", "Q12.", "(a)", "(ii)" across lines
  s = s.replace(/(?:^|\n)\s*(?:Question|Q\.?|第)?\s*\d+\s*(?:題)?[\.\):：、]?\s*/gi, ' ');
  s = s.replace(/(?:^|\n)\s*\([a-h]\)\s*(?:\([ivx]+\))?\s*/gi, ' ');
  s = s.replace(/(?:^|\n)\s*\([ivx]+\)\s*/gi, ' ');
  for (const pat of BOILERPLATE_PATTERNS) {
    s = s.replace(pat, ' ');
  }
  return s.replace(/\s+/g, ' ').trim();
}

export function normalizeForComparison(text: string): string {
  const stripped = stripExamBoilerplate(text).toLowerCase();
  // Keep CJK characters, ASCII letters/digits, and core math operators (+, -, *, /, =, ^, √, <, >)
  return stripped
    .replace(/[^\u4e00-\u9fffA-Za-z0-9+\-*/=^√<>]/g, '')
    .trim();
}

const KEEP_MATH_UNIT_TOKENS =
  /^(?:sin|cos|tan|log|ln|lim|mol|cm|mm|km|kg|mg|mL|kJ|Hz|Pa|kPa|MPa|dm)$/i;

export function extractChineseStream(rawText: string): string {
  const lines = rawText.split(/\r?\n/);
  const hasCjkLine = lines.some((l) => /[\u4e00-\u9fff]/.test(l));
  const filteredLines = hasCjkLine
    ? lines.filter((l) => {
        if (/[\u4e00-\u9fff]/.test(l)) return true;
        // Keep pure formula lines (no 4+ letter English prose words)
        const proseWords = l.match(/\b[A-Za-z]{4,}\b/g) ?? [];
        return proseWords.length === 0 && /[=+\-*/^√]/.test(l);
      })
    : lines;

  return stripExamBoilerplate(filteredLines.join('\n')).replace(/\b[A-Za-z]{2,}\b/g, (w) =>
    KEEP_MATH_UNIT_TOKENS.test(w) ? w : ' '
  );
}

export function extractEnglishStream(rawText: string): string {
  const lines = rawText.split(/\r?\n/);
  const hasPureEnLine = lines.some((l) => !/[\u4e00-\u9fff]/.test(l) && /\b[A-Za-z]{3,}\b/.test(l));
  const filteredLines = hasPureEnLine ? lines.filter((l) => !/[\u4e00-\u9fff]/.test(l)) : lines;

  return stripExamBoilerplate(filteredLines.join('\n'))
    .replace(/[\u4e00-\u9fff]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function splitLanguageChannels(text: string): {
  languageMode: 'zh' | 'en' | 'bilingual';
  normFull: string;
  normZh: string;
  normEn: string;
} {
  const stripped = stripExamBoilerplate(text);
  const cjkChars = (stripped.match(/[\u4e00-\u9fff]/g) ?? []).length;
  const enWords = (
    stripped.match(/\b(?!(?:sin|cos|tan|log|ln|lim|mol|cm|mm|km|kg|Hz|kPa)\b)[A-Za-z]{3,}\b/gi) ?? []
  ).length;

  let languageMode: 'zh' | 'en' | 'bilingual' = 'zh';
  if (cjkChars >= 2 && enWords >= 2) {
    languageMode = 'bilingual';
  } else if (enWords >= 3 && cjkChars < 2) {
    languageMode = 'en';
  } else {
    languageMode = 'zh';
  }

  const normFull = normalizeForComparison(stripped);
  const zhOnly = extractChineseStream(text)
    .toLowerCase()
    .replace(/[^\u4e00-\u9fffA-Za-z0-9+\-*/=^√<>]/g, '');
  const enOnly = extractEnglishStream(text)
    .toLowerCase()
    .replace(/[^a-z0-9+\-*/=^√<> ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    languageMode,
    normFull,
    normZh: zhOnly,
    normEn: enOnly,
  };
}

// Common HK exam persona names & placeholder company/city names
const PERSONA_NAMES_RE =
  /(?:小明|小美|小強|小華|小芳|小玲|小傑|志強|志明|美玲|允行|一心|幼羚|文軒|子軒|家豪|嘉欣|淑芬|偉強|陳先生|陳女士|陳太|陳老師|陳同學|李先生|李太|李老師|李同學|張先生|張太|張老師|黃先生|黃太|王先生|王同學|何先生|林先生|甲公司|乙公司|丙公司|甲城市?|乙城市?|甲校|乙校|甲班|乙班|甲組|乙組|Company\s+[A-D]|Firm\s+[A-D]|City\s+[A-DXYZ]|Town\s+[A-DXYZ]|School\s+[A-D]|\b(?:Peter|Mary|John|David|Amy|Tom|Susan|Chris|Alex|Ben|Jenny|Kelvin| Carmen|Jason|Rachel| Alice|Bob|Charlie)\b)/g;

// Physical, chemical, financial, and mathematical units
const UNITS_RE =
  /(?:\b(?:m\/s\^2|m\s*s\^\(-?1\)|m\s*s\^\(-?2\)|ms\^-1|ms\^-2|km\/h|km\s*h\^-1|g\/cm\^3|mol\/dm\^3|mol\s*dm\^-3|cm\^\(3\)|cm\^\(2\)|m\^\(2\)|m\^\(3\)|cm\^3|cm\^2|m\^2|m\^3|dm\^3|kPa|MPa|kHz|MHz|kWh|kcal|mol|kg|cm|mm|km|mg|mL|kJ|Hz|Pa|Ω|ohm|V|A|W|J|N)\b|°C|港元|美元|人民幣|公里|厘米|毫米|平方厘米|平方米|立方厘米|公斤|千克|毫克|小時|分鐘|秒鐘)/g;

const NUMBERS_RE = /(?:HK\$|\$|¥|£)?\d+(?:,\d{3})*(?:\.\d+)?%?/g;

// Standalone algebraic variables or geometric point labels (avoiding English common stopwords a/I/in/on)
const GEOM_LABELS_RE = /(?:△[A-Z]{3}|∠[A-Z]{3}|\b[A-Z]{2}\b)/g;
const SINGLE_VAR_RE = /(?<![A-Za-z])([xyzpqrtuvkmnθαβλ]|(?![aAiI]\s+[a-z]{2,})[abc])(?![A-Za-z])/g;

export function buildStructuralSkeleton(text: string): {
  skeletonText: string;
  extractedEntities: ExtractedEntities;
} {
  let s = stripExamBoilerplate(text);
  const names: string[] = [];
  const units: string[] = [];
  const numbers: string[] = [];
  const variables: string[] = [];

  // 1. Persona / Entity names
  s = s.replace(PERSONA_NAMES_RE, (m) => {
    const clean = m.trim();
    if (!names.includes(clean)) names.push(clean);
    return ' §N§ ';
  });

  // 2. Units (before numbers & variables so "12 cm" or "m/s" isn't split into variable m and s)
  s = s.replace(UNITS_RE, (m) => {
    const clean = m.trim();
    if (!units.includes(clean)) units.push(clean);
    return ' §U§ ';
  });

  // 3. Numbers (including exponents like ^(2) kept structurally for polynomial degree, OR numeric coefficients replaced!)
  // Keep ^(2), ^(3) power structure intact if small integer exponent? Wait: if teacher changes x^2 to x^2 (same quadratic) vs 3x^2 - 5x + 2 to 2y^2 - 7y + 4, replacing all numbers with §M§ turns both into §M§§V§^(§M§)-§M§§V§+§M§=§M§!
  s = s.replace(NUMBERS_RE, (m) => {
    if (!numbers.includes(m)) numbers.push(m);
    return '§M§';
  });

  // 4. Geometric triangles / angles / line segments
  s = s.replace(GEOM_LABELS_RE, (m) => {
    if (!variables.includes(m)) variables.push(m);
    return '§V§';
  });

  // 5. Single-letter math variables
  s = s.replace(SINGLE_VAR_RE, (m) => {
    if (!variables.includes(m)) variables.push(m);
    return '§V§';
  });

  const skeletonText = s
    .toLowerCase()
    .replace(/§n§/g, '<NAME>')
    .replace(/§u§/g, '<UNIT>')
    .replace(/§m§/g, '<NUM>')
    .replace(/§v§/g, '<VAR>')
    .replace(/[^\u4e00-\u9fffA-Za-z0-9<>+\-*/=^√()]/g, '');

  return {
    skeletonText,
    extractedEntities: {
      numbers,
      units,
      variables,
      names,
    },
  };
}

export function extractSubstantiveTokens(text: string): string[] {
  const stripped = stripExamBoilerplate(text).toLowerCase();
  const tokens: string[] = [];

  // Character bigrams for CJK
  const cjkRuns = stripped.match(/[\u4e00-\u9fff]{2,}/g) ?? [];
  for (const run of cjkRuns) {
    for (let i = 0; i < run.length - 1; i++) {
      tokens.push(run.slice(i, i + 2));
    }
  }

  // English words (>= 3 chars, excluding trivial stopwords)
  const STOPWORDS = new Set([
    'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'any', 'can', 'had', 'her', 'was',
    'one', 'our', 'out', 'has', 'his', 'how', 'its', 'may', 'new', 'now', 'old', 'see', 'two',
    'way', 'who', 'did', 'get', 'let', 'put', 'say', 'she', 'too', 'use', 'from', 'that', 'this',
    'with', 'have', 'which', 'what', 'when', 'where', 'following', 'below', 'above', 'given',
  ]);
  const enMatches = stripped.match(/\b[a-z]{3,}\b/g) ?? [];
  for (const w of enMatches) {
    if (!STOPWORDS.has(w)) tokens.push(w);
  }

  // Math formulas / expressions
  const mathRuns = stripped.match(/[0-9xyzabct]+[+\-*/=^][0-9xyzabct()+\-*/^=]+/g) ?? [];
  tokens.push(...mathRuns);

  return tokens;
}
