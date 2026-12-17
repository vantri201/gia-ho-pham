import type { DataWarning, Member } from '../types/genealogy';

const OCR_KEYWORDS = ['MỜ', 'CHƯA CHẮC', 'KIỂM TRA'];

/**
 * Chuẩn viết hoa họ tên: thành viên cập nhật chỉ cần đánh tên thường,
 * app nhận dạng lên phả đồ/bản in thì viết hoa hoàn toàn cả họ và tên.
 * Chuẩn hoá NFC, gộp khoảng trắng thừa, hoa toàn bộ theo locale vi-VN
 * (giữ nguyên dấu).
 */
export function normalizeHoTen(value: unknown): string {
  return String(value ?? '')
    .normalize('NFC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleUpperCase('vi-VN');
}

/** Áp chuẩn hoa họ tên cho một bản ghi người (không đổi dữ liệu khác). */
export function applyHoTenUpper<T extends { ho_ten?: string }>(m: T): T {
  const ho_ten = normalizeHoTen(m.ho_ten);
  return ho_ten === m.ho_ten ? m : { ...m, ho_ten };
}

/** Bỏ dấu tiếng Việt để tìm kiếm không dấu (dùng chung tìm kiếm chính + đề xuất). */
export function normalizeVi(value: string): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLocaleLowerCase('vi-VN')
    .trim();
}

/**
 * Xếp hạng tìm người: khớp nguyên cụm (kể cả đúng dấu) trước, rồi khớp
 * mọi từ theo thứ tự trong tên, cuối cùng mới khớp từ rời trong hồ sơ.
 * Trả null nếu không khớp. Điểm càng nhỏ càng ưu tiên.
 * Ví dụ "Văn kỷ" -> MẪU VĂN KỶ (đúng dấu) trên MẪU VĂN KỲ,
 * dù bỏ dấu cả hai đều là "van ky".
 */
export function memberSearchScore(member: Member, rawQuery: string): number | null {
  // NFC: bàn phím điện thoại có thể gửi chữ dạng tổ hợp (NFD), tên trong
  // dữ liệu dạng dựng sẵn — không chuẩn hoá thì "Kỷ" không khớp "KỶ".
  const qRaw = String(rawQuery ?? '').normalize('NFC').trim().toLocaleLowerCase('vi-VN');
  const q = normalizeVi(rawQuery);
  if (!q) return null;
  const tokens = q.split(/\s+/).filter(Boolean);
  const nameRaw = String(member.ho_ten ?? '').normalize('NFC').trim().toLocaleLowerCase('vi-VN');
  const name = normalizeVi(member.ho_ten);
  const id = normalizeVi(member.id);
  const haystack = normalizeVi(
    `${member.ho_ten} ${member.biet_danh ?? ''} ${member.id} ${member.nam_sinh} ${member.ngay_gio_am} ${member.dia_chi} ${member.ghi_chu} ${member.noi_an_tang ?? ''}`,
  );
  const nameWordsRaw = nameRaw.split(/\s+/).filter(Boolean);
  const nameWords = name.split(/\s+/).filter(Boolean);
  if (id === q) return 0;
  if (nameRaw === qRaw) return 1;
  // Chỉ ưu tiên đúng dấu khi người gõ có dấu; gõ không dấu ("quy") thì
  // xếp theo đời -> alphabet, không để QUY đời 5 nhảy trên đời 4.
  const hasDiacritics = qRaw !== q;
  // Khớp đúng một từ/cụm trong họ tên đúng dấu (gõ "Kỷ" -> MẪU VĂN KỶ
  // đầu tiên, trên KỲ/KỲ ANH chỉ khớp bỏ dấu/chuỗi con).
  if (hasDiacritics && nameWordsRaw.includes(qRaw)) return 2;
  if (hasDiacritics && nameRaw.includes(qRaw)) return 3;
  // Mọi khớp còn lại trong họ tên (đúng từ bỏ dấu, chuỗi con, nguyên cụm
  // bỏ dấu) cùng một nhóm: sắp đời trước -> sau rồi alphabet, không để
  // đời 4 rơi xuống sau đời 5/6.
  if (nameWords.includes(q) || name.includes(q)) return 5;
  // Lệnh 013: biệt danh ("ông Tư", "Cụ Cả") khớp như họ tên.
  const nick = normalizeVi(member.biet_danh ?? '');
  if (nick && nick.includes(q)) return 5;
  // Mọi từ xuất hiện trong tên theo đúng thứ tự gõ.
  let pos = 0;
  let inOrder = true;
  for (const t of tokens) {
    const idx = name.indexOf(t, pos);
    if (idx === -1) { inOrder = false; break; }
    pos = idx + t.length;
  }
  if (inOrder) return 5;
  // Chỉ khớp qua ghi chú/hồ sơ (vd "vợ của MẪU VĂN KỲ"): điểm cuối,
  // rankMemberSearch sẽ loại khi đã có người khớp trong họ tên.
  if (tokens.every((t) => haystack.includes(t))) return 10;
  return null;
}

/**
 * Tìm + xếp hạng người theo memberSearchScore (khớp nguyên cụm/đúng tên
 * trước nhóm khớp rời). Trong cùng nhóm khớp tương đương: đời trước
 * sang đời sau (doi tăng dần), rồi họ tên theo alphabet tiếng Việt
 * (chốt 13/12/2026).
 */
export function rankMemberSearch(members: Member[], rawQuery: string, limit = 50): Member[] {
  const scored = members
    .map((m) => ({ member: m, score: memberSearchScore(m, rawQuery) }))
    .filter((x): x is { member: Member; score: number } => x.score !== null);
  // Đã có người khớp trong họ tên thì bỏ người chỉ khớp qua ghi chú/hồ sơ
  // (điểm 10) để không chen giữa danh sách sai thứ tự đời.
  const hasNameMatch = scored.some((x) => x.score < 10);
  return scored
    .filter((x) => !hasNameMatch || x.score < 10)
    .sort(
      (a, b) =>
        a.score - b.score ||
        a.member.doi - b.member.doi ||
        a.member.ho_ten.localeCompare(b.member.ho_ten, 'vi'),
    )
    .slice(0, limit)
    .map((x) => x.member);
}

