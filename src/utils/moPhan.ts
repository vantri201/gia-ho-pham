// Lệnh 024 (anh Hán 15/12): Mộ phần chỉ cần tối đa 2 ảnh, mỗi ảnh một nhãn
// riêng: "Ảnh mộ" và "Ảnh bia mộ", kèm link Google Maps. Nhãn lưu ở cột
// caption của member_media (không cần SQL mới). Ảnh cũ (gói 013 cho tối đa 3
// ảnh, chú thích tự do) được xếp vào ô còn trống theo thứ tự tải; ảnh dư
// hiện riêng để Admin gỡ.
import type { MemberMedia } from '../types/genealogy';

export type GraveSlotKey = 'mo' | 'bia';

export const GRAVE_SLOTS: ReadonlyArray<{ key: GraveSlotKey; label: string; goiY: string }> = [
  { key: 'mo', label: 'Ảnh mộ', goiY: 'Chụp cả ngôi mộ và lối đi vào.' },
  { key: 'bia', label: 'Ảnh bia mộ', goiY: 'Chụp thẳng, rõ chữ trên bia.' },
];

export const MAX_GRAVE_PHOTOS = GRAVE_SLOTS.length;

export function graveSlotLabel(key: GraveSlotKey): string {
  return GRAVE_SLOTS.find((s) => s.key === key)?.label ?? '';
}

