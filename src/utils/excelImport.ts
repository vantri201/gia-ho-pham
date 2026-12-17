// Lệnh 013 bản 2 (mục 3): nhập gia phả từ file Excel mẫu (cột STT).
// Đọc cột theo TÊN tiêu đề, không theo vị trí. Chỉ THÊM người mới (chế độ A
// cây trống / B thêm vào cây có sẵn); không sửa, không xoá ai đã có.
// Kết quả đi qua màn hình So sánh như nhập CSV.
// Không dùng gói npm `xlsx` (SheetJS). Đọc .xlsx bằng `read-excel-file`.
import type { Member } from '../types/genealogy';
import { boDau, writeTenBoMarker } from './lineage';
import { parseCSV } from './csv';

export const EXCEL_MAX_BYTES = 2 * 1024 * 1024;
export const EXCEL_MAX_ROWS = 5000;
export const EXCEL_SHEET_NAME = 'NhapGiaPha';
export const EXCEL_TEMPLATE_URL = '/mau/mau-nhap-gia-pha.xlsx';

type ColKey =
  | 'stt'
  | 'ho_ten'
  | 'gioi_tinh'
  | 'doi'
  | 'bo'
  | 'ten_bo'
  | 'me'
  | 'chong'
  | 'nam_sinh'
  | 'trang_thai'
  | 'nam_mat'
  | 'ngay_gio'
  | 'biet_danh'
  | 'noi_an_tang'
  | 'ghi_chu';

/** Tiêu đề cột trong file mẫu (đúng thứ tự file mẫu). */
export const EXCEL_HEADERS: { key: ColKey; title: string; required?: boolean }[] = [
  { key: 'stt', title: 'STT *', required: true },
  { key: 'ho_ten', title: 'Họ và tên *', required: true },
  { key: 'gioi_tinh', title: 'Giới tính *', required: true },
  { key: 'doi', title: 'Đời' },
  { key: 'bo', title: 'Bố (STT)' },
  { key: 'ten_bo', title: 'Tên bố (nếu không biết STT)' },
  { key: 'me', title: 'Mẹ (STT)' },
  { key: 'chong', title: 'Chồng (STT)' },
  { key: 'nam_sinh', title: 'Năm sinh' },
  { key: 'trang_thai', title: 'Trạng thái' },
  { key: 'nam_mat', title: 'Năm mất' },
  { key: 'ngay_gio', title: 'Ngày giỗ âm' },
  { key: 'biet_danh', title: 'Biệt danh' },
  { key: 'noi_an_tang', title: 'Nơi an táng' },
  { key: 'ghi_chu', title: 'Ghi chú' },
];

const HEADER_PATTERNS: [ColKey, RegExp][] = [
  ['stt', /^stt\b/],
  ['ho_ten', /^ho (va )?ten\b/],
  ['gioi_tinh', /^gioi tinh\b/],
  ['ten_bo', /^ten bo\b/],
  ['bo', /^bo\b/],
  ['me', /^me\b/],
  ['chong', /^chong\b/],
  ['doi', /^doi\b/],
  ['nam_sinh', /^(nam|ngay) sinh\b/],
  ['trang_thai', /^trang thai\b/],
  ['nam_mat', /^(nam|ngay) mat\b/],
  ['ngay_gio', /^ngay gio\b/],
  ['biet_danh', /^biet danh\b/],
  ['noi_an_tang', /^noi an tang\b/],
  ['ghi_chu', /^ghi chu\b/],
];

export interface ExcelIssue {
  /** Dòng trong Excel (đếm từ 1, gồm cả dòng tiêu đề). 0 = cả file. */
  row: number;
  column?: string;
  message: string;
}

export interface ExcelImportResult {
  /** Người mới (chưa có trên cây). */
  added: Member[];
  /** Lỗi đỏ: khoá nút lưu. */
  errors: ExcelIssue[];
  /** Cảnh báo vàng: vẫn cho lưu. */
  warnings: ExcelIssue[];
  /** Số người không có Bố/Chồng, sẽ nằm ở hàng Chưa nối. */
  unlinkedCount: number;
}