/**
 * Chốt chống nhầm danh tính (sự cố 13/12/2026: thông tin vợ bị ghi vào ô
 * chồng). Trả danh sách thay đổi
 * "danh tính" cần người sửa xác nhận rõ trước khi lưu/gửi:
 * - đổi vai trò hoặc giới tính (bất kỳ lúc nào);
 * - đổi họ tên đồng thời với năm sinh / ngày mất / ngày giỗ.
 * Chỉ sửa dấu/chữ hoa của tên (bỏ dấu so sánh bằng nhau) thì không cảnh báo.
 */
export function identityChangeWarnings(
  original: Member,
  draft: Partial<Record<string, string | number>>,
): string[] {
  const warnings: string[] = [];
  const val = (col: string) => String(draft[col] ?? '').trim();
  const orig = (col: keyof Member) => String(original[col] ?? '').trim();
  if (draft.vai_tro !== undefined && val('vai_tro') !== orig('vai_tro')) {
    warnings.push(`Vai trò: ${orig('vai_tro')} -> ${val('vai_tro')}`);
  }
  if (draft.gioi_tinh !== undefined && val('gioi_tinh') !== orig('gioi_tinh')) {
    warnings.push(`Giới tính: ${orig('gioi_tinh')} -> ${val('gioi_tinh')}`);
  }
  const nameChanged =
    draft.ho_ten !== undefined && normalizeVi(val('ho_ten')) !== normalizeVi(orig('ho_ten'));
  if (nameChanged) {
    const dateCols: Array<[string, string]> = [
      ['nam_sinh', 'Năm sinh'],
      ['ngay_mat', 'Năm mất'],
      ['ngay_gio_am', 'Ngày giỗ'],
    ];
    const changedDates = dateCols.filter(
      ([col]) => draft[col] !== undefined && val(col) !== orig(col as keyof Member),
    );
    if (changedDates.length > 0) {
      warnings.push(`Họ tên: ${normalizeHoTen(orig('ho_ten'))} -> ${normalizeHoTen(val('ho_ten'))}`);
      for (const [col, label] of changedDates) {
        // Lệnh 028: năm sinh, năm mất chỉ hiện năm như khung chi tiết.
        const show = (v: string) => (col === 'nam_sinh' || col === 'ngay_mat' ? chiNam(v) : v);
        warnings.push(`${label}: ${show(orig(col as keyof Member)) || '(trống)'} -> ${show(val(col)) || '(trống)'}`);
      }
    }
  }
  return warnings;
}

/** Lệnh 028 (anh 15/12: "gia phả chỉ quan tâm năm sinh, năm mất và ngày giỗ
 *  thôi"): năm sinh và năm mất chỉ HIỆN năm. "19/8/1903", "19.8.1903",
 *  "1903-08-19", "8/1903" -> "1903"; chỉ có năm -> giữ; chữ khác ("Khoảng
 *  1950"), ngày sai hoặc có thêm chữ -> giữ nguyên như đã nhập.
 *  Chỉ đổi cách hiện, dữ liệu trong DB giữ nguyên (ngày giỗ ở ô riêng). */
export function chiNam(value: unknown): string {
  const t = String(value ?? '').trim();
  if (!t) return '';
  const okDM = (d: number, mo: number) => d >= 1 && d <= 31 && mo >= 1 && mo <= 12;
  let m = t.match(/^(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4})$/);
  if (m && okDM(Number(m[1]), Number(m[2]))) return m[3];
  m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m && okDM(Number(m[3]), Number(m[2]))) return m[1];
  m = t.match(/^(\d{1,2})\s*[/.-]\s*(\d{4})$/);
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12) return m[2];
  return t;
}

/** Lệnh 027 giữ tên cũ; lệnh 028 đổi thành chỉ hiện năm. */
export const formatNamMat = chiNam;

/** Lệnh 028: ô Năm sinh / Năm mất khi nhập mới hoặc sửa chỉ nhận năm 4 chữ số.
 *  Trả câu lỗi, hoặc '' nếu được. Ô trống thì được. */
export function kiemNam(label: string, value: unknown): string {
  const t = String(value ?? '').trim();
  if (!t) return '';
  if (/^\d{4}$/.test(t)) {
    const y = Number(t);
    if (y >= 1000 && y <= new Date().getFullYear() + 1) return '';
  }
  return `${label}: chỉ gõ năm, 4 chữ số, ví dụ 1937. Ngày giỗ âm lịch ghi ở ô Ngày giỗ.`;
}

/** Cụ Tổ đời 1: tuyệt đối không đổi vai trò/giới tính qua form sửa. */
export function isRootRoleGenderChange(
  original: Member,
  draft: Partial<Record<string, string | number>>,
): boolean {
  if (original.doi !== 1) return false;
  return (
    (draft.vai_tro !== undefined && String(draft.vai_tro).trim() !== original.vai_tro) ||
    (draft.gioi_tinh !== undefined && String(draft.gioi_tinh).trim() !== original.gioi_tinh)
  );
}

export function hasOcrWarningText(ghiChu: string): boolean {
  if (!ghiChu) return false;
  const upper = ghiChu.toLocaleUpperCase('vi-VN');
  return OCR_KEYWORDS.some((kw) => upper.includes(kw));
}

/**
 * A parent (id_bo) is normally an xuat_dinh father. Documented exception:
 * a con_gai mother may be the parent (e.g. D6_069 con nối theo mẹ).
 * Mother-links are valid: no broken-link warning, only the generation check.
 */
export function isMotherLink(parent: Member | undefined): boolean {
  return parent?.vai_tro === 'con_gai';
}

