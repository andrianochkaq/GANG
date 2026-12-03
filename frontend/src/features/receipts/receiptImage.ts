// A phone photo of a receipt is often 4–12 MB. It is shrunk in the browser
// before uploading: the longest side down to RECEIPT_MAX_EDGE (enough to read
// small print) and re-saved as JPEG, one of the types the backend accepts.
export const RECEIPT_MAX_EDGE = 2000;
export const RECEIPT_JPEG_QUALITY = 0.82;

// Types a canvas can decode in every browser. HEIC is left as it is.
const COMPRESSIBLE_TYPES = ['image/jpeg', 'image/png'];

export function fitWithin(
  width: number,
  height: number,
  maxEdge: number,
): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxEdge) return { width, height };
  const scale = maxEdge / longest;
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

export function jpegName(name: string): string {
  const dot = name.lastIndexOf('.');
  return `${dot > 0 ? name.slice(0, dot) : name}.jpg`;
}

export function canCompressReceipt(file: File): boolean {
  return COMPRESSIBLE_TYPES.includes(file.type) && typeof createImageBitmap === 'function';
}

function encodeJpeg(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', RECEIPT_JPEG_QUALITY));
}

// The smaller of the original and the shrunk copy. Any failure (an image the
// browser cannot decode, no canvas) hands back the original untouched.
export async function compressReceiptImage(file: File): Promise<File> {
  if (!canCompressReceipt(file)) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const size = fitWithin(bitmap.width, bitmap.height, RECEIPT_MAX_EDGE);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext('2d');
    if (!context) {
      bitmap.close();
      return file;
    }
    // A PNG with transparency would turn black as JPEG.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, size.width, size.height);
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    bitmap.close();
    const blob = await encodeJpeg(canvas);
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], jpegName(file.name), { type: 'image/jpeg' });
  } catch {
    return file;
  }
}
