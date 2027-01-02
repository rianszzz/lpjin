import { detectMagicBytes, parseImageDimensions } from "../rules/fileValidator";

export const MAX_DOCX_IMAGE_WIDTH_INCH = 5.5;
export const MAX_DOCX_IMAGE_HEIGHT_INCH = 6.5;

export function computeProportionalInches(
  pxWidth: number,
  pxHeight: number,
): { widthInch: number; heightInch: number } {
  if (pxWidth <= 0 || pxHeight <= 0) {
    throw new Error(`dimensi gambar tidak valid: ${pxWidth}x${pxHeight}`);
  }
  let widthInch = MAX_DOCX_IMAGE_WIDTH_INCH;
  let heightInch = widthInch * (pxHeight / pxWidth);
  if (heightInch > MAX_DOCX_IMAGE_HEIGHT_INCH) {
    const scale = MAX_DOCX_IMAGE_HEIGHT_INCH / heightInch;
    widthInch *= scale;
    heightInch = MAX_DOCX_IMAGE_HEIGHT_INCH;
  }
  return { widthInch, heightInch };
}

export function resizeImageProportional(raw: Uint8Array): { widthInch: number; heightInch: number } {
  const detected = detectMagicBytes(raw);
  if (!detected) throw new Error("format gambar tidak dikenali");
  const dims = parseImageDimensions(raw, detected.mimeType);
  if (!dims) throw new Error("gagal membaca dimensi gambar");
  return computeProportionalInches(dims.width, dims.height);
}