/**
 * Khóa liên động giỗ → đã mất (chốt 13/12/2026): đã điền
 * ngày giỗ thì trạng thái tự chuyển ĐÃ MẤT (huy hiệu M, không tuổi).
 * Không tự chuyển ngược khi xoá giỗ — tránh mất dữ liệu, người nhập tự
 * đổi trạng thái nếu thật sự còn sống.
 */
export function applyGioStatus<T extends { ngay_gio_am?: string | null; trang_thai?: string }>(m: T): T {
  if (String(m.ngay_gio_am || '').trim() && m.trang_thai !== 'da_mat') {
    return { ...m, trang_thai: 'da_mat' as T['trang_thai'] };
  }
  return m;
}

/**
 * Con dâu chưa rõ chồng (chốt 13/12/2026): vai_tro vo_dau, không có
 * id_chong nhưng có id_bo (bố/mẹ đời trước). Hiển thị ô gia đình, nối nhánh
 * từ đời trước theo id_bo, xếp cuối trong anh chị em — không phải thẻ đứt
 * nhánh. Khi rõ chồng thì điền id_chong, tự về ô chồng.
 */
export function isStandaloneDaughterInLaw(m: Member): boolean {
  return m.vai_tro === 'vo_dau' && !String(m.id_chong || '').trim() && Boolean(String(m.id_bo || '').trim());
}

/** Sắp anh chị em: theo thu_tu, riêng con dâu chưa rõ chồng luôn xếp cuối. */
export function compareSiblings(a: Member, b: Member): number {
  const da = isStandaloneDaughterInLaw(a) ? 1 : 0;
  const db = isStandaloneDaughterInLaw(b) ? 1 : 0;
  return da - db || a.thu_tu - b.thu_tu || a.id.localeCompare(b.id);
}

/** Con thuộc dãy thứ tự anh chị em (suất đinh/con gái nối theo id_bo). */
function isNumberedChild(m: Member): boolean {
  return (m.vai_tro === 'xuat_dinh' || m.vai_tro === 'con_gai') && Boolean(String(m.id_bo || '').trim());
}

export interface SiblingOrderShiftResult {
  /** Toàn bộ danh sách sau khi dịch thứ tự (giữ thứ tự mảng đầu vào). */
  members: Member[];
  /**
   * Các hàng cần ghi: mọi hàng trong updatedRows (thu_tu có thể đã được
   * chuẩn hoá) + anh chị em cũ bị dịch thu_tu. Hàng bị dịch giữ nguyên
   * version cũ — điểm chốt ghi tự tăng version + ghi nhật ký thu_tu.
   */
  changedRows: Member[];
}

/**
 * Chèn/dịch thứ tự anh chị em (chốt 13/12/2026):
 * thêm/chèn con ở Thứ N thì anh chị em cũ có thu_tu >= N lần lượt +1
 * (vd thêm con Thứ 1 thì con Thứ 1 cũ thành Thứ 2, các con sau +1), không trùng,
 * không hở. Sửa thu_tu một người cũng dịch các anh chị em liên quan;
 * chuyển nhà (đổi id_bo) đóng hở ở nhà cũ, chèn vào nhà mới; xoá người
 * (deletedIds) đóng hở. Con dâu chưa rõ chồng luôn xếp cuối dãy.
 * Vợ (vo_dau có id_chong) không thuộc dãy này — thu_tu của vợ là thứ vợ.
 */
export function applySiblingOrderShift(
  prevMembers: Member[],
  updatedRows: Member[],
  deletedIds: string[] = [],
): SiblingOrderShiftResult {
  const deleted = new Set(deletedIds);
  const prevById = new Map(prevMembers.map((m) => [m.id, m]));
  const updatedById = new Map(updatedRows.map((m) => [m.id, m]));
  const inputIndex = new Map(updatedRows.map((m, i) => [m.id, i]));

  // Danh sách cuối dự kiến (trước khi dịch thu_tu).
  const nextById = new Map<string, Member>();
  for (const m of prevMembers) {
    if (!deleted.has(m.id)) nextById.set(m.id, updatedById.get(m.id) ?? m);
  }
  for (const m of updatedRows) {
    if (!deleted.has(m.id)) nextById.set(m.id, m);
  }

  // Các nhà bị ảnh hưởng: id_bo cũ + mới của hàng sắp ghi/xoá.
  const affectedFathers = new Set<string>();
  const noteFather = (m: Member | undefined) => {
    if (m && (isNumberedChild(m) || isStandaloneDaughterInLaw(m))) {
      affectedFathers.add(String(m.id_bo).trim());
    }
  };
  for (const row of updatedRows) {
    noteFather(prevById.get(row.id));
    noteFather(row);
  }
  for (const id of deleted) noteFather(prevById.get(id));

  const assignedThuTu = new Map<string, number>();

  for (const fatherId of affectedFathers) {
    const prevKids = prevMembers
      .filter((m) => !deleted.has(m.id) && isNumberedChild(m) && String(m.id_bo).trim() === fatherId)
      .sort((a, b) => (a.thu_tu || 999) - (b.thu_tu || 999) || a.id.localeCompare(b.id));
    const finalKids = [...nextById.values()].filter(
      (m) => isNumberedChild(m) && String(m.id_bo).trim() === fatherId,
    );
    const finalIds = new Set(finalKids.map((m) => m.id));

    // Hàng "chèn chủ động": người mới, hoặc đổi thu_tu / id_bo / vai_tro.
    const isExplicit = (m: Member): boolean => {
      if (!updatedById.has(m.id)) return false;
      const prev = prevById.get(m.id);
      if (!prev) return true;
      return (
        prev.thu_tu !== m.thu_tu ||
        String(prev.id_bo || '').trim() !== String(m.id_bo || '').trim() ||
        prev.vai_tro !== m.vai_tro
      );
    };

    // Giữ nguyên vị trí tương đối của anh chị em không chèn chủ động,
    // rồi chèn từng hàng chủ động vào đúng Thứ N (dịch người cũ +1).
    const ordered: Member[] = prevKids.filter((m) => finalIds.has(m.id) && !isExplicit(nextById.get(m.id)!));
    const explicit = finalKids
      .filter(isExplicit)
      .sort(
        (a, b) =>
          (a.thu_tu || 999) - (b.thu_tu || 999) ||
          (inputIndex.get(a.id) ?? 0) - (inputIndex.get(b.id) ?? 0),
      );
    for (const kid of explicit) {
      const pos = Math.min(Math.max(Math.trunc(kid.thu_tu) || ordered.length + 1, 1), ordered.length + 1);
      ordered.splice(pos - 1, 0, kid);
    }
    // Người còn lại (vd dữ liệu cũ chưa có trong prevKids vì đổi vai trò
    // mà không qua updatedRows) xếp cuối theo thu_tu hiện có.
    const placed = new Set(ordered.map((m) => m.id));
    for (const kid of finalKids
      .filter((m) => !placed.has(m.id))
      .sort((a, b) => (a.thu_tu || 999) - (b.thu_tu || 999) || a.id.localeCompare(b.id))) {
      ordered.push(kid);
    }
    ordered.forEach((m, i) => assignedThuTu.set(m.id, i + 1));

    // Con dâu chưa rõ chồng: luôn sau dãy con, giữ thứ tự tương đối cũ.
    const standalone = [...nextById.values()]
      .filter((m) => isStandaloneDaughterInLaw(m) && String(m.id_bo).trim() === fatherId)
      .sort((a, b) => (a.thu_tu || 999) - (b.thu_tu || 999) || a.id.localeCompare(b.id));
    standalone.forEach((m, i) => assignedThuTu.set(m.id, ordered.length + i + 1));
  }

  const changedById = new Map<string, Member>();
  const members: Member[] = [];
  const seen = new Set<string>();
  const pushMember = (m: Member) => {
    if (seen.has(m.id) || deleted.has(m.id)) return;
    seen.add(m.id);
    const assigned = assignedThuTu.get(m.id);
    const final = assigned !== undefined && assigned !== m.thu_tu ? { ...m, thu_tu: assigned } : m;
    members.push(final);
    if (updatedById.has(m.id) || final !== m) changedById.set(m.id, final);
  };
  for (const m of prevMembers) pushMember(nextById.get(m.id) ?? m);
  for (const m of updatedRows) pushMember(nextById.get(m.id) ?? m);

  return { members, changedRows: [...changedById.values()] };
}

