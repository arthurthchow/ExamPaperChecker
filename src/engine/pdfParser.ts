import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerCode from 'pdfjs-dist/build/pdf.worker.min.js?raw';
import type { EmbeddedImageAsset, PdfPageSnapshot } from '../types';
import type { RawDocBlock, RawExtractedDocument } from './docxParser';
import { computeDHashFromRgba, sha256Hex } from './imageFingerprint';

let workerInitialized = false;

function ensureInlinePdfWorker(): void {
  if (workerInitialized) return;
  workerInitialized = true;
  if (typeof window !== 'undefined' && typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
    try {
      const blob = new Blob([pdfWorkerCode], { type: 'text/javascript' });
      pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(blob);
    } catch {
      // Fallback handled in getDocument catch block
    }
  }
}

interface PositionedTextSpan {
  str: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
}

export interface RawPdfExtractedDocument extends RawExtractedDocument {
  pdfPages: PdfPageSnapshot[];
}

const COVER_PAGE_DETECT_RE =
  /(?:考生須知|Instructions?\s+to\s+Candidates?|考試時間|Time\s+allowed|本試卷共|This\s+paper\s+consists\s+of|姓名\s*[:：]|Name\s*[:：]|班別\s*[:：]|Class\s*[:：]|學號|Class\s+No|總分\s*[:：]|Total\s+Marks?|切勿翻閱|Do\s+not\s+turn\s+over|Answer\s+ALL\s+questions|所有題目均須作答)/i;

