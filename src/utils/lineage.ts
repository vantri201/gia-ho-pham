// Lệnh 013 bản 2 (15/12/2026): nhận diện người theo DÒNG DÕI thay vì
// "[Đời N] Tên". Dùng chung cho ô chọn bố/chồng/mẹ (PersonPicker), hàng chờ
// "Chưa nối", nối theo nhà và cảnh báo trùng tên.
import type { Member } from '../types/genealogy';
import { branchProgress } from './confirmation';
import { titleCaseName } from './genealogyRules';

/** Bỏ dấu tiếng Việt + chữ thường + gộp khoảng trắng: "Nguyễn Văn Đức" -> "nguyen van duc". */
export function boDau(s: string): string {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Tên ngắn để hiện: "NGUYỄN VĂN ĐỨC" -> "Nguyễn Văn Đức". */
export function tenDep(m: Pick<Member, 'ho_ten'> | undefined | null): string {
  return m ? titleCaseName(m.ho_ten) : '';
}

function goi(m: Member): string {
  if (m.vai_tro === 'vo_dau' || m.gioi_tinh === 'Nu') return 'bà';
  return 'ông';
}

export interface PersonInfo {
  member: Member;
  father?: Member;
  grandfather?: Member;
  husband?: Member;
  /** Đầu chi (đời 2 hoặc 3) chứa người này; không có = đời trên đầu chi. */
  chiHead?: Member;
  /** "Chi ông Nguyễn Văn A" hoặc "Đời trên các chi". */
  chiLabel: string;
  /** Dòng 2 của ô chọn: "con ông X, cháu ông Y". */
  lineage: string;
  /** Có người khác cùng đời trùng tên (bỏ dấu so sánh). */
  trungTen: boolean;
  /** Chuỗi đã bỏ dấu để tìm: tên + biệt danh + tên bố + tên ông + mã. */
  searchText: string;
}

export interface PersonIndex {
  byId: Map<string, Member>;
  infos: Map<string, PersonInfo>;
  chiHeads: Member[];
  headDoi: number;
}

/** Mô tả dòng dõi một người, dùng ở mọi nơi chọn người. */
export function lineageText(m: Member, byId: Map<string, Member>): string {
  if (m.vai_tro === 'vo_dau') {
    const h = m.id_chong ? byId.get(m.id_chong) : undefined;
    if (!h) return 'Vợ/dâu — chưa nối chồng';
    const hf = h.id_bo ? byId.get(h.id_bo) : undefined;
    return `vợ ông ${tenDep(h)}${hf ? `, dâu ${goi(hf)} ${tenDep(hf)}` : ''}`;
  }
  const f = m.id_bo ? byId.get(m.id_bo) : undefined;
  if (!f) return m.doi <= 1 ? 'Thủy tổ' : 'Chưa nối bố';
  const gf = f.id_bo ? byId.get(f.id_bo) : undefined;
  return `con ${goi(f)} ${tenDep(f)}${gf ? `, cháu ${goi(gf)} ${tenDep(gf)}` : ''}`;
}

/** Lập chỉ mục 1 lần cho cả danh sách (gọi trong useMemo theo members). */
export function buildPersonIndex(members: Member[]): PersonIndex {
  const byId = new Map(members.map((m) => [m.id, m]));
  const prog = branchProgress(members);
  const chiOf = new Map<string, Member>();
  for (const b of prog.branches) for (const id of b.memberIds) chiOf.set(id, b.head);

  const nameCount = new Map<string, number>();
  const nameKey = (m: Member) => `${m.doi}|${boDau(m.ho_ten)}`;
  for (const m of members) {
    if (!m.ho_ten.trim()) continue;
    nameCount.set(nameKey(m), (nameCount.get(nameKey(m)) ?? 0) + 1);
  }

  const infos = new Map<string, PersonInfo>();
  for (const m of members) {
    const father = m.id_bo ? byId.get(m.id_bo) : undefined;
    const grandfather = father?.id_bo ? byId.get(father.id_bo) : undefined;
    const husband = m.id_chong ? byId.get(m.id_chong) : undefined;
    const chiHead = chiOf.get(m.id);
    const chiLabel = chiHead ? `Chi ${goi(chiHead)} ${tenDep(chiHead)}` : 'Đời trên các chi';
    const lineage = lineageText(m, byId);
    infos.set(m.id, {
      member: m,
      father,
      grandfather,
      husband,
      chiHead,
      chiLabel,
      lineage,
      trungTen: (nameCount.get(nameKey(m)) ?? 0) > 1,
      searchText: boDau(
        [m.ho_ten, m.biet_danh ?? '', father?.ho_ten ?? '', grandfather?.ho_ten ?? '', husband?.ho_ten ?? '', m.id].join(' | '),
      ),
    });
  }
  return { byId, infos, chiHeads: prog.branches.map((b) => b.head), headDoi: prog.headDoi };
}

export interface PickerFilter {
  query?: string;
  /** id đầu chi, '' = mọi chi. */
  chiId?: string;
  /** Đời cụ thể, null = mọi đời. */
  doi?: number | null;
  /** Lọc vai trò (vd chỉ xuất đinh khi chọn bố). */
  vaiTro?: Member['vai_tro'][];
  /** Bỏ các id này (chính mình, con cháu mình…). */
  excludeIds?: Set<string>;
  limit?: number;
}

/**
 * Tìm người cho ô chọn: không phân biệt dấu, khớp tên, biệt danh, tên bố,
 * tên ông, mã. Trả về tối đa `limit` (mặc định 30) người, người khớp đầu
 * tên xếp trước.
 */
export function searchPeople(index: PersonIndex, f: PickerFilter): { items: PersonInfo[]; total: number } {
  const q = boDau(f.query ?? '');
  const words = q ? q.split(' ') : [];
  const out: { info: PersonInfo; score: number }[] = [];
  for (const info of index.infos.values()) {
    const m = info.member;
    if (f.excludeIds?.has(m.id)) continue;
    if (f.vaiTro && !f.vaiTro.includes(m.vai_tro)) continue;
    if (f.doi !== null && f.doi !== undefined && m.doi !== f.doi) continue;
    if (f.chiId && info.chiHead?.id !== f.chiId) continue;
    let score = 0;
    if (words.length > 0) {
      if (!words.every((w) => info.searchText.includes(w))) continue;
      const name = boDau(m.ho_ten);
      if (name === q) score = 0;
      else if (name.endsWith(q) || name.startsWith(q)) score = 1;
      else if (name.includes(q)) score = 2;
      else score = 3;
    }
    out.push({ info, score });
  }
  out.sort(
    (a, b) =>
      a.score - b.score ||
      a.info.member.doi - b.info.member.doi ||
      a.info.member.thu_tu - b.info.member.thu_tu ||
      a.info.member.ho_ten.localeCompare(b.info.member.ho_ten, 'vi'),
  );
  const limit = f.limit ?? 30;
  return { items: out.slice(0, limit).map((x) => x.info), total: out.length };
}

/** Người chưa nối (cùng định nghĩa với khay "Chưa nối" ở tab Sửa & Nối). */
export function isUnlinked(m: Member, byId: Map<string, Member>): boolean {
  if (m.vai_tro === 'vo_dau') {
    const h = m.id_chong ? byId.get(m.id_chong) : undefined;
    return !h || h.vai_tro !== 'xuat_dinh';
  }
  if (m.doi > 1) {
    const f = m.id_bo ? byId.get(m.id_bo) : undefined;
    return !f || (f.vai_tro !== 'xuat_dinh' && f.vai_tro !== 'con_gai');
  }
  return false;
}

export interface UnlinkedSummary {
  total: number;
  people: number;
  linked: number;
  byDoi: { doi: number; count: number }[];
}

export function unlinkedSummary(members: Member[]): UnlinkedSummary {
  const byId = new Map(members.map((m) => [m.id, m]));
  const map = new Map<number, number>();
  let total = 0;
  for (const m of members) {
    if (!isUnlinked(m, byId)) continue;
    total += 1;
    map.set(m.doi, (map.get(m.doi) ?? 0) + 1);
  }
  return {
    total,
    people: members.length,
    linked: members.length - total,
    byDoi: [...map.entries()].sort((a, b) => a[0] - b[0]).map(([doi, count]) => ({ doi, count })),
  };
}

// --- "Tên bố (chữ)" từ Excel: lưu tạm trong ghi_chu, xóa khi đã nối ---------

export const TEN_BO_MARKER = 'Tên bố (chưa nối):';

/** Đọc tên bố tạm từ ghi chú, '' nếu không có. */
export function readTenBoMarker(ghiChu: string): string {
  const m = String(ghiChu ?? '').match(/Tên bố \(chưa nối\):\s*([^;\n]+)/);
  return m ? m[1].trim() : '';
}

/** Ghi/thay tên bố tạm vào ghi chú (giữ phần còn lại). */
export function writeTenBoMarker(ghiChu: string, tenBo: string): string {
  const rest = removeTenBoMarker(ghiChu);
  const t = tenBo.trim();
  if (!t) return rest;
  return rest ? `${rest}; ${TEN_BO_MARKER} ${t}` : `${TEN_BO_MARKER} ${t}`;
}

export function removeTenBoMarker(ghiChu: string): string {
  return String(ghiChu ?? '')
    .replace(/;?\s*Tên bố \(chưa nối\):\s*[^;\n]*/g, '')
    .replace(/^\s*;\s*/, '')
    .trim();
}

/**
 * Gợi ý bố cho người chưa nối: xuất đinh ở đời trước (hoặc mọi đời nếu chưa
 * rõ đời) có tên khớp "Tên bố" (bỏ dấu). Khớp đủ tên trước, khớp tên gọi
 * (chữ cuối) sau. Tối đa 5 gợi ý.
 */
export function suggestFathers(m: Member, members: Member[], tenBo?: string): Member[] {
  const name = boDau(tenBo ?? readTenBoMarker(m.ghi_chu));
  if (!name) return [];
  const last = name.split(' ').pop() ?? '';
  const pool = members.filter(
    (x) =>
      x.id !== m.id &&
      (x.vai_tro === 'xuat_dinh' || x.vai_tro === 'con_gai') &&
      (m.doi > 1 ? x.doi === m.doi - 1 : true),
  );
  const exact = pool.filter((x) => boDau(x.ho_ten) === name || boDau(x.ho_ten).endsWith(` ${name}`));
  const byLast = pool.filter(
    (x) => !exact.includes(x) && last.length > 0 && boDau(x.ho_ten).split(' ').pop() === last,
  );
  return [...exact, ...byLast].slice(0, 5);
}

/** Nhóm trùng tên trong cùng đời (bỏ dấu), nhóm ≥ 2 người. */
export function duplicateNameGroups(members: Member[]): { doi: number; name: string; ids: string[] }[] {
  const map = new Map<string, { doi: number; name: string; ids: string[] }>();
  for (const m of members) {
    if (!m.ho_ten.trim()) continue;
    const key = `${m.doi}|${boDau(m.ho_ten)}`;
    const g = map.get(key) ?? { doi: m.doi, name: tenDep(m), ids: [] };
    g.ids.push(m.id);
    map.set(key, g);
  }
  return [...map.values()]
    .filter((g) => g.ids.length > 1)
    .sort((a, b) => a.doi - b.doi || a.name.localeCompare(b.name, 'vi'));
}

/** Người cùng đời trùng tên với tên đang gõ (để cảnh báo khi thêm người). */
export function sameNameInDoi(members: Member[], hoTen: string, doi: number, exceptId?: string): Member[] {
  const key = boDau(hoTen);
  if (!key) return [];
  return members.filter((m) => m.id !== exceptId && m.doi === doi && boDau(m.ho_ten) === key);
}

/** Chỉ giữ link https:// (không nhận javascript:, http:…). */
export function safeMapLink(value: string): string {
  const v = String(value ?? '').trim();
  return /^https:\/\/[^\s]+$/i.test(v) ? v : '';
}
