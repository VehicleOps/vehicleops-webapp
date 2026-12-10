import { afterEach, describe, expect, it, vi } from 'vitest';
import { compressImage } from './image';

afterEach(() => vi.unstubAllGlobals());

function stubCanvas(bitmap: { width: number; height: number }, out: Blob | null) {
  const canvas = { width: 0, height: 0, getContext: () => ({ drawImage: vi.fn() }), toBlob: (cb: (b: Blob | null) => void) => cb(out) };
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ ...bitmap, close: vi.fn() })));
  vi.spyOn(document, 'createElement').mockReturnValue(canvas as unknown as HTMLElement);
  return canvas;
}

describe('compressImage', () => {
  it('thu nhỏ ảnh lớn về cạnh dài 1600 px, giữ tỷ lệ và đổi sang JPEG', async () => {
    const canvas = stubCanvas({ width: 4000, height: 3000 }, new Blob(['x'], { type: 'image/jpeg' }));
    const input = new File([new Uint8Array(5000)], 'anh-xe.png', { type: 'image/png' });
    const out = await compressImage(input);
    expect(canvas.width).toBe(1600);
    expect(canvas.height).toBe(1200);
    expect(out.type).toBe('image/jpeg');
    expect(out.name).toBe('anh-xe.jpg');
  });

  it('ảnh nhỏ mà bản nén không nhẹ hơn thì giữ nguyên tệp gốc', async () => {
    stubCanvas({ width: 800, height: 600 }, new Blob([new Uint8Array(9000)], { type: 'image/jpeg' }));
    const input = new File([new Uint8Array(5000)], 'nho.jpg', { type: 'image/jpeg' });
    expect(await compressImage(input)).toBe(input);
  });

  it('không đụng vào PDF', async () => {
    const input = new File(['%PDF'], 'giay-to.pdf', { type: 'application/pdf' });
    expect(await compressImage(input)).toBe(input);
  });

  it('giải mã lỗi hoặc thiếu canvas thì trả tệp gốc để vẫn tải lên được', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn(async () => { throw new Error('hỏng'); }));
    const input = new File(['x'], 'hong.jpg', { type: 'image/jpeg' });
    expect(await compressImage(input)).toBe(input);
  });
});