export function formatIssue(i: ExcelIssue): string {
  if (i.row <= 0) return i.message;
  return `Dòng ${i.row} (Excel)${i.column ? `, cột ${i.column}` : ''}: ${i.message}`;
}

function normHeader(v: unknown): string {
  return boDau(String(v ?? '').replace(/\*/g, ' ')).replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Ô → chữ. Ô bị Excel đổi thành ngày: đọc theo giờ UTC. */
function cellText(v: unknown, kind: 'text' | 'gio' | 'nam'): { text: string; wasDate: boolean } {
  if (v === null || v === undefined) return { text: '', wasDate: false };
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return { text: '', wasDate: true };
    const d = pad2(v.getUTCDate());
    const m = pad2(v.getUTCMonth() + 1);
    const y = v.getUTCFullYear();
    return { text: kind === 'gio' ? `${d}/${m}` : `${d}/${m}/${y}`, wasDate: true };
  }
  if (typeof v === 'number') {
    return { text: Number.isInteger(v) ? String(v) : String(v), wasDate: false };
  }
  if (typeof v === 'boolean') return { text: v ? 'TRUE' : 'FALSE', wasDate: false };
  return { text: String(v).trim(), wasDate: false };
}

type Ref = { kind: 'none' } | { kind: 'stt'; stt: number } | { kind: 'id'; id: string } | { kind: 'bad'; raw: string };

function parseRef(raw: string, existingById: Map<string, Member>): Ref {
  const t = raw.trim();
  if (!t) return { kind: 'none' };
  const num = /^\s*(\d+)(?:\s*[-–—.:]|\s|$)/.exec(t);
  if (num) return { kind: 'stt', stt: parseInt(num[1], 10) };
  const idMatch = /^\s*(D\d+_\d+(?:_V\d+)?)\b/i.exec(t);
  if (idMatch) {
    const id = idMatch[1].toUpperCase();
    if (existingById.has(id)) return { kind: 'id', id };
  }
  return { kind: 'bad', raw: t };
}

interface Row {
  excelRow: number;
  stt: number;
  ho_ten: string;
  gioi_tinh: 'Nam' | 'Nu';
  doiCol: number | null;
  bo: Ref;
  me: Ref;
  chong: Ref;
  ten_bo: string;
  nam_sinh: string;
  trang_thai: Member['trang_thai'];
  nam_mat: string;
  ngay_gio: string;
  biet_danh: string;
  noi_an_tang: string;
  ghi_chu: string;
}

function gioiTinhOf(raw: string): 'Nam' | 'Nu' | null {
  const t = boDau(raw);
  if (t === 'nam' || t === 'trai' || t === 'm') return 'Nam';
  if (t === 'nu' || t === 'gai' || t === 'f') return 'Nu';
  return null;
}

/**
 * Đọc bảng (mảng dòng, dòng tiêu đề nằm trong 10 dòng đầu) thành người mới.
 * `existing`: cây hiện có, để nối vào người đã có (Bố ghi Mã như D6_012),
 * tính id không trùng và cảnh báo trùng tên.
 */
