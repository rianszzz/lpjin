/**
 * Kompresi sisi klien (DR-FILE-03: max 1600px, JPEG quality 0.82)
 * + deteksi kualitas foto (DR-FILE-04: resolusi < 600px atau Laplacian variance < 80.0).
 * Peringatan kualitas tidak memblokir unggahan.
 */
export interface ProcessedReceiptFile {
  file: File;
  previewUrl: string;
  width: number;
  height: number;
  laplacianVariance: number | null;
  warning: string | null;
}

const MAX_EDGE = 1600;
const JPEG_QUALITY = 0.82;
const LOW_RES_THRESHOLD = 600;
const BLUR_VARIANCE_THRESHOLD = 80.0;

export async function processReceiptFile(input: File): Promise<ProcessedReceiptFile> {
  if (input.type === 'application/pdf') {
    return {
      file: input,
      previewUrl: URL.createObjectURL(input),
      width: 0,
      height: 0,
      laplacianVariance: null,
      warning: null,
    };
  }

  const img = await loadImage(input);
  const origW = img.naturalWidth;
  const origH = img.naturalHeight;

  const warnings: string[] = [];
  if (Math.max(origW, origH) < LOW_RES_THRESHOLD) {
    warnings.push('Resolusi foto rendah (< 600px)');
  }

  // Hitung target ukuran kompresi (max 1600px)
  let targetW = origW;
  let targetH = origH;
  if (Math.max(origW, origH) > MAX_EDGE) {
    const ratio = MAX_EDGE / Math.max(origW, origH);
    targetW = Math.round(origW * ratio);
    targetH = Math.round(origH * ratio);
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      file: input,
      previewUrl: URL.createObjectURL(input),
      width: origW,
      height: origH,
      laplacianVariance: null,
      warning: warnings.join('; ') || null,
    };
  }
  ctx.drawImage(img, 0, 0, targetW, targetH);

  // Hitung Laplacian variance pada sample canvas max 320px agar cepat di mobile
  const variance = computeLaplacianVariance(img);
  if (variance < BLUR_VARIANCE_THRESHOLD) {
    warnings.push('Foto berpotensi buram, periksa ulang angka setelah ekstraksi');
  }

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/jpeg', JPEG_QUALITY),
  );
  const compressed = blob
    ? new File([blob], input.name.replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg' })
    : input;

  return {
    file: compressed,
    previewUrl: URL.createObjectURL(compressed),
    width: targetW,
    height: targetH,
    laplacianVariance: Math.round(variance * 10) / 10,
    warning: warnings.length > 0 ? warnings.join(' • ') : null,
  };
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

function computeLaplacianVariance(img: HTMLImageElement): number {
  const sampleMax = 320;
  const scale = Math.min(1, sampleMax / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(8, Math.round(img.naturalWidth * scale));
  const h = Math.max(8, Math.round(img.naturalHeight * scale));

  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return 100;
  ctx.drawImage(img, 0, 0, w, h);

  const pixels = ctx.getImageData(0, 0, w, h).data;
  const gray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    gray[i] = 0.299 * pixels[o] + 0.587 * pixels[o + 1] + 0.114 * pixels[o + 2];
  }

  let sum = 0;
  let sumSq = 0;
  let count = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const lap =
        gray[idx - w] +
        gray[idx + w] +
        gray[idx - 1] +
        gray[idx + 1] -
        4 * gray[idx];
      sum += lap;
      sumSq += lap * lap;
      count++;
    }
  }
  if (count === 0) return 100;
  const mean = sum / count;
  return sumSq / count - mean * mean;
}