// ---------------------------------------------------------------------------
// Ký hiệu gia phả (chốt 11/12/2026, theo đề xuất của cháu trong họ; anh sửa
// 11/12 13:45: bỏ chữ "Đã mất" trên thẻ, thay bằng M cho mọi người đã mất;
// hoa con gái đổi trắng → xanh):
//   M  = đã mất (mọi người đã mất, 74 người)
//   ✿ đỏ  = con dâu (vo_dau, 92 người)   |   ✿ xanh = con gái (con_gai, 135 người)
//   ★ đỏ  = con trưởng (con trai có thu_tu nhỏ nhất trong các con trai của bố, 79 người)
//   ★ viền vàng = đích tôn (con trưởng mà bố cũng là con trưởng, 32 người)
//   ?  = chưa xác minh (cột chua_xac_minh; mặc định đời 1–3)
// M / hoa / sao tính tự động từ dữ liệu sẵn có; chỉ "?" là cờ nhập tay.
// ---------------------------------------------------------------------------

export interface PersonSymbols {
  /** Đã mất → ký hiệu M (thay chữ "Đã mất" trên thẻ, theo yêu cầu anh 11/12 13:45). */
  isDeceased: boolean;
  /** 'red' = con dâu (vo_dau), 'blue' = con gái (con_gai), null = không phải. */
  flower: 'red' | 'blue' | null;
  /** Con trưởng (con trai đầu của bố). */
  isEldestSon: boolean;
  /** Đích tôn (con trưởng của một con trưởng). */
  isDirectGrandson: boolean;
  /** Chưa xác minh → dấu "?". */
  needsVerification: boolean;
}

/** Tính 1 lần cho cả cây: tập ID con trưởng + tập ID đích tôn. */
export function computeEldestSonIds(members: Member[]): {
  eldestSonIds: Set<string>;
  directGrandsonIds: Set<string>;
} {
  const kidsByFather = new Map<string, Member[]>();
  for (const m of members) {
    if (!m.id_bo) continue;
    const list = kidsByFather.get(m.id_bo);
    if (list) list.push(m);
    else kidsByFather.set(m.id_bo, [m]);
  }
  const eldestSonIds = new Set<string>();
  for (const kids of kidsByFather.values()) {
    const sons = kids
      .filter((k) => k.gioi_tinh === 'Nam')
      .sort((a, b) => (a.thu_tu || 99) - (b.thu_tu || 99));
    if (sons.length > 0) eldestSonIds.add(sons[0].id);
  }
  const directGrandsonIds = new Set<string>();
  for (const id of eldestSonIds) {
    const m = members.find((x) => x.id === id);
    if (m && m.id_bo && eldestSonIds.has(m.id_bo)) directGrandsonIds.add(id);
  }
  return { eldestSonIds, directGrandsonIds };
}

export function getPersonSymbols(
  member: Member,
  eldestSonIds: Set<string>,
  directGrandsonIds: Set<string>,
): PersonSymbols {
  return {
    isDeceased: member.trang_thai === 'da_mat',
    flower:
      member.vai_tro === 'vo_dau' ? 'red' : member.vai_tro === 'con_gai' ? 'blue' : null,
    isEldestSon: eldestSonIds.has(member.id),
    isDirectGrandson: directGrandsonIds.has(member.id),
    needsVerification: member.chua_xac_minh === true,
  };
}

/** Dòng năm gọn (chỉ năm, không ngày/tháng) cho hàng vợ trên ô cây: dòng dưới
 *  của vợ đã có huy hiệu ký hiệu nên khoảng năm đầy đủ (vd "1946–6/8/1979")
 *  không còn chỗ và bị cắt "...". Ngày/tháng đầy đủ vẫn xem được trong bảng
 *  chi tiết. Chuẩn hiển thị của anh: "dưới là năm sinh năm mất" (11/12).
 *  Người đã mất chỉ có năm sinh thì hiện "YYYY–" (dấu gạch ngang mở); trạng
 *  thái đã mất đã có huy hiệu M trên dòng tên nên không ghi thêm chữ. */