export function parseGiaPhaRows(rows: unknown[][], existing: Member[]): ExcelImportResult {
  const errors: ExcelIssue[] = [];
  const warnings: ExcelIssue[] = [];
  const result = (added: Member[] = [], unlinkedCount = 0): ExcelImportResult => ({ added, errors, warnings, unlinkedCount });

  // 1. Tìm dòng tiêu đề.
  let headerIdx = -1;
  const colOf = new Map<ColKey, number>();
  for (let r = 0; r < Math.min(rows.length, 10); r++) {
    const cells = rows[r] ?? [];
    const found = new Map<ColKey, number>();
    cells.forEach((c, i) => {
      const h = normHeader(c);
      if (!h) return;
      const hit = HEADER_PATTERNS.find(([, re]) => re.test(h));
      if (hit && !found.has(hit[0])) found.set(hit[0], i);
    });
    if (found.has('stt') && found.has('ho_ten')) {
      headerIdx = r;
      found.forEach((v, k) => colOf.set(k, v));
      break;
    }
  }
  if (headerIdx < 0) {
    errors.push({ row: 0, message: 'Không thấy dòng tiêu đề có cột "STT" và "Họ và tên". Hãy dùng file mẫu, không đổi tên cột.' });
    return result();
  }
  for (const h of EXCEL_HEADERS.filter((x) => x.required)) {
    if (!colOf.has(h.key)) errors.push({ row: headerIdx + 1, message: `Thiếu cột bắt buộc "${h.title}".` });
  }
  if (errors.length) return result();

  const title = (k: ColKey) => EXCEL_HEADERS.find((h) => h.key === k)!.title.replace(' *', '');
  const existingById = new Map(existing.map((m) => [m.id, m]));
  const get = (cells: unknown[], k: ColKey, kind: 'text' | 'gio' | 'nam', excelRow: number): string => {
    const i = colOf.get(k);
    if (i === undefined) return '';
    const { text, wasDate } = cellText(cells[i], kind);
    if (wasDate && text) {
      warnings.push({ row: excelRow, column: title(k), message: `Excel đã tự đổi ô này thành ngày (${text}), kiểm lại.` });
    }
    return text;
  };

  // 2. Đọc từng dòng.
  const dataRows = rows.slice(headerIdx + 1);
  const nonEmpty = dataRows.filter((cells) => (cells ?? []).some((c) => cellText(c, 'text').text !== ''));
  if (nonEmpty.length > EXCEL_MAX_ROWS) {
    errors.push({ row: 0, message: `File có ${nonEmpty.length} dòng, quá ${EXCEL_MAX_ROWS} dòng. Hãy chia thành nhiều file nhỏ.` });
    return result();
  }
  const parsed: Row[] = [];
  const bySTT = new Map<number, Row>();
  dataRows.forEach((cellsRaw, i) => {
    const cells = cellsRaw ?? [];
    const excelRow = headerIdx + 2 + i;
    if (!cells.some((c) => cellText(c, 'text').text !== '')) return;
    const sttRaw = get(cells, 'stt', 'text', excelRow);
    const stt = /^\d+$/.test(sttRaw) ? parseInt(sttRaw, 10) : NaN;
    const ho_ten = get(cells, 'ho_ten', 'text', excelRow).replace(/\s+/g, ' ');
    const gtRaw = get(cells, 'gioi_tinh', 'text', excelRow);
    const gt = gioiTinhOf(gtRaw);
    let bad = false;
    if (Number.isNaN(stt) || stt <= 0) {
      errors.push({ row: excelRow, column: 'STT', message: sttRaw ? `"${sttRaw}" không phải số. Ghi số nguyên, ví dụ 12.` : 'Chưa có STT. Ghi số nguyên, ví dụ 12.' });
      bad = true;
    } else if (bySTT.has(stt)) {
      errors.push({ row: excelRow, column: 'STT', message: `STT ${stt} bị trùng với dòng ${bySTT.get(stt)!.excelRow}. Mỗi người một STT riêng.` });
      bad = true;
    }
    if (!ho_ten) {
      errors.push({ row: excelRow, column: 'Họ và tên', message: 'Chưa có họ tên.' });
      bad = true;
    }
    if (!gt) {
      errors.push({ row: excelRow, column: 'Giới tính', message: gtRaw ? `"${gtRaw}" không hiểu. Ghi Nam hoặc Nữ.` : 'Chưa có giới tính. Ghi Nam hoặc Nữ.' });
      bad = true;
    }
    const doiRaw = get(cells, 'doi', 'text', excelRow);
    let doiCol: number | null = null;
    if (doiRaw) {
      if (/^\d+$/.test(doiRaw) && parseInt(doiRaw, 10) >= 1) doiCol = parseInt(doiRaw, 10);
      else errors.push({ row: excelRow, column: 'Đời', message: `"${doiRaw}" không phải số đời. Ví dụ 7.` });
    }
    const ttRaw = boDau(get(cells, 'trang_thai', 'text', excelRow));
    const nam_mat = get(cells, 'nam_mat', 'nam', excelRow);
    let trang_thai: Member['trang_thai'] = 'con_song';
    if (/mat|qua doi|liet sy/.test(ttRaw)) trang_thai = 'da_mat';
    else if (!ttRaw && nam_mat) trang_thai = 'da_mat';
    else if (ttRaw && !/song/.test(ttRaw)) {
      warnings.push({ row: excelRow, column: 'Trạng thái', message: `"${ttRaw}" không hiểu, tạm ghi Còn sống.` });
    }
    if (bad) return;
    const row: Row = {
      excelRow,
      stt,
      ho_ten,
      gioi_tinh: gt!,
      doiCol,
      bo: parseRef(get(cells, 'bo', 'text', excelRow), existingById),
      me: parseRef(get(cells, 'me', 'text', excelRow), existingById),
      chong: parseRef(get(cells, 'chong', 'text', excelRow), existingById),
      ten_bo: get(cells, 'ten_bo', 'text', excelRow),
      nam_sinh: get(cells, 'nam_sinh', 'nam', excelRow),
      trang_thai,
      nam_mat,
      ngay_gio: get(cells, 'ngay_gio', 'gio', excelRow),
      biet_danh: get(cells, 'biet_danh', 'text', excelRow).slice(0, 200),
      noi_an_tang: get(cells, 'noi_an_tang', 'text', excelRow).slice(0, 500),
      ghi_chu: get(cells, 'ghi_chu', 'text', excelRow),
    };
    parsed.push(row);
    bySTT.set(stt, row);
  });

  if (parsed.length === 0 && errors.length === 0) {
    errors.push({ row: 0, message: 'File chưa có người nào. Điền từ dòng dưới tiêu đề.' });
  }

  // 3. Kiểm Bố / Mẹ / Chồng.
  const refErr = (r: Row, col: string, ref: Ref): boolean => {
    if (ref.kind === 'bad') {
      errors.push({ row: r.excelRow, column: col, message: `"${ref.raw}" không phải STT trong file, cũng không phải người đã có trên cây.` });
      return true;
    }
    if (ref.kind === 'stt' && !bySTT.has(ref.stt)) {
      errors.push({ row: r.excelRow, column: col, message: `Không có ai mang STT ${ref.stt} trong file.` });
      return true;
    }
    if (ref.kind === 'stt' && ref.stt === r.stt) {
      errors.push({ row: r.excelRow, column: col, message: 'Không thể trỏ vào chính mình.' });
      return true;
    }
    return false;
  };
  const isMale = (ref: Ref): boolean | null => {
    if (ref.kind === 'stt') return bySTT.get(ref.stt)?.gioi_tinh === 'Nam';
    if (ref.kind === 'id') return existingById.get(ref.id)?.gioi_tinh === 'Nam';
    return null;
  };
  for (const r of parsed) {
    const bErr = refErr(r, 'Bố', r.bo);
    refErr(r, 'Chồng', r.chong);
    refErr(r, 'Mẹ', r.me);
    if (r.chong.kind !== 'none' && r.bo.kind !== 'none') {
      errors.push({ row: r.excelRow, column: 'Chồng', message: 'Một dòng không ghi cả Bố và Chồng. Vợ/dâu chỉ ghi Chồng; con ghi Bố.' });
    }
    if (r.chong.kind !== 'none' && r.gioi_tinh !== 'Nu') {
      errors.push({ row: r.excelRow, column: 'Chồng', message: 'Chỉ điền cột Chồng cho vợ/dâu (giới tính Nữ).' });
    }
    if ((r.chong.kind === 'stt' || r.chong.kind === 'id') && isMale(r.chong) === false) {
      errors.push({ row: r.excelRow, column: 'Chồng', message: 'Người ghi ở cột Chồng là Nữ. Kiểm lại STT.' });
    }
    if (!bErr && (r.bo.kind === 'stt' || r.bo.kind === 'id') && isMale(r.bo) === false) {
      errors.push({ row: r.excelRow, column: 'Bố', message: 'Người ghi ở cột Bố là Nữ. Kiểm lại STT.' });
    }
    if (r.me.kind === 'stt' || r.me.kind === 'id') {
      // Mẹ phải là vợ của Bố.
      let ok = false;
      if (r.me.kind === 'stt') {
        const me = bySTT.get(r.me.stt);
        if (me && me.chong.kind === 'stt' && r.bo.kind === 'stt') ok = me.chong.stt === r.bo.stt;
        if (me && me.chong.kind === 'id' && r.bo.kind === 'id') ok = me.chong.id === r.bo.id;
      } else {
        const me = existingById.get(r.me.id);
        ok = Boolean(me && r.bo.kind === 'id' && me.id_chong === r.bo.id);
      }
      if (!ok) {
        errors.push({ row: r.excelRow, column: 'Mẹ', message: 'Người ghi ở cột Mẹ không phải vợ của Bố. Kiểm lại STT.' });
      }
    }
  }
  if (errors.length) return result();

  // 4. Tính đời theo cây (không phụ thuộc thứ tự dòng).
  const doiOf = new Map<number, number>();
  const visiting = new Set<number>();
  const calcDoi = (r: Row): number | null => {
    if (doiOf.has(r.stt)) return doiOf.get(r.stt)!;
    if (visiting.has(r.stt)) return null;
    visiting.add(r.stt);
    let d: number | null = null;
    if (r.bo.kind === 'stt') {
      const p = calcDoi(bySTT.get(r.bo.stt)!);
      d = p === null ? null : p + 1;
    } else if (r.bo.kind === 'id') d = existingById.get(r.bo.id)!.doi + 1;
    else if (r.chong.kind === 'stt') d = calcDoi(bySTT.get(r.chong.stt)!);
    else if (r.chong.kind === 'id') d = existingById.get(r.chong.id)!.doi;
    else if (r.doiCol !== null) d = r.doiCol;
    else if (r.ten_bo) {
      // Chỉ có Tên bố bằng chữ: tính đời theo người Nam trùng đúng tên đó
      // (chỉ khi có đúng 1 người). Vẫn để ở hàng Chưa nối, tên bố dùng để gợi ý.
      const key = boDau(r.ten_bo);
      const inFile = parsed.filter((x) => x.gioi_tinh === 'Nam' && x.stt !== r.stt && boDau(x.ho_ten) === key);
      const inTree = existing.filter((m) => m.vai_tro === 'xuat_dinh' && boDau(m.ho_ten) === key);
      if (inFile.length + inTree.length === 1) {
        const p = inFile.length ? calcDoi(inFile[0]) : inTree[0].doi;
        if (p !== null) {
          d = p + 1;
          warnings.push({ row: r.excelRow, column: 'Đời', message: `Chưa ghi Đời, app tính đời ${d} theo Tên bố "${r.ten_bo}".` });
        }
      }
    }
    visiting.delete(r.stt);
    if (d !== null) doiOf.set(r.stt, d);
    return d;
  };
  for (const r of parsed) {
    const d = calcDoi(r);
    if (d === null) {
      if (r.bo.kind === 'none' && r.chong.kind === 'none') {
        errors.push({ row: r.excelRow, column: 'Đời', message: 'Trống cả Bố, Chồng và Đời. Ghi số đời, hoặc STT của bố.' });
      } else {
        errors.push({ row: r.excelRow, column: 'Bố', message: 'Bố/Chồng trỏ vòng tròn (người này lại là bố của bố mình). Kiểm lại STT.' });
      }
    } else if (r.doiCol !== null && r.doiCol !== d) {
      warnings.push({ row: r.excelRow, column: 'Đời', message: `Cột Đời ghi ${r.doiCol} nhưng theo Bố/Chồng là đời ${d}. App dùng đời ${d}.` });
    }
  }
  if (errors.length) return result();

  // 5. Tạo id: con trước (đời nhỏ trước, theo thứ tự dòng), vợ sau.
  const usedIds = new Set(existing.map((m) => m.id));
  const maxByDoi = new Map<number, number>();
  for (const m of existing) {
    const mm = /^D(\d+)_(\d+)$/.exec(m.id);
    if (mm) {
      const d = parseInt(mm[1], 10);
      maxByDoi.set(d, Math.max(maxByDoi.get(d) ?? 0, parseInt(mm[2], 10)));
    }
  }
  const idOf = new Map<number, string>();
  const nonWives = parsed.filter((r) => r.chong.kind === 'none').sort((a, b) => doiOf.get(a.stt)! - doiOf.get(b.stt)! || a.excelRow - b.excelRow);
  for (const r of nonWives) {
    const d = doiOf.get(r.stt)!;
    let n = (maxByDoi.get(d) ?? 0) + 1;
    while (usedIds.has(`D${d}_${String(n).padStart(3, '0')}`)) n++;
    const id = `D${d}_${String(n).padStart(3, '0')}`;
    maxByDoi.set(d, n);
    usedIds.add(id);
    idOf.set(r.stt, id);
  }
  const refId = (ref: Ref): string => (ref.kind === 'stt' ? idOf.get(ref.stt) ?? '' : ref.kind === 'id' ? ref.id : '');
  const wives = parsed.filter((r) => r.chong.kind !== 'none').sort((a, b) => a.excelRow - b.excelRow);
  for (const r of wives) {
    const husband = refId(r.chong);
    let n = 1;
    while (usedIds.has(`${husband}_V${n}`)) n++;
    const id = `${husband}_V${n}`;
    usedIds.add(id);
    idOf.set(r.stt, id);
  }

  // 6. Thứ tự con: nối tiếp sau con đã có của bố, theo thứ tự dòng.
  const kidCount = new Map<string, number>();
  for (const m of existing) {
    if ((m.vai_tro === 'xuat_dinh' || m.vai_tro === 'con_gai') && m.id_bo) {
      kidCount.set(m.id_bo, Math.max(kidCount.get(m.id_bo) ?? 0, m.thu_tu || 0));
    }
  }
  const wifeNo = new Map<string, number>();
  for (const m of existing) if (m.vai_tro === 'vo_dau' && m.id_chong) wifeNo.set(m.id_chong, Math.max(wifeNo.get(m.id_chong) ?? 0, m.thu_tu || 0));

  let unlinkedCount = 0;
  const added: Member[] = [];
  for (const r of [...parsed].sort((a, b) => a.excelRow - b.excelRow)) {
    const id = idOf.get(r.stt)!;
    const isWife = r.chong.kind !== 'none';
    const vai_tro: Member['vai_tro'] = isWife ? 'vo_dau' : r.gioi_tinh === 'Nam' ? 'xuat_dinh' : 'con_gai';
    const id_bo = isWife ? '' : refId(r.bo);
    const id_chong = isWife ? refId(r.chong) : '';
    let thu_tu = 1;
    if (isWife) {
      thu_tu = (wifeNo.get(id_chong) ?? 0) + 1;
      wifeNo.set(id_chong, thu_tu);
    } else if (id_bo) {
      thu_tu = (kidCount.get(id_bo) ?? 0) + 1;
      kidCount.set(id_bo, thu_tu);
    }
    const doi = doiOf.get(r.stt)!;
    let ghi_chu = r.ghi_chu;
    if (!isWife && !id_bo && doi > 1) {
      unlinkedCount++;
      if (r.ten_bo) ghi_chu = writeTenBoMarker(ghi_chu, r.ten_bo);
    }
    added.push({
      id,
      ho_ten: r.ho_ten,
      vai_tro,
      gioi_tinh: r.gioi_tinh,
      doi,
      id_bo,
      id_chong,
      thu_tu,
      trang_thai: r.trang_thai,
      nam_sinh: r.nam_sinh,
      ngay_mat: r.trang_thai === 'da_mat' ? r.nam_mat : '',
      ngay_gio_am: r.ngay_gio,
      thong_tin_chong: '',
      nghe_nghiep: '',
      noi_cong_tac: '',
      hoc_vi: '',
      hoc_ham: '',
      giai_thuong: '',
      so_dien_thoai: '',
      dia_chi: '',
      ghi_chu,
      chua_xac_minh: false,
      id_me: isWife ? '' : refId(r.me),
      biet_danh: r.biet_danh,
      noi_an_tang: r.noi_an_tang,
      link_ban_do: '',
      xac_nhan: 'chua',
      xac_nhan_boi: '',
      xac_nhan_luc: null,
      version: 1,
    });
  }

  // 7. Cảnh báo trùng tên cùng đời (trong file và với cây có sẵn).
  const seen = new Map<string, Member>();
  for (const m of existing) seen.set(`${m.doi}|${boDau(m.ho_ten)}`, m);
  const rowOfId = new Map<string, number>();
  for (const r of parsed) rowOfId.set(idOf.get(r.stt)!, r.excelRow);
  for (const m of added) {
    const k = `${m.doi}|${boDau(m.ho_ten)}`;
    const prev = seen.get(k);
    if (prev) {
      const where = rowOfId.has(prev.id) ? `dòng ${rowOfId.get(prev.id)}` : 'người đã có trên cây';
      warnings.push({ row: rowOfId.get(m.id)!, column: 'Họ và tên', message: `Trùng tên với ${where} ở cùng đời ${m.doi}. Nếu là một người thì xoá bớt một dòng.` });
    } else seen.set(k, m);
  }
  if (unlinkedCount > 0) {
    warnings.push({ row: 0, message: `${unlinkedCount} người chưa có Bố. Lưu xong, họ nằm ở hàng "Chưa nối" để nối sau.` });
  }
  return result(added, unlinkedCount);
}

