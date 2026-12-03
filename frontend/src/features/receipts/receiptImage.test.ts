import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  RECEIPT_MAX_EDGE,
  canCompressReceipt,
  compressReceiptImage,
  fitWithin,
  jpegName,
} from './receiptImage';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('fitWithin', () => {
  it('keeps a small image as it is', () => {
    expect(fitWithin(1200, 800, RECEIPT_MAX_EDGE)).toEqual({ width: 1200, height: 800 });
  });

  it('scales the longest side down and keeps the proportions', () => {
    expect(fitWithin(4000, 3000, 2000)).toEqual({ width: 2000, height: 1500 });
    expect(fitWithin(3000, 6000, 2000)).toEqual({ width: 1000, height: 2000 });
  });
});

describe('jpegName', () => {
  it('swaps the extension', () => {
    expect(jpegName('receipt.png')).toBe('receipt.jpg');
    expect(jpegName('IMG.2024.JPEG')).toBe('IMG.2024.jpg');
    expect(jpegName('photo')).toBe('photo.jpg');
  });
});

describe('compressReceiptImage', () => {
  const png = new File([new Uint8Array(10)], 'a.png', { type: 'image/png' });
  const heic = new File([new Uint8Array(10)], 'a.heic', { type: 'image/heic' });

  it('does not touch HEIC photos', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn());
    expect(canCompressReceipt(heic)).toBe(false);
    expect(await compressReceiptImage(heic)).toBe(heic);
  });

  it('hands back the original when the browser cannot decode it', async () => {
    vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('bad image')));
    expect(await compressReceiptImage(png)).toBe(png);
  });

  it('returns a smaller JPEG when shrinking helps', async () => {
    const big = new File([new Uint8Array(5000)], 'big.png', { type: 'image/png' });
    vi.stubGlobal('createImageBitmap', () =>
      Promise.resolve({ width: 4000, height: 3000, close: () => undefined }),
    );
    const context = { fillStyle: '', fillRect: vi.fn(), drawImage: vi.fn() };
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => context,
      toBlob: (done: (blob: Blob) => void) => done(new Blob([new Uint8Array(100)])),
    };
    vi.spyOn(document, 'createElement').mockReturnValue(canvas as unknown as HTMLElement);

    const result = await compressReceiptImage(big);

    expect(result.name).toBe('big.jpg');
    expect(result.type).toBe('image/jpeg');
    expect(result.size).toBe(100);
    expect(canvas.width).toBe(2000);
    expect(canvas.height).toBe(1500);
  });

  it('keeps the original when the copy is not smaller', async () => {
    vi.stubGlobal('createImageBitmap', () =>
      Promise.resolve({ width: 100, height: 100, close: () => undefined }),
    );
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({ fillStyle: '', fillRect: vi.fn(), drawImage: vi.fn() }),
      toBlob: (done: (blob: Blob) => void) => done(new Blob([new Uint8Array(50)])),
    };
    vi.spyOn(document, 'createElement').mockReturnValue(canvas as unknown as HTMLElement);
    expect(await compressReceiptImage(png)).toBe(png);
  });
});
