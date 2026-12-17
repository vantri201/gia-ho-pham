// Lệnh 021: nhận biết điện thoại / máy tính bảng / iOS để cảnh báo khi xuất
// ảnh khổ lớn. Trình duyệt di động (nhất là Safari trên iPhone/iPad) giới hạn
// bộ nhớ canvas, ảnh 120×240 có thể ra trắng hoặc thiếu nét mà không báo lỗi.

export function isIOSDevice(nav: Pick<Navigator, 'userAgent' | 'platform' | 'maxTouchPoints'> = navigator): boolean {
  const ua = nav.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  // iPadOS 13+ báo là Mac; phân biệt bằng màn hình cảm ứng.
  return nav.platform === 'MacIntel' && (nav.maxTouchPoints || 0) > 1;
}

export function isMobileOrIOS(
  nav: Pick<Navigator, 'userAgent' | 'platform' | 'maxTouchPoints'> = navigator,
  viewportWidth: number = typeof window !== 'undefined' ? window.innerWidth : 1280,
): boolean {
  if (isIOSDevice(nav)) return true;
  if (/Android|Mobile|Tablet|Silk|Kindle|Opera Mini|IEMobile/i.test(nav.userAgent || '')) return true;
  return viewportWidth < 768;
}

export const MOBILE_EXPORT_WARNING =
  'Ảnh JPEG nét cao 9600×4800px, dung lượng khoảng 10MB. Máy yếu không vẽ nổi khổ đầy đủ sẽ tự hạ xuống 7200×3600px để vẫn tải được.';