function bo_dau(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

/** Nhãn của một chú thích: "Ảnh bia mộ"/có chữ "bia" → bia; "Ảnh mộ" → mộ. */
export function slotFromCaption(caption: string): GraveSlotKey | null {
  const c = bo_dau(caption || '');
  if (!c) return null;
  if (/\bbia\b/.test(c)) return 'bia';
  if (c === 'anh mo') return 'mo';
  return null;
}

export interface GraveSlotsResult {
  slots: Record<GraveSlotKey, MemberMedia | null>;
  /** Ảnh vượt quá 2 ô (dữ liệu cũ). Chỉ Admin thấy nút gỡ. */
  extra: MemberMedia[];
}

/**
 * Lệnh 027: thêm/cập nhật ảnh vào danh sách theo id, không bao giờ để 2 bản
 * cùng id. Trước đây sau khi tải, app thêm ảnh vào danh sách, đồng thời kênh
 * cập nhật trực tiếp (realtime) của Supabase cũng thêm đúng ảnh đó, nên một
 * ảnh nằm 2 lần và ô "Ảnh bia mộ" còn trống nhận luôn bản thứ hai.
 */
export function upsertMediaById(prev: MemberMedia[], items: MemberMedia[]): MemberMedia[] {
  const next = prev.slice();
  for (const it of items) {
    const idx = next.findIndex((x) => x.id === it.id);
    if (idx === -1) next.push(it);
    else next[idx] = it;
  }
  return next;
}

/** Bỏ bản trùng: cùng id, hoặc cùng đường dẫn ảnh (khác chữ ký tạm sau dấu ?). */
function uniquePhotos(photos: MemberMedia[]): MemberMedia[] {
  const seenId = new Set<string>();
  const seenUrl = new Set<string>();
  const out: MemberMedia[] = [];
  for (const p of photos) {
    const u = String(p.url ?? '').split('?')[0];
    if (seenId.has(p.id) || (u && seenUrl.has(u))) continue;
    seenId.add(p.id);
    if (u) seenUrl.add(u);
    out.push(p);
  }
  return out;
}

/** Xếp ảnh mộ vào 2 ô: theo nhãn trước, rồi ảnh không nhãn vào ô trống theo thứ tự tải.
 *  Lệnh 027: ảnh ĐÃ CÓ nhãn chỉ vào đúng ô của nhãn đó, không nhảy sang ô kia.
 *  Lệnh 028: cùng nhãn có nhiều ảnh thì ảnh MỚI NHẤT nằm trong ô (đó là ảnh
 *  vừa thay); ảnh cũ hơn là ảnh dư cho Admin gỡ. Một ảnh không bao giờ ở 2 ô. */
export function assignGraveSlots(photos: MemberMedia[]): GraveSlotsResult {
  const sorted = uniquePhotos(photos).sort((a, b) => String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')));
  const slots: Record<GraveSlotKey, MemberMedia | null> = { mo: null, bia: null };
  const rest: MemberMedia[] = [];
  const extra: MemberMedia[] = [];
  // Ảnh có nhãn: duyệt từ mới đến cũ, ảnh mới nhất của mỗi nhãn giữ ô.
  for (const p of sorted.slice().reverse()) {
    const k = slotFromCaption(p.caption ?? '');
    if (!k) continue;
    if (!slots[k]) slots[k] = p;
    else extra.push(p); // ảnh cũ đã được thay, hoặc trùng nhãn
  }
  for (const p of sorted) {
    if (!slotFromCaption(p.caption ?? '')) rest.push(p);
  }
  for (const p of rest) {
    const free = GRAVE_SLOTS.find((s) => !slots[s.key]);
    if (free) slots[free.key] = p;
    else extra.push(p);
  }
  extra.sort((a, b) => String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')));
  return { slots, extra };
}

/** Số ảnh mộ thật của một người (đã bỏ bản trùng). Máy chủ cho tối đa 3. */
export function graveRealCount(photos: MemberMedia[]): number {
  return uniquePhotos(photos).length;
}

/** Máy chủ (RPC add_grave_photo, gói 013) chặn khi một người đã có 3 ảnh mộ. */
export const SERVER_MAX_GRAVE_ROWS = 3;

/** Lệnh 031: ảnh đang chờ Admin duyệt xóa (thành viên đã bấm xóa). */
export function isChoXoa(p: MemberMedia | null | undefined): boolean {
  return Boolean(p && String(p.xoa_de_xuat_boi ?? '').trim());
}

/** Lệnh 031: các ảnh mộ / ảnh đại diện đang chờ Admin duyệt xóa, cũ trước. */
export function anhChoXoa(media: MemberMedia[]): MemberMedia[] {
  return media
    .filter((m) => (m.kind === 'mo' || m.kind === 'avatar') && isChoXoa(m))
    .sort((a, b) => String(a.xoa_de_xuat_luc ?? '').localeCompare(String(b.xoa_de_xuat_luc ?? '')));
}

export const CHO_XOA_THONG_BAO = 'Ảnh này đang chờ Admin duyệt xóa. Duyệt xong ô trống thì mới tải ảnh mới được.';

/** Lỗi nếu không thêm được ảnh vào ô này.
 *  Lệnh 028: `replace` = bấm "Thay ảnh" trên ô đã có ảnh.
 *  Lệnh 031: thay ảnh không cần duyệt — ảnh cũ ra khỏi ô ngay (cả Thành viên),
 *  nên không còn chặn theo số ảnh khi thay. Ảnh đang chờ duyệt xóa thì không thay. */
export function graveSlotProblem(photos: MemberMedia[], key: GraveSlotKey, replace = false): string {
  const { slots } = assignGraveSlots(photos);
  if (isChoXoa(slots[key])) return CHO_XOA_THONG_BAO;
  if (replace) return '';
  if (slots[key]) return `Đã có ${graveSlotLabel(key).toLowerCase()}. Bấm "Thay ảnh" để thay.`;
  // Lệnh 028: ô còn trống thì chỉ chặn khi máy chủ không nhận thêm (đã 3 ảnh thật,
  // tính cả ảnh cũ đã được thay). Trước đây ảnh dư làm khóa luôn ô bia còn trống.
  if (graveRealCount(photos) >= SERVER_MAX_GRAVE_ROWS) {
    return 'Mỗi người tối đa 2 ảnh mộ (Ảnh mộ và Ảnh bia mộ). Nhờ Admin gỡ bớt ảnh cũ.';
  }
  return '';
}