export function lifeTextYearsOnly(m: Member, withAge = false): string {
  const yearOf = (v: string): string => {
    const match = String(v || '').match(/\b(1[6-9]\d{2}|20\d{2})\b/);
    return match ? match[1] : '';
  };
  const yB = yearOf(m.nam_sinh);
  const yM = yearOf(m.ngay_mat);
  if (yB && yM) return `${yB}–${yM}`;
  if (yB) {
    if (m.trang_thai === 'da_mat') return `${yB}–`;
    const age = new Date().getFullYear() - Number(yB);
    return withAge && age >= 0 ? `Sinh: ${yB} (${age} tuổi)` : `Sinh: ${yB}`;
  }
  if (yM) return `Mất: ${yM}`;
  return '';
}
/** Chú giải ký hiệu dùng chung cho cây + bản in. */
export const SYMBOL_LEGEND: { symbol: string; label: string; cls?: string }[] = [
  { symbol: 'M', label: 'Đã mất', cls: 'text-amber-300' },
  { symbol: '★', label: 'Sao đỏ — Con trưởng / Đích tôn (đích tôn: viền vàng)', cls: 'text-red-400' },
  { symbol: '✿', label: 'Hoa đỏ — Con dâu', cls: 'text-red-400' },
  { symbol: '✿', label: 'Hoa xanh — Con gái', cls: 'text-sky-400' },
  { symbol: '?', label: 'Chưa xác minh — cần các cụ xác nhận', cls: 'text-amber-300' },
];

export function detectDataWarnings(members: Member[]): DataWarning[] {
  const byId = new Map(members.map((m) => [m.id, m]));
  const warnings: DataWarning[] = [];

  for (const m of members) {
    // 1. Đứt đường dẫn (Broken links)
    if (m.vai_tro === 'vo_dau') {
      if (!m.id_chong && isStandaloneDaughterInLaw(m)) {
        // Con dâu chưa rõ chồng nối theo id_bo: hợp lệ, không cảnh báo đứt nhánh.
      } else if (!m.id_chong) {
        warnings.push({
          id: `missing-husband-${m.id}`,
          category: 'broken_link',
          memberId: m.id,
          memberName: m.ho_ten,
          doi: m.doi,
          vaiTro: m.vai_tro,
          message: `Thẻ Vợ / Con dâu chưa nối chồng.`,
        });
      } else {
        const husband = byId.get(m.id_chong);
        if (!husband) {
          warnings.push({
            id: `broken-husband-${m.id}`,
            category: 'broken_link',
            memberId: m.id,
            memberName: m.ho_ten,
            doi: m.doi,
            vaiTro: m.vai_tro,
            message: `Mã chồng "người thân" không tồn tại trong danh sách.`,
          });
        } else if (husband.vai_tro !== 'xuat_dinh') {
          warnings.push({
            id: `wrong-husband-${m.id}`,
            category: 'broken_link',
            memberId: m.id,
            memberName: m.ho_ten,
            doi: m.doi,
            vaiTro: m.vai_tro,
            message: `Mã chồng "người thân" (người thân) không phải thẻ Suất đinh.`,
          });
        } else if (husband.doi !== m.doi) {
          warnings.push({
            id: `generation-wife-${m.id}`,
            category: 'generation_mismatch',
            memberId: m.id,
            memberName: m.ho_ten,
            doi: m.doi,
            vaiTro: m.vai_tro,
            message: `Đời vợ (Đời ${m.doi}) lệch với Đời chồng ${husband.ho_ten} (Đời ${husband.doi}).`,
          });
        }
      }
    }

    if (m.vai_tro !== 'vo_dau') {
      if (m.id_bo) {
        const father = byId.get(m.id_bo);
        if (!father) {
          warnings.push({
            id: `broken-father-${m.id}`,
            category: 'broken_link',
            memberId: m.id,
            memberName: m.ho_ten,
            doi: m.doi,
            vaiTro: m.vai_tro,
            message: `Người thân đã chọn không tồn tại hoặc không đúng vai trò.`,
          });
        } else if (father.vai_tro !== 'xuat_dinh' && !isMotherLink(father)) {
          warnings.push({
            id: `wrong-father-${m.id}`,
            category: 'broken_link',
            memberId: m.id,
            memberName: m.ho_ten,
            doi: m.doi,
            vaiTro: m.vai_tro,
            message: `Người thân đã chọn không tồn tại hoặc không đúng vai trò.`,
          });
        } else if (father.doi !== m.doi - 1) {
          warnings.push({
            id: `generation-father-${m.id}`,
            category: 'generation_mismatch',
            memberId: m.id,
            memberName: m.ho_ten,
            doi: m.doi,
            vaiTro: m.vai_tro,
            message: `Đời con (Đời ${m.doi}) ≠ Đời bố ${father.ho_ten} + 1 (chuẩn là Đời ${father.doi + 1}).`,
          });
        }
      }
    }

    // 1b. Mẹ (id_me): sai mã / sai vai trò / lệch đời = cảnh báo đứt đường dẫn;
    // mẹ không phải vợ của bố chỉ cảnh báo (không chặn lưu).
    if (m.id_me) {
      const mother = byId.get(m.id_me);
      if (!mother) {
        warnings.push({
          id: `broken-mother-${m.id}`,
          category: 'broken_link',
          memberId: m.id,
          memberName: m.ho_ten,
          doi: m.doi,
          vaiTro: m.vai_tro,
          message: `Người thân đã chọn không tồn tại hoặc không đúng vai trò.`,
        });
      } else if (mother.vai_tro === 'vo_dau') {
        if (mother.doi !== m.doi - 1) {
          warnings.push({
            id: `generation-mother-${m.id}`,
            category: 'generation_mismatch',
            memberId: m.id,
            memberName: m.ho_ten,
            doi: m.doi,
            vaiTro: m.vai_tro,
            message: `Đời con (Đời ${m.doi}) ≠ Đời mẹ ${mother.ho_ten} + 1 (chuẩn là Đời ${mother.doi + 1}).`,
          });
        } else if (!m.id_bo || mother.id_chong !== m.id_bo) {
          warnings.push({
            id: `mother-not-father-wife-${m.id}`,
            category: 'broken_link',
            memberId: m.id,
            memberName: m.ho_ten,
            doi: m.doi,
            vaiTro: m.vai_tro,
            message: `Mẹ ${mother.ho_ten} không phải vợ của bố — kiểm tra lại gán mẹ.`,
          });
        }
      } else if (!(mother.vai_tro === 'con_gai' && m.id_bo === mother.id)) {
        warnings.push({
          id: `wrong-mother-${m.id}`,
          category: 'broken_link',
          memberId: m.id,
          memberName: m.ho_ten,
          doi: m.doi,
          vaiTro: m.vai_tro,
          message: `Người thân đã chọn không tồn tại hoặc không đúng vai trò.`,
        });
      }
    }

    // 2. Cảnh báo OCR
    if (hasOcrWarningText(m.ghi_chu)) {
      warnings.push({
        id: `ocr-${m.id}`,
        category: 'ocr_warning',
        memberId: m.id,
        memberName: m.ho_ten,
        doi: m.doi,
        vaiTro: m.vai_tro,
        message: `Ghi chú chứa từ khóa cảnh báo OCR ("MỜ" / "CHƯA CHẮC" / "KIỂM TRA"), cần xác minh lại.`,
      });
    }
  }

  return warnings;
}

