import { supabase } from '../lib/supabase';

/**
 * Bản Nâng cấp: nén ảnh phía trình duyệt + tải file lên Supabase Storage
 * bucket riêng tư `gia-pha-media` (link ký hạn 6 giờ). Mọi hàm đều ném lỗi có thông điệp tiếng
 * Việt khi chưa nối Supabase / bucket chưa tồn tại — nơi gọi phải bắt lỗi và
 * suy giảm nhẹ nhàng (ẩn tính năng), không làm crash app.
 */
export const MEDIA_BUCKET = 'gia-pha-media';

/**
 * Thu nhỏ ảnh xuống tối đa `maxSize` px (cạnh dài nhất) và nén JPEG.
 * Ảnh đại diện dùng 512px, ảnh tư liệu dùng 1600px.
 */
export async function compressImage(file: File, maxSize: number, quality = 0.85): Promise<Blob> {
  const bitmap = await loadBitmap(file);
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Trình duyệt không hỗ trợ xử lý ảnh.');
  // Nền trắng cho ảnh PNG trong suốt (JPEG không có kênh alpha).
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  if ('close' in bitmap) bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', quality),
  );
  if (!blob) throw new Error('Không nén được ảnh. Vui lòng thử ảnh khác.');
  return blob;
}

async function loadBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file);
    } catch {
      // Một số định dạng (HEIC trên vài trình duyệt) createImageBitmap không đọc
      // được — thử qua thẻ <img> trước khi báo lỗi.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Không đọc được file ảnh này.'));
      el.src = url;
    });
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function extForBlob(blob: Blob, fallback: string): string {
  const type = blob.type || '';
  if (type.includes('jpeg') || type.includes('jpg')) return 'jpg';
  if (type.includes('png')) return 'png';
  if (type.includes('webp')) return 'webp';
  if (type.includes('webm')) return 'webm';
  if (type.includes('mp4') || type.includes('m4a')) return 'm4a';
  if (type.includes('mpeg') || type.includes('mp3')) return 'mp3';
  if (type.includes('ogg')) return 'ogg';
  if (type.includes('wav')) return 'wav';
  return fallback;
}

/**
 * Tải 1 file (ảnh đã nén / audio) lên bucket riêng tư, trả về đường dẫn file.
 * Ảnh đại diện: `avatars/<memberId>/avatar-<timestamp>-<ngẫu nhiên>.<ext>`
 * — policy Storage chỉ cho Thành viên tải vào thư mục `avatars/`
 * ((storage.foldername(name))[1] = 'avatars'), nên avatar bắt buộc nằm
 * dưới tiền tố này. Ảnh tư liệu/audio (chỉ Admin tải):
 * `<memberId>/<kind>-<timestamp>-<ngẫu nhiên>.<ext>`.
 * Tên file kèm thời gian + ngẫu nhiên để không ghi đè file cũ.
 * Hàm đọc link ký (signedMediaUrl/resolveMediaUrls) nhận đường dẫn thuần
 * nên chạy nguyên với đường dẫn avatar mới.
 */
export async function uploadMediaFile(
  memberId: string,
  kind: 'avatar' | 'photo' | 'audio' | 'mo',
  blob: Blob,
): Promise<string> {
  if (!supabase) throw new Error('Chưa nối Supabase nên chưa tải được file.');
  const ext = extForBlob(blob, kind === 'audio' ? 'webm' : 'jpg');
  const fileName = `${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  // Lệnh 013: ảnh mộ nằm dưới mo/ — policy cho Thành viên tải vào thư mục này.
  const path =
    kind === 'avatar'
      ? `avatars/${memberId}/${fileName}`
      : kind === 'mo'
        ? `mo/${memberId}/${fileName}`
        : `${memberId}/${fileName}`;
  const { error } = await supabase.storage.from(MEDIA_BUCKET).upload(path, blob, {
    contentType: blob.type || (kind === 'audio' ? 'audio/webm' : 'image/jpeg'),
    cacheControl: '31536000',
    upsert: false,
  });
  if (error) {
    throw new Error(
      `Không tải được file lên kho lưu trữ: ${error.message}. ` +
        'Nếu là lần đầu tải ảnh, Admin cần chạy lại supabase/schema.sql để tạo kho ảnh gia-pha-media.',
    );
  }
  // Bucket riêng tư: lưu đường dẫn file vào DB, hiển thị bằng link ký.
  return path;
}

/** Lệnh 013: ảnh mộ nén tới ≤ 200KB (thử giảm cỡ/chất lượng dần). */
export const GRAVE_PHOTO_MAX_BYTES = 200 * 1024;
export async function compressGravePhoto(file: File): Promise<Blob> {
  const tries: [number, number][] = [
    [1280, 0.8],
    [1024, 0.72],
    [900, 0.65],
    [720, 0.6],
    [600, 0.5],
  ];
  let last: Blob | null = null;
  for (const [size, q] of tries) {
    last = await compressImage(file, size, q);
    if (last.size <= GRAVE_PHOTO_MAX_BYTES) return last;
  }
  if (last && last.size <= GRAVE_PHOTO_MAX_BYTES * 1.5) return last;
  throw new Error('Ảnh quá lớn, không nén xuống 200KB được. Hãy chụp lại hoặc chọn ảnh khác.');
}

/** Lấy đường dẫn trong bucket từ URL công khai/link ký/đường dẫn thuần. */
export function storagePathFromUrl(url: string): string | null {
  if (!url) return null;
  if (!url.startsWith('http')) return url;
  for (const kind of ['public', 'sign', 'authenticated']) {
    const marker = `/storage/v1/object/${kind}/${MEDIA_BUCKET}/`;
    const idx = url.indexOf(marker);
    if (idx !== -1) return decodeURIComponent(url.slice(idx + marker.length).split('?')[0]);
  }
  return null;
}

/** Link ký hạn 6 giờ cho 1 file trong bucket riêng tư. */
export async function signedMediaUrl(pathOrUrl: string): Promise<string> {
  const path = storagePathFromUrl(pathOrUrl);
  if (!supabase || !path) return pathOrUrl;
  const { data, error } = await supabase.storage
    .from(MEDIA_BUCKET)
    .createSignedUrl(path, 6 * 60 * 60);
  return error || !data ? pathOrUrl : data.signedUrl;
}

/** Đổi url của nhiều hàng media thành link ký (hạn 6 giờ) để hiển thị. */
export async function resolveMediaUrls<T extends { url: string }>(rows: T[]): Promise<T[]> {
  if (!supabase || rows.length === 0) return rows;
  const paths = rows.map((r) => storagePathFromUrl(r.url));
  const need = paths.filter((x): x is string => Boolean(x));
  if (need.length === 0) return rows;
  const { data, error } = await supabase.storage
    .from(MEDIA_BUCKET)
    .createSignedUrls(need, 6 * 60 * 60);
  if (error || !data) return rows;
  const byPath = new Map(data.map((d) => [d.path, d.signedUrl]));
  return rows.map((r, i) => {
    const signed = paths[i] ? byPath.get(paths[i] as string) : undefined;
    return signed ? { ...r, url: signed } : r;
  });
}

/** Xóa file trong bucket theo đường dẫn/link ký. Lỗi được bỏ qua (best effort). */
export async function deleteMediaFile(url: string): Promise<void> {
  if (!supabase || !url) return;
  const path = storagePathFromUrl(url);
  if (!path) return;
  try {
    await supabase.storage.from(MEDIA_BUCKET).remove([path]);
  } catch {
    // File mồ côi trong bucket không ảnh hưởng app — bỏ qua.
  }
}
