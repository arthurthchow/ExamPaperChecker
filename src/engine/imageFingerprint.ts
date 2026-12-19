import type { EmbeddedImageAsset } from '../types';

// Pure-JS SHA-256 implementation (works in https://, http://, file:///, UNC network shares, and Vitest)
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(n: number, x: number): number {
  return (x >>> n) | (x << (32 - n));
}

export function sha256Hex(data: Uint8Array): string {
  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const bitLen = data.length * 8;
  const padLen = ((data.length + 9 + 63) & ~63);
  const padded = new Uint8Array(padLen);
  padded.set(data);
  padded[data.length] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(padLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(padLen - 4, bitLen >>> 0, false);

  const w = new Uint32Array(64);

  for (let offset = 0; offset < padLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(7, w[i - 15]) ^ rotr(18, w[i - 15]) ^ (w[i - 15] >>> 3);
      const s1 = rotr(17, w[i - 2]) ^ rotr(19, w[i - 2]) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((v) => v.toString(16).padStart(8, '0'))
    .join('');
}

export function guessMimeType(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  return 'application/octet-stream';
}

export function computeDHashFromRgba(
  rgba: Uint8ClampedArray | Uint8Array,
  width = 9,
  height = 8
): string {
  // Expects 9x8 RGBA buffer -> produces 64-bit difference hash (16 hex chars)
  const gray = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const r = rgba[i * 4];
    const g = rgba[i * 4 + 1];
    const b = rgba[i * 4 + 2];
    const a = rgba[i * 4 + 3] / 255;
    // Composite over white background so transparent PNG diagrams match white-background screenshots
    const cr = r * a + 255 * (1 - a);
    const cg = g * a + 255 * (1 - a);
    const cb = b * a + 255 * (1 - a);
    gray[i] = 0.299 * cr + 0.587 * cg + 0.114 * cb;
  }

  let bits = '';
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width - 1; x++) {
      const left = gray[y * width + x];
      const right = gray[y * width + x + 1];
      bits += left > right + 1.5 ? '1' : '0';
    }
  }

  let hex = '';
  for (let i = 0; i < 64; i += 4) {
    hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  }
  return hex;
}

export async function computeImageAssetFromBytes(
  bytes: Uint8Array,
  fileName: string,
  id: string
): Promise<EmbeddedImageAsset> {
  const sha256 = sha256Hex(bytes);
  const mimeType = guessMimeType(fileName);

  // In non-DOM environments (e.g. Vitest) or non-renderable formats (.emf/.wmf), return deterministic byte hash fallback
  if (
    typeof document === 'undefined' ||
    typeof Image === 'undefined' ||
    mimeType === 'application/octet-stream'
  ) {
    return {
      id,
      name: fileName,
      sha256,
      dHash: `byte:${sha256.slice(0, 16)}`,
      width: 0,
      height: 0,
      isDecorative: bytes.length < 450,
    };
  }

  try {
    const blob = new Blob([bytes], { type: mimeType });
    const objectUrl = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image decode failed'));
        el.src = objectUrl;
      });

      const natW = img.naturalWidth || img.width || 0;
      const natH = img.naturalHeight || img.height || 0;

      // 1. 9x8 grayscale canvas for 64-bit dHash
      const hashCanvas = document.createElement('canvas');
      hashCanvas.width = 9;
      hashCanvas.height = 8;
      const hCtx = hashCanvas.getContext('2d');
      let dHash = `byte:${sha256.slice(0, 16)}`;
      if (hCtx && natW > 0 && natH > 0) {
        hCtx.fillStyle = '#ffffff';
        hCtx.fillRect(0, 0, 9, 8);
        hCtx.drawImage(img, 0, 0, 9, 8);
        const imgData = hCtx.getImageData(0, 0, 9, 8);
        dHash = computeDHashFromRgba(imgData.data, 9, 8);
      }

      // 2. Compact thumbnail (max 180px) for visual side-by-side audit & lightweight JSON bank storage
      let thumbnailDataUrl: string | undefined;
      if (natW >= 40 && natH >= 40) {
        const scale = Math.min(1, 180 / Math.max(natW, natH));
        const tw = Math.max(1, Math.round(natW * scale));
        const th = Math.max(1, Math.round(natH * scale));
        const thumbCanvas = document.createElement('canvas');
        thumbCanvas.width = tw;
        thumbCanvas.height = th;
        const tCtx = thumbCanvas.getContext('2d');
        if (tCtx) {
          tCtx.fillStyle = '#ffffff';
          tCtx.fillRect(0, 0, tw, th);
          tCtx.drawImage(img, 0, 0, tw, th);
          thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.76);
        }
      }

      const isDecorative = (natW > 0 && natW < 46 && natH > 0 && natH < 46) || bytes.length < 400;

      return {
        id,
        name: fileName,
        sha256,
        dHash,
        width: natW,
        height: natH,
        thumbnailDataUrl,
        isDecorative,
      };
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return {
      id,
      name: fileName,
      sha256,
      dHash: `byte:${sha256.slice(0, 16)}`,
      width: 0,
      height: 0,
      isDecorative: bytes.length < 450,
    };
  }
}

const POPCOUNT_NIBBLE = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4];

export function hammingDistanceHex64(a: string, b: string): number {
  if (a.length !== 16 || b.length !== 16) return 64;
  let dist = 0;
  for (let i = 0; i < 16; i++) {
    const na = parseInt(a[i], 16);
    const nb = parseInt(b[i], 16);
    if (Number.isNaN(na) || Number.isNaN(nb)) return 64;
    dist += POPCOUNT_NIBBLE[na ^ nb];
  }
  return dist;
}

function countNonZeroBitsHex(hex: string): number {
  let bits = 0;
  for (let i = 0; i < hex.length; i++) {
    const n = parseInt(hex[i], 16);
    if (!Number.isNaN(n)) bits += POPCOUNT_NIBBLE[n];
  }
  return bits;
}

export function compareImageAssets(a: EmbeddedImageAsset, b: EmbeddedImageAsset): number {
  if (a.isDecorative || b.isDecorative) return 0;
  if (a.sha256 && a.sha256 === b.sha256) return 1.0;

  if (a.dHash.startsWith('byte:') || b.dHash.startsWith('byte:')) {
    return a.dHash === b.dHash ? 1.0 : 0;
  }

  // Guard against solid-color / nearly blank rectangular boxes false-matching each other
  if (countNonZeroBitsHex(a.dHash) < 4 || countNonZeroBitsHex(b.dHash) < 4) {
    return 0;
  }

  // Aspect ratio guard (allow cropping/padding tolerance up to 35%)
  if (a.width > 0 && a.height > 0 && b.width > 0 && b.height > 0) {
    const ratioA = a.width / a.height;
    const ratioB = b.width / b.height;
    const relDiff = Math.abs(ratioA - ratioB) / Math.max(ratioA, ratioB);
    if (relDiff > 0.38) return 0;
  }

  const dist = hammingDistanceHex64(a.dHash, b.dHash);
  return Math.max(0, 1 - dist / 64);
}