export function validateNewMember(
  members: Member[],
  data: {
    ho_ten: string;
    vai_tro: string;
    gioi_tinh: string;
    doi: number;
    id_bo: string;
    id_chong: string;
    thu_tu: number | null;
  },
): { ok: boolean; error?: string } {
  const byId = new Map(members.map((m) => [m.id, m]));
  if (!data.ho_ten.trim()) return { ok: false, error: 'Họ và tên không được để trống.' };
  if (data.vai_tro === 'vo_dau' && !data.id_chong.trim() && data.id_bo.trim()) {
    // Con dâu chưa rõ chồng: nối theo bố/mẹ đời trước (id_bo), đời = đời bố + 1.
    const father = byId.get(data.id_bo.trim());
    if (!father) return { ok: false, error: `Người thân đã chọn không tồn tại.` };
    if (father.vai_tro !== 'xuat_dinh' && !isMotherLink(father)) {
      return { ok: false, error: 'Bố của con dâu phải là người Suất đinh (hoặc mẹ nối theo mẹ).' };
    }
    if (father.doi !== data.doi - 1) {
      return { ok: false, error: `Đời con dâu phải bằng Đời bố + 1 (${father.ho_ten}, Đời ${father.doi} → Đời ${father.doi + 1}).` };
    }
  } else if (data.vai_tro === 'vo_dau') {
    if (!data.id_chong.trim()) {
      return { ok: false, error: 'Vợ / Con dâu bắt buộc phải chọn chồng, hoặc chọn bố chồng nếu chưa rõ chồng.' };
    }
    const husband = byId.get(data.id_chong.trim());
    if (!husband) {
      return { ok: false, error: `Người thân đã chọn không tồn tại.` };
    }
    if (husband.vai_tro !== 'xuat_dinh') {
      return { ok: false, error: 'Chồng phải là suất đinh.' };
    }
    if (husband.doi !== data.doi) {
      return {
        ok: false,
        error: `Đời của vợ phải bằng Đời của chồng (${husband.ho_ten}, Đời ${husband.doi}).`,
      };
    }
  } else {
    if (!data.id_bo.trim()) {
      return { ok: false, error: 'Suất đinh / Con gái bắt buộc phải nối bố/mẹ.' };
    }
    const father = byId.get(data.id_bo.trim());
    if (!father) {
      return { ok: false, error: `Người thân đã chọn không tồn tại.` };
    }
    if (father.vai_tro !== 'xuat_dinh' && !isMotherLink(father)) {
      return { ok: false, error: 'Bố phải là suất đinh (hoặc mẹ, trong trường hợp nối theo mẹ đã xác nhận).' };
    }
    if (father.doi !== data.doi - 1) {
      return {
        ok: false,
        error: `Đời của con phải bằng Đời bố + 1 (${father.ho_ten}, Đời ${father.doi} → con phải là Đời ${father.doi + 1}).`,
      };
    }
  }
  if (data.vai_tro === 'xuat_dinh' && data.gioi_tinh !== 'Nam') {
    return { ok: false, error: 'Suất đinh bắt buộc là Nam.' };
  }
  if (data.vai_tro === 'vo_dau' && data.gioi_tinh !== 'Nu') {
    return { ok: false, error: 'Vợ / Con dâu bắt buộc là Nữ.' };
  }
  if (data.vai_tro === 'con_gai' && data.gioi_tinh !== 'Nu') {
    return { ok: false, error: 'Con gái bắt buộc là Nữ.' };
  }
  return { ok: true };
}

export function canAddMember(
  members: Member[],
  current: Member,
  targetType: 'xuat_dinh' | 'vo_dau' | 'con_gai',
): boolean {
  if (targetType === 'vo_dau') return current.vai_tro === 'xuat_dinh';
  return current.vai_tro === 'xuat_dinh';
}

/** Extract the birth year from nam_sinh ("1947" or a date starting with a year). */
function birthYearOf(m: Member): number | null {
  const match = /(\d{4})/.exec(m.nam_sinh ?? '');
  return match ? parseInt(match[1], 10) : null;
}

