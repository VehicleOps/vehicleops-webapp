/** Cạnh dài tối đa và chất lượng JPEG khi nén ảnh trước khi tải lên (CLAUDE.md Mục 11.9, `[PROPOSED]`). */
export const IMAGE_MAX_EDGE = 1600;
export const IMAGE_QUALITY = 0.8;

const COMPRESSIBLE = new Set(['image/jpeg', 'image/png', 'image/webp']);

/**
 * Thu nhỏ ảnh về cạnh dài tối đa 1600 px và mã hóa JPEG 0,8. Chỉ áp dụng cho ảnh chụp (JPEG, PNG, WebP);
 * mọi trường hợp không nén được (PDF, trình duyệt thiếu canvas, giải mã lỗi) hoặc kết quả không nhỏ hơn thì trả tệp gốc.
 */
export async function compressImage(file: File): Promise<File>;
export async function compressImage(file: Blob): Promise<Blob>;
export async function compressImage(file: Blob): Promise<Blob> {
  if (!COMPRESSIBLE.has(file.type) || typeof createImageBitmap !== 'function') return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, IMAGE_MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close?.();
      return file;
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', IMAGE_QUALITY));
    if (!blob || (scale === 1 && blob.size >= file.size)) return file;
    if (file instanceof File) return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg', lastModified: file.lastModified });
    return blob;
  } catch {
    return file;
  }
}
