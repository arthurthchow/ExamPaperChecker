import JSZip from 'jszip';
import type { EmbeddedImageAsset, FormattedDocRun } from '../types';
import { computeImageAssetFromBytes } from './imageFingerprint';
import {
  parseXmlTree,
  findFirstByLocal,
  findAllByLocal,
  getAttrByLocal,
  collectText,
  type SimpleXmlNode,
} from './xmlHelper';

export interface RawDocBlock {
  kind: 'paragraph' | 'table';
  text: string;
  formulas: string[];
  images: EmbeddedImageAsset[];
  tableRows?: string[][];
  indentLevel?: number;
  isBoldHeading?: boolean;
  align?: 'left' | 'center' | 'right' | 'justify';
  fontSizePt?: number;
  isPageBreakBefore?: boolean;
  isCoverPage?: boolean;
  runs?: FormattedDocRun[];
  pageNum?: number;
  lineBoxes?: {
    pageNum: number;
    xPct: number;
    yPct: number;
    wPct: number;
    hPct: number;
  }[];
}

export interface RawExtractedDocument {
  blocks: RawDocBlock[];
  allImages: EmbeddedImageAsset[];
  warnings: string[];
}

interface NumberingLevelDef {
  numFmt: string;
  lvlText: string;
  start: number;
}

const CHINESE_NUMS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十'];