/**
 * Auto-sort siblings by age (back-end formula for the family rule "anh chị em
 * cùng bố mẹ xếp thứ tự theo tuổi"): within each father's children, thu_tu is
 * assigned by birth year ascending (oldest first, leftmost on the tree).
 * Children without a known birth year go last, keeping their current relative
 * order; same birth year keeps current order (stable sort). thu_tu is
 * renumbered 1..n contiguously. Returns the same array reference when nothing
 * changes, otherwise a new array with only the changed members replaced.
 */
export function reassignThuTuByAge(members: Member[]): Member[] {
  const byFather = new Map<string, Member[]>();
  for (const m of members) {
    if ((m.vai_tro === 'xuat_dinh' || m.vai_tro === 'con_gai') && m.id_bo) {
      const list = byFather.get(m.id_bo) ?? [];
      list.push(m);
      byFather.set(m.id_bo, list);
    }
  }
  const newThuTu = new Map<string, number>();
  for (const kids of byFather.values()) {
    if (kids.length < 2) continue;
    // A single known birth year cannot order siblings — it would promote
    // that child to #1 with no evidence (BÌNH 1868 is the only dated child
    // of THƠ, BẦU 1899 the only dated child of THƯ; the paper order puts
    // them #3 and #5). Keep the paper order until at least 2 years are known.
    const knownCount = kids.filter((m) => birthYearOf(m) !== null).length;
    if (knownCount < 2) continue;
    const current = [...kids].sort(
      (a, b) => (a.thu_tu || 999) - (b.thu_tu || 999) || a.id.localeCompare(b.id),
    );
    // Stable sort: known years ascending first, unknown years last.
    const sorted = [...current].sort((a, b) => {
      const ya = birthYearOf(a);
      const yb = birthYearOf(b);
      if (ya !== null && yb !== null) return ya - yb;
      if (ya !== null) return -1;
      if (yb !== null) return 1;
      return 0;
    });
    sorted.forEach((m, i) => newThuTu.set(m.id, i + 1));
  }
  if (newThuTu.size === 0) return members;
  let changed = false;
  const next = members.map((m) => {
    const t = newThuTu.get(m.id);
    if (t !== undefined && t !== m.thu_tu) {
      changed = true;
      return { ...m, thu_tu: t };
    }
    return m;
  });
  return changed ? next : members;
}

export interface FamilyRelations {
  /** Bố suất đinh (id_bo). Null nếu nối theo mẹ / chưa nối. */
  father: Member | null;
  /** Mẹ theo id_me; trường hợp nối theo mẹ thì là mẹ con_gai ở id_bo. */
  mother: Member | null;
  /** Hàng id_bo thô (bố suất đinh hoặc mẹ con_gai nối theo mẹ). */
  parentLink: Member | null;
  /** Các vợ của bố (để Admin chọn mẹ khi id_me còn trống). */
  fatherWives: Member[];
  spouse: Member | null;
  children: Member[];
  siblings: Member[];
  daughters: Member[];
}

export function getFamilyRelations(members: Member[], memberId: string): FamilyRelations {
  const byId = new Map(members.map((m) => [m.id, m]));
  const member = byId.get(memberId);
  if (!member) {
    return {
      father: null,
      mother: null,
      parentLink: null,
      fatherWives: [],
      spouse: null,
      children: [],
      siblings: [],
      daughters: [],
    };
  }
  const parentLink = member.id_bo ? (byId.get(member.id_bo) ?? null) : null;
  const father = parentLink && parentLink.vai_tro === 'xuat_dinh' ? parentLink : null;
  // Mẹ: ưu tiên id_me; nối theo mẹ (id_bo trỏ về mẹ con_gai) thì mẹ chính là
  // hàng id_bo — không hiện trùng một người ở cả dòng Bố lẫn dòng Mẹ.
  const mother =
    (member.id_me ? (byId.get(member.id_me) ?? null) : null) ??
    (parentLink && isMotherLink(parentLink) ? parentLink : null);
  const fatherWives = father
    ? members
        .filter((m) => m.vai_tro === 'vo_dau' && m.id_chong === father.id)
        .sort((a, b) => (a.thu_tu ?? 999) - (b.thu_tu ?? 999))
    : [];
  let spouse: Member | null = null;
  if (member.vai_tro === 'xuat_dinh') {
    spouse = members.find((m) => m.vai_tro === 'vo_dau' && m.id_chong === member.id) ?? null;
  } else if (member.vai_tro === 'vo_dau' && member.id_chong) {
    spouse = byId.get(member.id_chong) ?? null;
  }
  // Con của một người: suất đinh/con_gai theo bố/mẹ (cây vẫn nhóm theo bố);
  // vợ/con dâu theo id_me (các con đã gán mẹ là người này).
  const children = members
    .filter((m) => (member.vai_tro === 'vo_dau' ? m.id_me === member.id : m.id_bo === member.id))
    .sort((a, b) => (a.thu_tu ?? 999) - (b.thu_tu ?? 999));
  const siblings = parentLink
    ? members
        .filter((m) => m.id !== member.id && m.id_bo === parentLink.id)
        .sort(compareSiblings)
    : [];
  const daughters = children.filter((c) => c.vai_tro === 'con_gai');
  return { father, mother, parentLink, fatherWives, spouse, children, siblings, daughters };
}

/**
 * Dạng Title Case của họ tên (vd "MẪU VĂN THANH" -> "Mẫu Văn Thanh"),
 * để khớp ghi chú viết kiểu "Vợ của Mẫu Văn Thanh".
 */
export function titleCaseName(name: string): string {
  return String(name ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => {
      const lower = w.toLocaleLowerCase('vi-VN');
      return lower.charAt(0).toLocaleUpperCase('vi-VN') + lower.slice(1);
    })
    .join(' ');
}

/**
 * Đồng bộ ghi chú phối ngẫu khi đổi tên: thay tên cũ -> tên mới trong ghi_chu
 * của vợ/chồng, gồm cả dạng Title Case của tên cũ (thay bằng Title Case của
 * tên mới). Chỉ gọi cho ghi chú của người phối ngẫu, không đụng người khác.
 */
