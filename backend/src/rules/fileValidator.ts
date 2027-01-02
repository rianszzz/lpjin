import { createHash } from "node:crypto";
import { errFileTooLarge, errInvalidFileType } from "../domain/errors";

export const MAX_UPLOAD_FILE_BYTES = 5 * 1024 * 1024; // 5 MB (DR-FILE-02)
export const MAX_BATCH_UPLOAD_FILES = 20;
export const MAX_IMAGE_DIMENSION = 8000; // 8000 x 8000 px anti decompression bomb (SEC-05)

export interface ValidatedFile {
  mimeType: string;
  ext: string;
  sha256: string;
  width: number;
  height: number;
}

export function detectMagicBytes(data: Uint8Array): { mimeType: string; ext: string } | null {
  // JPEG: FF D8 FF
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) {
    return { mimeType: "image/jpeg", ext: ".jpg" };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    data.length >= 8 &&
    data[0] === 0x89 &&
    data[1] === 0x50 &&
    data[2] === 0x4e &&
    data[3] === 0x47 &&
    data[4] === 0x0d &&
    data[5] === 0x0a &&
    data[6] === 0x1a &&
    data[7] === 0x0a
  ) {
    return { mimeType: "image/png", ext: ".png" };
  }
  // WebP: RIFF....WEBP
  if (
    data.length >= 12 &&
    data[0] === 0x52 &&
    data[1] === 0x49 &&
    data[2] === 0x46 &&
    data[3] === 0x46 &&
    data[8] === 0x57 &&
    data[9] === 0x45 &&
    data[10] === 0x42 &&
    data[11] === 0x50
  ) {
    return { mimeType: "image/webp", ext: ".webp" };
  }
  // PDF: %PDF
  if (
    data.length >= 4 &&
    data[0] === 0x25 &&
    data[1] === 0x50 &&
    data[2] === 0x44 &&
    data[3] === 0x46
  ) {
    return { mimeType: "application/pdf", ext: ".pdf" };
  }
  return null;
}

export function parseImageDimensions(
  data: Uint8Array,
  mimeType: string,
): { width: number; height: number } | null {
  if (mimeType === "image/png") {
    // PNG IHDR chunk starts at byte 16 (4 bytes width, 4 bytes height big-endian)
    if (data.length < 24) return null;
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const width = view.getUint32(16, false);
    const height = view.getUint32(20, false);
    return width > 0 && height > 0 ? { width, height } : null;
  }

  if (mimeType === "image/jpeg") {
    let offset = 2;
    while (offset + 9 < data.length) {
      if (data[offset] !== 0xff) {
        offset++;
        continue;
      }
      while (offset < data.length && data[offset] === 0xff) offset++;
      if (offset >= data.length) break;
      const marker = data[offset++];
      // Standalone markers without length
      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
        continue;
      }
      if (offset + 2 > data.length) break;
      const segLen = (data[offset] << 8) | data[offset + 1];
      if (segLen < 2 || offset + segLen > data.length) break;
      // SOF0..SOF15 except DHT(C4), JPG(C8), DAC(CC)
      if (
        marker >= 0xc0 &&
        marker <= 0xcf &&
        marker !== 0xc4 &&
        marker !== 0xc8 &&
        marker !== 0xcc
      ) {
        if (offset + 7 > data.length) break;
        const height = (data[offset + 3] << 8) | data[offset + 4];
        const width = (data[offset + 5] << 8) | data[offset + 6];
        return width > 0 && height > 0 ? { width, height } : null;
      }
      offset += segLen;
    }
    return null;
  }

  if (mimeType === "image/webp") {
    if (data.length < 30) return null;
    const chunk = String.fromCharCode(data[12], data[13], data[14], data[15]);
    if (chunk === "VP8X") {
      const width = 1 + data[24] + (data[25] << 8) + (data[26] << 16);
      const height = 1 + data[27] + (data[28] << 8) + (data[29] << 16);
      return { width, height };
    }
    if (chunk === "VP8 " && data[23] === 0x9d && data[24] === 0x01 && data[25] === 0x2a) {
      const width = data[26] | ((data[27] & 0x3f) << 8);
      const height = data[28] | ((data[29] & 0x3f) << 8);
      return { width, height };
    }
    if (chunk === "VP8L" && data[20] === 0x2f) {
      const bits =
        (data[21] | (data[22] << 8) | (data[23] << 16) | (data[24] << 24)) >>> 0;
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >>> 14) & 0x3fff) + 1;
      return { width, height };
    }
  }
  return null;
}

export function validateReceiptFile(data: Uint8Array): ValidatedFile {
  if (data.length === 0) {
    throw errInvalidFileType("File kosong tidak dapat diunggah.");
  }
  if (data.length > MAX_UPLOAD_FILE_BYTES) {
    throw errFileTooLarge("Ukuran file melebihi batas maksimum 5 MB.");
  }

  const detected = detectMagicBytes(data);
  if (!detected) {
    throw errInvalidFileType("Format file tidak valid. Gunakan JPEG, PNG, WebP, atau PDF.");
  }

  const sha256 = createHash("sha256").update(data).digest("hex");
  let width = 0;
  let height = 0;

  if (detected.mimeType === "image/jpeg" || detected.mimeType === "image/png") {
    const dims = parseImageDimensions(data, detected.mimeType);
    if (!dims) {
      throw errInvalidFileType("Header gambar rusak atau tidak dapat dibaca.");
    }
    if (dims.width > MAX_IMAGE_DIMENSION || dims.height > MAX_IMAGE_DIMENSION) {
      throw errInvalidFileType(
        `Dimensi gambar melebihi batas maksimum ${MAX_IMAGE_DIMENSION}x${MAX_IMAGE_DIMENSION} piksel.`,
      );
    }
    width = dims.width;
    height = dims.height;
  } else if (detected.mimeType === "image/webp") {
    const dims = parseImageDimensions(data, detected.mimeType);
    if (dims) {
      if (dims.width > MAX_IMAGE_DIMENSION || dims.height > MAX_IMAGE_DIMENSION) {
        throw errInvalidFileType(
          `Dimensi gambar WebP melebihi batas maksimum ${MAX_IMAGE_DIMENSION}x${MAX_IMAGE_DIMENSION} piksel.`,
        );
      }
      width = dims.width;
      height = dims.height;
    }
  }

  return { mimeType: detected.mimeType, ext: detected.ext, sha256, width, height };
}

/** Menormalisasi kontak WA ke format 628... (10-15 digit) sesuai DR-FILE-05 / SEC-13. */
export function normalizeWhatsApp(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  let digits = trimmed.replace(/\D/g, "");
  if (digits.startsWith("08")) {
    digits = `62${digits.slice(1)}`;
  }
  if (!digits.startsWith("628") || digits.length < 10 || digits.length > 15) {
    throw new Error(
      "nomor WhatsApp tidak valid: gunakan format Indonesia 08... atau 628... (10-15 digit)",
    );
  }
  return digits;
}