function toRoman(num: number): string {
  const vals: [number, string][] = [
    [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'],
    [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i'],
  ];
  let n = Math.max(1, Math.min(399, num));
  let res = '';
  for (const [v, s] of vals) {
    while (n >= v) {
      res += s;
      n -= v;
    }
  }
  return res;
}

function formatNumberingValue(val: number, fmt: string): string {
  switch (fmt) {
    case 'lowerLetter': {
      const code = ((Math.max(1, val) - 1) % 26) + 97;
      return String.fromCharCode(code);
    }
    case 'upperLetter': {
      const code = ((Math.max(1, val) - 1) % 26) + 65;
      return String.fromCharCode(code);
    }
    case 'lowerRoman':
      return toRoman(val);
    case 'upperRoman':
      return toRoman(val).toUpperCase();
    case 'chineseCounting':
    case 'chineseCountingThousand':
    case 'ideographTraditional':
    case 'taiwaneseCounting':
      return CHINESE_NUMS[val] ?? String(val);
    case 'bullet':
      return '•';
    default:
      return String(val);
  }
}

function parseNumberingDefinitions(numberingXml: string): Map<string, Map<number, NumberingLevelDef>> {
  const tree = parseXmlTree(numberingXml);
  const abstractMap = new Map<string, Map<number, NumberingLevelDef>>();
  const numToAbstract = new Map<string, string>();

  for (const abs of findAllByLocal(tree, 'abstractNum')) {
    const absId = getAttrByLocal(abs, 'abstractNumId');
    if (!absId) continue;
    const levels = new Map<number, NumberingLevelDef>();
    for (const lvl of abs.children.filter((c) => c.localName === 'lvl')) {
      const ilvl = parseInt(getAttrByLocal(lvl, 'ilvl') ?? '0', 10);
      const startNode = findFirstByLocal(lvl, 'start');
      const fmtNode = findFirstByLocal(lvl, 'numFmt');
      const txtNode = findFirstByLocal(lvl, 'lvlText');
      levels.set(ilvl, {
        start: parseInt(startNode ? getAttrByLocal(startNode, 'val') ?? '1' : '1', 10) || 1,
        numFmt: fmtNode ? getAttrByLocal(fmtNode, 'val') ?? 'decimal' : 'decimal',
        lvlText: txtNode ? getAttrByLocal(txtNode, 'val') ?? '%1.' : '%1.',
      });
    }
    abstractMap.set(absId, levels);
  }

  for (const numNode of findAllByLocal(tree, 'num')) {
    const numId = getAttrByLocal(numNode, 'numId');
    const absRef = findFirstByLocal(numNode, 'abstractNumId');
    const absId = absRef ? getAttrByLocal(absRef, 'val') : undefined;
    if (numId && absId) {
      numToAbstract.set(numId, absId);
    }
  }

  const finalMap = new Map<string, Map<number, NumberingLevelDef>>();
  for (const [numId, absId] of numToAbstract.entries()) {
    const def = abstractMap.get(absId);
    if (def) finalMap.set(numId, def);
  }
  return finalMap;
}

// Convert Office Math Markup Language (OMML <m:oMath>) to structural math string
export function convertOmmlNodeToMathText(node: SimpleXmlNode): string {
  switch (node.localName) {
    case 'oMathPara':
    case 'oMath':
    case 'e':
      return node.children.map(convertOmmlNodeToMathText).join('');
    case 'r': {
      // Math run
      return node.children
        .filter((c) => c.localName === 't')
        .map(collectText)
        .join('');
    }
    case 't':
      return collectText(node);
    case 'f': {
      // Fraction
      const numNode = node.children.find((c) => c.localName === 'num');
      const denNode = node.children.find((c) => c.localName === 'den');
      const num = numNode ? convertOmmlNodeToMathText(numNode) : '';
      const den = denNode ? convertOmmlNodeToMathText(denNode) : '';
      return `(${num})/(${den})`;
    }
    case 'sSup': {
      const eNode = node.children.find((c) => c.localName === 'e');
      const supNode = node.children.find((c) => c.localName === 'sup');
      return `${eNode ? convertOmmlNodeToMathText(eNode) : ''}^(${supNode ? convertOmmlNodeToMathText(supNode) : ''})`;
    }
    case 'sSub': {
      const eNode = node.children.find((c) => c.localName === 'e');
      const subNode = node.children.find((c) => c.localName === 'sub');
      return `${eNode ? convertOmmlNodeToMathText(eNode) : ''}_(${subNode ? convertOmmlNodeToMathText(subNode) : ''})`;
    }
    case 'sSubSup': {
      const eNode = node.children.find((c) => c.localName === 'e');
      const subNode = node.children.find((c) => c.localName === 'sub');
      const supNode = node.children.find((c) => c.localName === 'sup');
      return `${eNode ? convertOmmlNodeToMathText(eNode) : ''}_(${subNode ? convertOmmlNodeToMathText(subNode) : ''})^(${supNode ? convertOmmlNodeToMathText(supNode) : ''})`;
    }
    case 'rad': {
      const degNode = node.children.find((c) => c.localName === 'deg');
      const eNode = node.children.find((c) => c.localName === 'e');
      const deg = degNode ? convertOmmlNodeToMathText(degNode).trim() : '';
      const inner = eNode ? convertOmmlNodeToMathText(eNode) : '';
      return deg ? `√[${deg}](${inner})` : `√(${inner})`;
    }
    case 'd': {
      // Delimiters e.g. parentheses, brackets, |x|
      const dPr = node.children.find((c) => c.localName === 'dPr');
      const begNode = dPr ? findFirstByLocal(dPr, 'begChr') : undefined;
      const endNode = dPr ? findFirstByLocal(dPr, 'endChr') : undefined;
      const beg = (begNode ? getAttrByLocal(begNode, 'val') : undefined) ?? '(';
      const end = (endNode ? getAttrByLocal(endNode, 'val') : undefined) ?? ')';
      const inner = node.children
        .filter((c) => c.localName === 'e')
        .map(convertOmmlNodeToMathText)
        .join(', ');
      return `${beg}${inner}${end}`;
    }
    case 'func': {
      const fNameNode = node.children.find((c) => c.localName === 'fName');
      const eNode = node.children.find((c) => c.localName === 'e');
      return `${fNameNode ? convertOmmlNodeToMathText(fNameNode).trim() : ''}(${eNode ? convertOmmlNodeToMathText(eNode) : ''})`;
    }
    case 'nary': {
      const pr = node.children.find((c) => c.localName === 'naryPr');
      const chrNode = pr ? findFirstByLocal(pr, 'chr') : undefined;
      const chr = (chrNode ? getAttrByLocal(chrNode, 'val') : undefined) ?? '∑';
      const subNode = node.children.find((c) => c.localName === 'sub');
      const supNode = node.children.find((c) => c.localName === 'sup');
      const eNode = node.children.find((c) => c.localName === 'e');
      return `${chr}_(${subNode ? convertOmmlNodeToMathText(subNode) : ''})^(${supNode ? convertOmmlNodeToMathText(supNode) : ''})(${eNode ? convertOmmlNodeToMathText(eNode) : ''})`;
    }
    case 'eqArr':
      return node.children
        .filter((c) => c.localName === 'e')
        .map(convertOmmlNodeToMathText)
        .join(' ; ');
    case 'm': {
      // Matrix
      const rows = node.children
        .filter((c) => c.localName === 'mr')
        .map((mr) =>
          mr.children
            .filter((c) => c.localName === 'e')
            .map(convertOmmlNodeToMathText)
            .join(', ')
        );
      return `[${rows.join(' ; ')}]`;
    }
    case 'rPr':
    case 'ctrlPr':
    case 'fPr':
    case 'radPr':
    case 'sSupPr':
    case 'sSubPr':
    case 'dPr':
    case 'mPr':
      return '';
    default:
      return node.children.map(convertOmmlNodeToMathText).join('');
  }
}

export async function extractDocxDocument(
  arrayBuffer: ArrayBuffer,
  paperId: string
): Promise<RawExtractedDocument> {
  const warnings: string[] = [];
  const zip = await JSZip.loadAsync(arrayBuffer);

  const docXmlFile = zip.file('word/document.xml');
  if (!docXmlFile) {
    throw new Error('無法讀取 Word 文件結構（缺少 word/document.xml），請確認檔案為標準 .docx 格式（非舊版 .doc）。');
  }

  // 1. Parse relationships for embedded media
  const rIdToMediaPath = new Map<string, string>();
  const relsFile = zip.file('word/_rels/document.xml.rels');
  if (relsFile) {
    const relsXml = await relsFile.async('string');
    const relsTree = parseXmlTree(relsXml);
    for (const rel of findAllByLocal(relsTree, 'Relationship')) {
      const id = rel.attrs['Id'];
      const target = rel.attrs['Target'];
      if (id && target && (target.includes('media/') || /\.(png|jpe?g|gif|webp|bmp|svg|emf|wmf)$/i.test(target))) {
        const normalizedTarget = target.startsWith('/')
          ? target.slice(1)
          : target.startsWith('word/')
            ? target
            : `word/${target.replace(/^\.\//, '')}`;
        rIdToMediaPath.set(id, normalizedTarget);
      }
    }
  }

  // Pre-compute image assets once per media path
  const mediaAssetCache = new Map<string, EmbeddedImageAsset>();
  let imgIndex = 0;
  for (const mediaPath of new Set(rIdToMediaPath.values())) {
    const mediaFile = zip.file(mediaPath);
    if (!mediaFile) continue;
    try {
      const bytes = await mediaFile.async('uint8array');
      imgIndex++;
      const shortName = mediaPath.split('/').pop() ?? `image_${imgIndex}`;
      const asset = await computeImageAssetFromBytes(bytes, shortName, `${paperId}_img_${imgIndex}`);
      mediaAssetCache.set(mediaPath, asset);
    } catch {
      warnings.push(`未能解析內嵌圖片：${mediaPath}`);
    }
  }

  // 2. Parse automatic numbering definitions if available
  const numberingFile = zip.file('word/numbering.xml');
  const numberingDefs = numberingFile
    ? parseNumberingDefinitions(await numberingFile.async('string'))
    : new Map<string, Map<number, NumberingLevelDef>>();
  const numberingCounters = new Map<string, Map<number, number>>();

  function nextAutoNumberPrefix(numId: string, ilvl: number): string {
    const levels = numberingDefs.get(numId);
    if (!levels) return '';
    const def = levels.get(ilvl);
    if (!def || def.numFmt === 'bullet') return '';

    let counterMap = numberingCounters.get(numId);
    if (!counterMap) {
      counterMap = new Map<number, number>();
      numberingCounters.set(numId, counterMap);
    }

    const currentVal = (counterMap.get(ilvl) ?? def.start - 1) + 1;
    counterMap.set(ilvl, currentVal);
    // Reset deeper levels under this numId
    for (const k of Array.from(counterMap.keys())) {
      if (k > ilvl) counterMap.delete(k);
    }

    let formatted = def.lvlText || '%1.';
    for (let lvl = 0; lvl <= ilvl; lvl++) {
      const lvlDef = levels.get(lvl);
      const val = counterMap.get(lvl) ?? lvlDef?.start ?? 1;
      const str = formatNumberingValue(val, lvlDef?.numFmt ?? 'decimal');
      formatted = formatted.replace(`%${lvl + 1}`, str);
    }
    return formatted.trim() + ' ';
  }

  // Track image occurrence frequency to automatically mark repeated school crests / headers as decorative
  const shaOccurrenceCount = new Map<string, number>();

  function extractParagraphContent(pNode: SimpleXmlNode): {
    text: string;
    formulas: string[];
    images: EmbeddedImageAsset[];
    indentLevel?: number;
    isBoldHeading?: boolean;
    align?: 'left' | 'center' | 'right' | 'justify';
    fontSizePt?: number;
    isPageBreakBefore?: boolean;
    hasPageBreakInside?: boolean;
    runs: FormattedDocRun[];
  } {
    const formulas: string[] = [];
    const images: EmbeddedImageAsset[] = [];
    const runs: FormattedDocRun[] = [];
    let autoPrefix = '';
    let indentLevel: number | undefined;
    let totalRuns = 0;
    let boldRuns = 0;
    let align: 'left' | 'center' | 'right' | 'justify' | undefined;
    let fontSizePt: number | undefined;
    let isPageBreakBefore = false;
    let hasPageBreakInside = false;

    const pPr = pNode.children.find((c) => c.localName === 'pPr');
    if (pPr) {
      if (findFirstByLocal(pPr, 'pageBreakBefore') || findFirstByLocal(pPr, 'sectPr')) {
        isPageBreakBefore = true;
      }
      const jcNode = findFirstByLocal(pPr, 'jc');
      const jcVal = jcNode ? getAttrByLocal(jcNode, 'val') : undefined;
      if (jcVal === 'center' || jcVal === 'right' || jcVal === 'left' || jcVal === 'both') {
        align = jcVal === 'both' ? 'justify' : jcVal;
      }

      const numPr = findFirstByLocal(pPr, 'numPr');
      if (numPr) {
        const ilvlNode = findFirstByLocal(numPr, 'ilvl');
        const numIdNode = findFirstByLocal(numPr, 'numId');
        const ilvl = parseInt(ilvlNode ? getAttrByLocal(ilvlNode, 'val') ?? '0' : '0', 10) || 0;
        const numId = numIdNode ? getAttrByLocal(numIdNode, 'val') : undefined;
        indentLevel = ilvl;
        if (numId && numId !== '0') {
          autoPrefix = nextAutoNumberPrefix(numId, ilvl);
          if (autoPrefix.trim()) {
            runs.push({ text: autoPrefix });
          }
        }
      }
    }

    const parts: string[] = [];

    function walkInline(node: SimpleXmlNode): void {
      if (node.localName === 'oMath' || node.localName === 'oMathPara') {
        const mathStr = convertOmmlNodeToMathText(node).trim();
        if (mathStr) {
          formulas.push(mathStr);
          parts.push(` ${mathStr} `);
          runs.push({ text: ` ${mathStr} `, isFormula: true, italic: true });
        }
        return;
      }

      if (node.localName === 'blip') {
        const rId = getAttrByLocal(node, 'embed') ?? getAttrByLocal(node, 'link');
        if (rId) {
          const mediaPath = rIdToMediaPath.get(rId);
          const asset = mediaPath ? mediaAssetCache.get(mediaPath) : undefined;
          if (asset) {
            images.push(asset);
            shaOccurrenceCount.set(asset.sha256, (shaOccurrenceCount.get(asset.sha256) ?? 0) + 1);
          }
        }
        return;
      }

      if (node.localName === 'imagedata') {
        const rId = getAttrByLocal(node, 'id');
        if (rId) {
          const mediaPath = rIdToMediaPath.get(rId);
          const asset = mediaPath ? mediaAssetCache.get(mediaPath) : undefined;
          if (asset) {
            images.push(asset);
            shaOccurrenceCount.set(asset.sha256, (shaOccurrenceCount.get(asset.sha256) ?? 0) + 1);
          }
        }
        return;
      }

      if (node.localName === 'r') {
        const rPr = node.children.find((c) => c.localName === 'rPr');
        const hasBold = rPr ? Boolean(findFirstByLocal(rPr, 'b')) : false;
        const hasItalic = rPr ? Boolean(findFirstByLocal(rPr, 'i')) : false;
        const hasUnderline = rPr ? Boolean(findFirstByLocal(rPr, 'u')) : false;
        const szNode = rPr ? findFirstByLocal(rPr, 'sz') : undefined;
        const szHalfPt = szNode ? parseInt(getAttrByLocal(szNode, 'val') ?? '0', 10) : 0;
        if (szHalfPt > 0 && !fontSizePt) {
          fontSizePt = szHalfPt / 2;
        }

        const vertAlignNode = rPr ? findFirstByLocal(rPr, 'vertAlign') : undefined;
        const vertAlign = vertAlignNode ? getAttrByLocal(vertAlignNode, 'val') : undefined;

        let runText = '';
        for (const rc of node.children) {
          if (rc.localName === 't') {
            runText += collectText(rc);
          } else if (rc.localName === 'tab') {
            runText += '\t';
          } else if (rc.localName === 'br' || rc.localName === 'cr') {
            const brType = getAttrByLocal(rc, 'type');
            if (brType === 'page') {
              hasPageBreakInside = true;
            } else {
              runText += '\n';
            }
          } else if (rc.localName !== 'rPr') {
            walkInline(rc);
          }
        }

        if (runText.trim()) {
          totalRuns++;
          if (hasBold) boldRuns++;
        }

        if (vertAlign === 'superscript' && runText.trim()) {
          parts.push(`^(${runText.trim()})`);
          runs.push({ text: runText.trim(), bold: hasBold, italic: hasItalic, underline: hasUnderline, sup: true });
        } else if (vertAlign === 'subscript' && runText.trim()) {
          parts.push(`_(${runText.trim()})`);
          runs.push({ text: runText.trim(), bold: hasBold, italic: hasItalic, underline: hasUnderline, sub: true });
        } else if (runText) {
          parts.push(runText);
          runs.push({ text: runText, bold: hasBold, italic: hasItalic, underline: hasUnderline });
        }
        return;
      }

      if (node.localName === 'pPr') return;
      for (const child of node.children) {
        walkInline(child);
      }
    }

    walkInline(pNode);

    const joined = (autoPrefix + parts.join('')).replace(/[ \u00A0]+/g, ' ').trim();
    const isBoldHeading = totalRuns > 0 && boldRuns === totalRuns && joined.length <= 60;

    return {
      text: joined,
      formulas,
      images,
      indentLevel,
      isBoldHeading,
      align,
      fontSizePt,
      isPageBreakBefore: isPageBreakBefore || hasPageBreakInside,
      hasPageBreakInside,
      runs,
    };
  }

  // 3. Walk document body blocks in order (paragraphs and tables)
  const docXml = await docXmlFile.async('string');
  const docTree = parseXmlTree(docXml);
  const bodyNode = findFirstByLocal(docTree, 'body') ?? docTree;

  const blocks: RawDocBlock[] = [];

  function processTable(tblNode: SimpleXmlNode): void {
    const trNodes = tblNode.children.filter((c) => c.localName === 'tr');
    const tableRows: string[][] = [];
    const tableFormulas: string[] = [];
    const tableImages: EmbeddedImageAsset[] = [];

    // Also inspect whether this table is a 2-column bilingual exam layout table or MC option grid
    const rowCellParagraphs: { text: string; formulas: string[]; images: EmbeddedImageAsset[] }[][][] = [];

    for (const tr of trNodes) {
      const tcNodes = tr.children.filter((c) => c.localName === 'tc');
      const rowTexts: string[] = [];
      const rowDetailed: { text: string; formulas: string[]; images: EmbeddedImageAsset[] }[][] = [];

      for (const tc of tcNodes) {
        const cellPs: { text: string; formulas: string[]; images: EmbeddedImageAsset[] }[] = [];
        for (const child of tc.children) {
          if (child.localName === 'p') {
            const pRes = extractParagraphContent(child);
            if (pRes.text || pRes.images.length > 0 || pRes.formulas.length > 0) {
              cellPs.push(pRes);
              tableFormulas.push(...pRes.formulas);
              tableImages.push(...pRes.images);
            }
          } else if (child.localName === 'tbl') {
            // Nested table inside layout cell
            const nestedRows: string[] = [];
            for (const nTr of child.children.filter((c) => c.localName === 'tr')) {
              const nCells = nTr.children
                .filter((c) => c.localName === 'tc')
                .map((nTc) =>
                  findAllByLocal(nTc, 'p')
                    .map((np) => extractParagraphContent(np).text)
                    .filter(Boolean)
                    .join(' ')
                );
              if (nCells.some(Boolean)) nestedRows.push(nCells.join(' | '));
            }
            if (nestedRows.length > 0) {
              cellPs.push({ text: nestedRows.join('\n'), formulas: [], images: [] });
            }
          }
        }
        rowDetailed.push(cellPs);
        rowTexts.push(cellPs.map((p) => p.text).filter(Boolean).join('\n'));
      }

      if (rowTexts.some(Boolean) || rowDetailed.some((c) => c.some((p) => p.images.length > 0))) {
        tableRows.push(rowTexts);
        rowCellParagraphs.push(rowDetailed);
      }
    }

    if (tableRows.length === 0 && tableImages.length === 0) return;

    // Case A: Detect MC 2x2 or 1x4 option grid table (e.g. "A. xxx | B. xxx" / "C. xxx | D. xxx")
    const flatCells = tableRows.flat().map((c) => c.trim()).filter(Boolean);
    const mcCellCount = flatCells.filter((c) => /^[\(\[]?[A-E][\.\)\]]\s*\S+/i.test(c)).length;
    if (flatCells.length >= 2 && flatCells.length <= 6 && mcCellCount >= 2) {
      for (const cellText of flatCells) {
        blocks.push({
          kind: 'paragraph',
          text: cellText,
          formulas: [],
          images: [],
        });
      }
      if (tableImages.length > 0 && blocks.length > 0) {
        blocks[blocks.length - 1].images.push(...tableImages);
      }
      return;
    }

    // Case B: Detect 2-column Bilingual Layout Table (Chinese on one side, English on the other, starting with question numbers)
    const twoColQuestionRows = tableRows.filter(
      (r) =>
        r.length === 2 &&
        (/^\s*(?:Q(?:uestion)?\s*)?\d+[\.\)\s]/i.test(r[0]) ||
          /^\s*(?:Q(?:uestion)?\s*)?\d+[\.\)\s]/i.test(r[1]) ||
          /^\s*\([a-z]\)/i.test(r[0]))
    );
    if (tableRows.length >= 1 && twoColQuestionRows.length >= Math.ceil(tableRows.length * 0.5)) {
      for (let rIdx = 0; rIdx < rowCellParagraphs.length; rIdx++) {
        const rowCells = rowCellParagraphs[rIdx];
        const combinedText = tableRows[rIdx].filter(Boolean).join('\n');
        const rowImgs = rowCells.flatMap((c) => c.flatMap((p) => p.images));
        const rowForms = rowCells.flatMap((c) => c.flatMap((p) => p.formulas));
        blocks.push({
          kind: 'paragraph',
          text: combinedText,
          formulas: rowForms,
          images: rowImgs,
        });
      }
      return;
    }

    // Case C: Standard Data / Source / Structured Table
    const flattened = tableRows.map((r) => r.join(' | ')).join('\n');
    blocks.push({
      kind: 'table',
      text: flattened,
      formulas: tableFormulas,
      images: tableImages,
      tableRows,
    });
  }

  for (const child of bodyNode.children) {
    if (child.localName === 'p') {
      const pRes = extractParagraphContent(child);
      if (pRes.text || pRes.images.length > 0 || pRes.formulas.length > 0 || pRes.isPageBreakBefore) {
        blocks.push({
          kind: 'paragraph',
          text: pRes.text,
          formulas: pRes.formulas,
          images: pRes.images,
          indentLevel: pRes.indentLevel,
          isBoldHeading: pRes.isBoldHeading,
          align: pRes.align,
          fontSizePt: pRes.fontSizePt,
          isPageBreakBefore: pRes.isPageBreakBefore,
          runs: pRes.runs,
        });
      }
    } else if (child.localName === 'tbl') {
      processTable(child);
    } else if (child.localName === 'sdt') {
      // Structured document tags (content controls)
      const sdtContent = findFirstByLocal(child, 'sdtContent');
      if (sdtContent) {
        for (const sc of sdtContent.children) {
          if (sc.localName === 'p') {
            const pRes = extractParagraphContent(sc);
            if (pRes.text || pRes.images.length > 0) {
              blocks.push({
                kind: 'paragraph',
                text: pRes.text,
                formulas: pRes.formulas,
                images: pRes.images,
                indentLevel: pRes.indentLevel,
                isBoldHeading: pRes.isBoldHeading,
                align: pRes.align,
                fontSizePt: pRes.fontSizePt,
                isPageBreakBefore: pRes.isPageBreakBefore,
                runs: pRes.runs,
              });
            }
          } else if (sc.localName === 'tbl') {
            processTable(sc);
          }
        }
      }
    }
  }

  // Mark repeated decorative images (e.g. school crest appearing >= 4 times across headers/pages)
  for (const asset of mediaAssetCache.values()) {
    if ((shaOccurrenceCount.get(asset.sha256) ?? 0) >= 4) {
      asset.isDecorative = true;
    }
  }

  return {
    blocks,
    allImages: Array.from(mediaAssetCache.values()),
    warnings,
  };
}