export async function extractPdfDocument(
  arrayBuffer: ArrayBuffer,
  paperId: string
): Promise<RawPdfExtractedDocument> {
  ensureInlinePdfWorker();
  const warnings: string[] = [];
  const blocks: RawDocBlock[] = [];
  const allImages: EmbeddedImageAsset[] = [];
  const pdfPages: PdfPageSnapshot[] = [];

  const uint8 = new Uint8Array(arrayBuffer);
  let pdfDoc: pdfjsLib.PDFDocumentProxy;

  try {
    pdfDoc = await pdfjsLib.getDocument({
      data: uint8.slice(),
      isEvalSupported: false,
      useSystemFonts: true,
    }).promise;
  } catch {
    // Fallback to main-thread execution if file:// sandbox blocks Blob Workers
    pdfDoc = await pdfjsLib.getDocument({
      data: uint8.slice(),
      disableWorker: true,
      isEvalSupported: false,
      useSystemFonts: true,
    } as unknown as Parameters<typeof pdfjsLib.getDocument>[0]).promise;
  }

  let totalTextChars = 0;
  let globalImgCounter = 0;
  const seenImageHashes = new Map<string, EmbeddedImageAsset>();
  const shaOccurrenceCount = new Map<string, number>();

  for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
    const page = await pdfDoc.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1.5 });
    const baseViewport = page.getViewport({ scale: 1.0 });
    const pageWidth = baseViewport.width || 595;
    const pageHeight = baseViewport.height || 842;

    // Render original PDF page snapshot in browser so Turnitin viewer preserves 100% original layout
    let pageImageDataUrl = '';
    if (typeof document !== 'undefined') {
      try {
        const pageCanvas = document.createElement('canvas');
        pageCanvas.width = Math.round(viewport.width);
        pageCanvas.height = Math.round(viewport.height);
        const pCtx = pageCanvas.getContext('2d');
        if (pCtx) {
          pCtx.fillStyle = '#ffffff';
          pCtx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
          await page.render({ canvasContext: pCtx, viewport }).promise;
          pageImageDataUrl = pageCanvas.toDataURL('image/jpeg', 0.88);
        }
      } catch {
        // Ignore render errors if canvas fails
      }
    }

    const textContent = await page.getTextContent();

    // Extract positioned spans
    const spans: PositionedTextSpan[] = [];
    for (const item of textContent.items) {
      if (!('str' in item)) continue;
      const rawStr = item.str;
      if (!rawStr) continue;
      const tr = item.transform as number[];
      const fontSize = Math.hypot(tr[0], tr[1]) || Math.abs(tr[3]) || 10;
      spans.push({
        str: rawStr,
        x: tr[4],
        y: tr[5],
        width: item.width || rawStr.length * fontSize * 0.5,
        fontSize,
      });
    }

    // Group spans into visual lines by Y coordinate (PDF Y goes bottom-up)
    spans.sort((a, b) => b.y - a.y || a.x - b.x);

    const visualLines: PositionedTextSpan[][] = [];
    for (const sp of spans) {
      let placed = false;
      for (let i = visualLines.length - 1; i >= Math.max(0, visualLines.length - 3); i--) {
        const line = visualLines[i];
        const ref = line[0];
        const tol = Math.max(3.8, Math.max(ref.fontSize, sp.fontSize) * 0.48);
        if (Math.abs(sp.y - ref.y) <= tol) {
          line.push(sp);
          placed = true;
          break;
        }
      }
      if (!placed) {
        visualLines.push([sp]);
      }
    }

    const pageBlocksStartIdx = blocks.length;
    const pageLineTexts: string[] = [];

    for (const line of visualLines) {
      line.sort((a, b) => a.x - b.x);
      // Dominant font size of the line
      const maxFont = Math.max(...line.map((s) => s.fontSize));

      let lineStr = '';
      let prevRight = -Infinity;
      let minX = Infinity;
      let maxX = -Infinity;
      let avgY = 0;

      for (const sp of line) {
        if (!sp.str) continue;
        minX = Math.min(minX, sp.x);
        maxX = Math.max(maxX, sp.x + sp.width);
        avgY += sp.y;
        if (prevRight > -Infinity) {
          const gap = sp.x - prevRight;
          if (gap > maxFont * 2.2) {
            lineStr += '   ';
          } else if (gap > maxFont * 0.24 && !/\s$/.test(lineStr) && !/^\s/.test(sp.str)) {
            // Add space between ASCII tokens if needed
            const lastCh = lineStr[lineStr.length - 1] ?? '';
            const nextCh = sp.str[0] ?? '';
            if (/[A-Za-z0-9.,;:)\]]/.test(lastCh) && /[A-Za-z0-9(\[]/.test(nextCh)) {
              lineStr += ' ';
            }
          }
        }

        // Detect superscripts (e.g. x^2 or 10^8 positioned slightly higher with smaller font)
        const trimmed = sp.str.trim();
        if (
          trimmed.length > 0 &&
          trimmed.length <= 4 &&
          sp.fontSize < maxFont * 0.78 &&
          sp.y - line[0].y > maxFont * 0.18 &&
          /^[0-9+\-nxyabc]+$/i.test(trimmed) &&
          lineStr.length > 0
        ) {
          lineStr += `^(${trimmed})`;
        } else {
          lineStr += sp.str;
        }

        prevRight = Math.max(prevRight, sp.x + sp.width);
      }

      const cleanedLine = lineStr.replace(/\u00A0/g, ' ').trim();
      if (!cleanedLine) continue;

      // Skip standalone page footer numbers like "- 3 -" or "Page 2 of 8" or "第 2 頁"
      if (
        /^[-–—]?\s*\d{1,2}\s*[-–—]?$/.test(cleanedLine) ||
        /^Page\s+\d+\s*(?:of\s*\d+)?$/i.test(cleanedLine) ||
        /^第\s*\d+\s*頁(?:\s*[，,\/]\s*共\s*\d+\s*頁)?$/.test(cleanedLine)
      ) {
        continue;
      }

      totalTextChars += cleanedLine.length;
      pageLineTexts.push(cleanedLine);

      // Compute normalized bounding box in top-left percentage coordinates
      const lineY = avgY / line.length;
      const topPdf = pageHeight - (lineY + maxFont * 0.95);
      const xPct = Math.max(2, Math.min(92, (minX / pageWidth) * 100));
      const yPct = Math.max(1, Math.min(97, (topPdf / pageHeight) * 100));
      const wPct = Math.max(10, Math.min(96 - xPct, ((maxX - minX) / pageWidth) * 100 + 2));
      const hPct = Math.max(1.8, Math.min(8, ((maxFont * 1.45) / pageHeight) * 100));

      blocks.push({
        kind: 'paragraph',
        text: cleanedLine,
        formulas: [],
        images: [],
        pageNum,
        lineBoxes: [{ pageNum, xPct, yPct, wPct, hPct }],
      });
    }

    // Detect whether page 1 is a dedicated Cover Page (has exam instructions/candidate fields and no MC/subquestions)
    const joinedPageText = pageLineTexts.join('\n');
    const isCoverPage =
      pageNum === 1 &&
      pdfDoc.numPages > 1 &&
      COVER_PAGE_DETECT_RE.test(joinedPageText) &&
      !/^\s*A\.\s+/m.test(joinedPageText) &&
      !/^\s*\([a-c]\)\s+/m.test(joinedPageText);

    if (isCoverPage) {
      for (let idx = pageBlocksStartIdx; idx < blocks.length; idx++) {
        blocks[idx].isCoverPage = true;
      }
    }

    pdfPages.push({
      pageNum,
      width: pageWidth,
      height: pageHeight,
      imageDataUrl: pageImageDataUrl,
      isCoverPage,
    });

    // Attempt best-effort extraction of embedded raster figures on this page
    try {
      const opList = await page.getOperatorList();
      const OPS = pdfjsLib.OPS;
      const pageImgAssets: EmbeddedImageAsset[] = [];

      for (let i = 0; i < opList.fnArray.length; i++) {
        if (opList.fnArray[i] === OPS.paintImageXObject) {
          const objId = opList.argsArray[i]?.[0];
          if (typeof objId !== 'string') continue;

          const imgObj = await new Promise<{
            width?: number;
            height?: number;
            data?: Uint8ClampedArray | Uint8Array;
            kind?: number;
          } | null>((resolve) => {
            let settled = false;
            const timer = setTimeout(() => {
              if (!settled) {
                settled = true;
                resolve(null);
              }
            }, 60);
            try {
              page.objs.get(objId, (obj: unknown) => {
                if (!settled) {
                  settled = true;
                  clearTimeout(timer);
                  resolve(obj as { width?: number; height?: number; data?: Uint8ClampedArray | Uint8Array; kind?: number });
                }
              });
            } catch {
              if (!settled) {
                settled = true;
                clearTimeout(timer);
                resolve(null);
              }
            }
          });

          if (!imgObj || !imgObj.data || !imgObj.width || !imgObj.height) continue;
          const w = imgObj.width;
          const h = imgObj.height;
          if (w < 56 || h < 56) continue;

          // Sample bytes for fast SHA-256 identity
          const sampleStep = Math.max(1, Math.floor(imgObj.data.length / 16384));
          const sampled = new Uint8Array(Math.ceil(imgObj.data.length / sampleStep) + 8);
          const dv = new DataView(sampled.buffer);
          dv.setUint32(0, w, false);
          dv.setUint32(4, h, false);
          let ptr = 8;
          for (let k = 0; k < imgObj.data.length && ptr < sampled.length; k += sampleStep) {
            sampled[ptr++] = imgObj.data[k];
          }
          const sha = sha256Hex(sampled);
          shaOccurrenceCount.set(sha, (shaOccurrenceCount.get(sha) ?? 0) + 1);

          let asset = seenImageHashes.get(sha);
          if (!asset) {
            globalImgCounter++;
            let dHash = `byte:${sha.slice(0, 16)}`;
            let thumbnailDataUrl: string | undefined;

            // Render RGBA or RGB bitmap onto offscreen canvas if in browser
            if (typeof document !== 'undefined') {
              const pixelCount = w * h;
              let rgba: Uint8ClampedArray | null = null;
              if (imgObj.data.length === pixelCount * 4) {
                rgba = new Uint8ClampedArray(imgObj.data);
              } else if (imgObj.data.length === pixelCount * 3) {
                rgba = new Uint8ClampedArray(pixelCount * 4);
                for (let p = 0; p < pixelCount; p++) {
                  rgba[p * 4] = imgObj.data[p * 3];
                  rgba[p * 4 + 1] = imgObj.data[p * 3 + 1];
                  rgba[p * 4 + 2] = imgObj.data[p * 3 + 2];
                  rgba[p * 4 + 3] = 255;
                }
              }

              if (rgba) {
                const srcCanvas = document.createElement('canvas');
                srcCanvas.width = w;
                srcCanvas.height = h;
                const sCtx = srcCanvas.getContext('2d');
                if (sCtx) {
                  sCtx.putImageData(new ImageData(rgba, w, h), 0, 0);

                  const hashCanvas = document.createElement('canvas');
                  hashCanvas.width = 9;
                  hashCanvas.height = 8;
                  const hCtx = hashCanvas.getContext('2d');
                  if (hCtx) {
                    hCtx.fillStyle = '#ffffff';
                    hCtx.fillRect(0, 0, 9, 8);
                    hCtx.drawImage(srcCanvas, 0, 0, 9, 8);
                    dHash = computeDHashFromRgba(hCtx.getImageData(0, 0, 9, 8).data, 9, 8);
                  }

                  const scale = Math.min(1, 180 / Math.max(w, h));
                  const tw = Math.max(1, Math.round(w * scale));
                  const th = Math.max(1, Math.round(h * scale));
                  const thumbCanvas = document.createElement('canvas');
                  thumbCanvas.width = tw;
                  thumbCanvas.height = th;
                  const tCtx = thumbCanvas.getContext('2d');
                  if (tCtx) {
                    tCtx.fillStyle = '#ffffff';
                    tCtx.fillRect(0, 0, tw, th);
                    tCtx.drawImage(srcCanvas, 0, 0, tw, th);
                    thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.75);
                  }
                }
              }
            }

            asset = {
              id: `${paperId}_pdfimg_${globalImgCounter}`,
              name: `P${pageNum}_圖表${globalImgCounter}`,
              sha256: sha,
              dHash,
              width: w,
              height: h,
              thumbnailDataUrl,
            };
            seenImageHashes.set(sha, asset);
            allImages.push(asset);
          }
          pageImgAssets.push(asset);
        }
      }

      if (pageImgAssets.length > 0 && blocks.length > pageBlocksStartIdx) {
        blocks[blocks.length - 1].images.push(...pageImgAssets);
      }
    } catch {
      // Ignore image extraction errors on complex PDF XObjects; text extraction stays intact
    }
  }

  for (const asset of allImages) {
    if ((shaOccurrenceCount.get(asset.sha256) ?? 0) >= 4) {
      asset.isDecorative = true;
    }
  }

  if (pdfDoc.numPages > 0 && totalTextChars < 25) {
    warnings.push('此 PDF 未偵測到足夠的可選取文字（可能為純掃描影像檔），建議改用可選取文字的電子版 PDF 或原稿 Word (.docx)。');
  }

  return {
    blocks,
    allImages,
    pdfPages,
    warnings,
  };
}