export function syncSpouseNoteName(note: string, oldName: string, newName: string): string {
  const oldClean = String(oldName ?? '').normalize('NFC').trim().replace(/\s+/g, ' ');
  // Tên đồng bộ vào ghi chú vợ/chồng theo chuẩn hoa hoàn toàn.
  const newClean = normalizeHoTen(newName);
  if (!note || !oldClean || !newClean) return note;
  // Thay mọi dạng viết của tên cũ (nguyên văn, Title Case, thường, HOA)
  // bằng tên mới viết hoa; tên không đổi nội dung nhưng ghi chú còn dạng
  // thường/Title Case cũng được đưa về hoa.
  const variants = [...new Set([
    oldClean,
    titleCaseName(oldClean),
    oldClean.toLocaleLowerCase('vi-VN'),
    normalizeHoTen(oldClean),
  ])].filter((v) => v && v !== newClean);
  let next = note;
  for (const v of variants) next = next.split(v).join(newClean);
  return next;
}

/**
 * Chuẩn hoá đoạn "vợ của X" trong ghi chú theo tên chồng đúng (theo id_chong),
 * bất kể X đang ghi tên cũ/sai nào (ca D3_003_V1 14/12/2026: khôi phục tên
 * chồng nhưng ghi chú vợ còn tên trung gian sai nên thay tên cũ->mới không
 * chữa được). Giữ phần đuôi sau tên đúng (vd năm sinh chồng "… 1999").
 */
export function canonicalWifeOfNote(note: string, husbandName: string): string {
  const husband = normalizeHoTen(husbandName);
  if (!note || !husband) return note;
  const variants = [...new Set([husband, titleCaseName(husband), husband.toLocaleLowerCase('vi-VN')])];
  return note.replace(/(vợ của\s+)([^;.\n,]+)/gi, (whole, prefix: string, segment: string) => {
    const seg = segment.trim();
    for (const v of variants) {
      if (seg === v) return prefix + husband;
      if (seg.startsWith(v + ' ') || seg.startsWith(v + '(')) {
        return prefix + husband + seg.slice(v.length);
      }
    }
    const year = seg.match(/\s+((?:1[6-9]|20)\d{2})$/);
    return prefix + husband + (year ? ' ' + year[1] : '');
  });
}

/** Chuẩn hoá đoạn "Chồng: X" / "Vợ: X" trong ghi chú theo tên phối ngẫu đúng. */
export function canonicalSpouseLabelNote(note: string, label: 'Chồng' | 'Vợ', spouseName: string): string {
  const spouse = normalizeHoTen(spouseName);
  if (!note || !spouse) return note;
  const re = new RegExp('(' + label + ':\\s*)([^;.\\n,]+)', 'gi');
  return note.replace(re, (_whole, prefix: string, segment: string) => {
    const seg = segment.trim();
    const year = seg.match(/\s+((?:1[6-9]|20)\d{2})$/);
    const startsRight = [spouse, titleCaseName(spouse)].some(
      (v) => seg === v || seg.startsWith(v + ' ') || seg.startsWith(v + '('),
    );
    return prefix + spouse + (startsRight ? seg.slice(spouse.length) : year ? ' ' + year[1] : '');
  });
}

export { calculateVietnameseKinship } from './kinship';
export type { KinshipResult } from './kinship';

export const LUNAR_MONTH_NAMES: string[] = [
  '',
  'Tháng Giêng',
  'Tháng Hai',
  'Tháng Ba',
  'Tháng Tư',
  'Tháng Năm',
  'Tháng Sáu',
  'Tháng Bảy',
  'Tháng Tám',
  'Tháng Chín',
  'Tháng Mười',
  'Tháng Mười Một',
  'Tháng Chạp',
];

export interface LunarAnniversaryItem {
  member: Member;
  day: number;
  month: number;
  rawText: string;
  spouseOrFatherInfo: string;
}

/**
 * Group death anniversaries by lunar month from ngay_gio_am (DD/MM).
 * Members who are deceased without a valid lunar date are listed separately.
 */
export function buildLunarAnniversaryCalendar(members: Member[]): {
  byMonth: Record<number, LunarAnniversaryItem[]>;
  missingLunarDate: Member[];
} {
  const byId = new Map(members.map((m) => [m.id, m]));
  const spouseOrFatherInfo = (m: Member): string => {
    if (m.vai_tro === 'vo_dau' && m.id_chong) {
      const h = byId.get(m.id_chong);
      if (h) return `Chồng: ${h.ho_ten}`;
    }
    if (m.vai_tro === 'xuat_dinh') {
      const w = members.find((x) => x.vai_tro === 'vo_dau' && x.id_chong === m.id);
      if (w) return `Vợ: ${w.ho_ten}`;
    }
    if (m.id_bo) {
      const p = byId.get(m.id_bo);
      if (p) return `${p.vai_tro === 'con_gai' ? 'Mẹ' : 'Bố'}: ${p.ho_ten}`;
    }
    return '';
  };
  const byMonth: Record<number, LunarAnniversaryItem[]> = {};
  for (let m = 1; m <= 12; m++) byMonth[m] = [];
  const missingLunarDate: Member[] = [];
  for (const m of members) {
    const raw = (m.ngay_gio_am || '').trim();
    const match = raw.match(/^(\d{1,2})\/(\d{1,2})$/);
    if (match) {
      const day = parseInt(match[1], 10);
      const month = parseInt(match[2], 10);
      if (month >= 1 && month <= 12 && day >= 1 && day <= 30) {
        byMonth[month].push({ member: m, day, month, rawText: raw, spouseOrFatherInfo: spouseOrFatherInfo(m) });
        continue;
      }
    }
    if (m.trang_thai === 'da_mat') missingLunarDate.push(m);
  }
  for (let m = 1; m <= 12; m++) {
    byMonth[m].sort(
      (a, b) => a.day - b.day || a.member.ho_ten.localeCompare(b.member.ho_ten, 'vi'),
    );
  }
  return { byMonth, missingLunarDate };
}