/** Đọc file người dùng chọn (.xlsx hoặc .csv) thành mảng dòng. */
export async function readImportFileRows(file: File): Promise<unknown[][]> {
  const name = file.name.toLowerCase();
  if (/\.(xls|xlsm|xlsb|ods|numbers)$/.test(name)) {
    throw new Error('App chỉ đọc file .xlsx hoặc .csv. Mở file bằng Excel, chọn Lưu thành .xlsx rồi tải lại.');
  }
  if (!/\.(xlsx|csv)$/.test(name)) {
    throw new Error('App chỉ đọc file .xlsx hoặc .csv. Hãy dùng file mẫu.');
  }
  if (file.size > EXCEL_MAX_BYTES) {
    throw new Error('File lớn quá 2 MB. Hãy xoá ảnh trong file hoặc chia thành nhiều file nhỏ.');
  }
  if (name.endsWith('.csv')) {
    return parseCSV((await file.text()).replace(/^﻿/, ''));
  }
  const { default: readXlsxFile } = await import('read-excel-file/browser');
  const sheets = await readXlsxFile(file);
  const pick =
    sheets.find((s) => s.sheet === EXCEL_SHEET_NAME) ??
    sheets.find((s) => s.data.slice(0, 10).some((row) => row.some((c) => /^stt\b/.test(normHeader(c))))) ??
    sheets[0];
  if (!pick) throw new Error('File không có trang nào.');
  return pick.data as unknown[][];
}
