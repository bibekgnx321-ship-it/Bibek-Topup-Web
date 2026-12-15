import { Bytes } from 'firebase/firestore';

export const MAX_SCREENSHOT_BYTES = 720 * 1024; // 720 KB safely under Firestore 1 MiB limit
const MAX_DIMENSION = 1280;

export interface CompressedScreenshot {
  bytes: Bytes;
  uint8: Uint8Array;
  sizeBytes: number;
  mimeType: 'image/jpeg';
  previewDataUrl: string;
}

export async function compressPaymentScreenshot(file: File): Promise<CompressedScreenshot> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (PNG, JPG, or WEBP).');
  }

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode the selected image.'));
      el.src = bitmapUrl;
    });

    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;

    if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
      const ratio = Math.min(MAX_DIMENSION / width, MAX_DIMENSION / height);
      width = Math.max(1, Math.round(width * ratio));
      height = Math.max(1, Math.round(height * ratio));
    }

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas compression is unavailable in this browser.');
    }

    const qualities = [0.82, 0.72, 0.62, 0.5, 0.4, 0.3, 0.22];
    let scale = 1;

    for (let attempt = 0; attempt < 3; attempt++) {
      const targetW = Math.max(1, Math.round(width * scale));
      const targetH = Math.max(1, Math.round(height * scale));
      canvas.width = targetW;
      canvas.height = targetH;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);

      for (const q of qualities) {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, 'image/jpeg', q)
        );
        if (!blob) continue;
        if (blob.size <= MAX_SCREENSHOT_BYTES) {
          const buf = await blob.arrayBuffer();
          const uint8 = new Uint8Array(buf);
          const previewDataUrl = await blobToDataUrl(blob);
          return {
            bytes: Bytes.fromUint8Array(uint8),
            uint8,
            sizeBytes: uint8.byteLength,
            mimeType: 'image/jpeg',
            previewDataUrl,
          };
        }
      }
      scale *= 0.75;
    }

    throw new Error(
      'Screenshot could not be compressed under 720 KB. Please crop or select a smaller image.'
    );
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to generate preview'));
    reader.readAsDataURL(blob);
  });
}

export function firestoreBytesToImageUrl(
  raw: unknown,
  mimeType = 'image/jpeg'
): string | null {
  if (!raw) return null;
  try {
    let uint8: Uint8Array | null = null;
    if (raw instanceof Uint8Array) {
      uint8 = raw;
    } else if (typeof (raw as Bytes).toUint8Array === 'function') {
      uint8 = (raw as Bytes).toUint8Array();
    } else if (typeof (raw as Bytes).toBase64 === 'function') {
      return `data:${mimeType};base64,${(raw as Bytes).toBase64()}`;
    } else if (typeof raw === 'string') {
      if (raw.startsWith('data:image/')) return raw;
      return `data:${mimeType};base64,${raw}`;
    }
    if (!uint8 || uint8.byteLength === 0) return null;
    const copy = new Uint8Array(uint8.byteLength);
    copy.set(uint8);
    const blob = new Blob([copy.buffer], { type: mimeType });
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}
