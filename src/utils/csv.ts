import {
  CSV_COLUMNS,
  OPTIONAL_CSV_COLUMNS,
  CsvColumnKey,
  GioiTinh,
  Member,
  PendingRequest,
  TrangThai,
  VaiTro,
} from '../types/genealogy';
import { normalizeHoTen } from './genealogyRules';

export function parseCSV(content: string): string[][] {
  const rows: string[][] = [];
  let current: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < content.length; i++) {
    const char = content[i];
    const next = content[i + 1];
    if (inQuotes) {
      if (char === '"') {
        if (next === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      current.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && next === '\n') i++;
      current.push(field);
      field = '';
      if (current.length > 1 || current[0] !== '') rows.push(current);
      current = [];
    } else {
      field += char;
    }
  }
  if (field !== '' || current.length > 0) {
    current.push(field);
    rows.push(current);
  }
  return rows;
}

/** Lệnh 013: chỉ giữ link bắt đầu bằng https:// (không nhận javascript:, http:...). */
export function safeLink(value: string): string {
  const v = (value ?? '').trim();
  return /^https:\/\/[^\s]+$/i.test(v) ? v : '';
}

export function parseCSVToMembers(content: string): {
  members: Member[];
  errors: string[];
  /** File có cột id_me (chuẩn 23 cột) hay không — file cũ 22 cột thì false. */
  hasIdMeColumn: boolean;
  /** Lệnh 013: cột nào trong 3 cột mới (biet_danh, noi_an_tang, link_ban_do) có trong file. */
  present013Columns?: string[];
} {
  const rows = parseCSV(content);
  if (rows.length === 0) return { members: [], errors: ['File CSV trống.'], hasIdMeColumn: false };
  const header = rows[0].map((h) => h.trim());
  // Chuẩn mới 23 cột; file cũ 22 cột thiếu id_me vẫn nhập được (mẹ mặc định trống).
  const optional = OPTIONAL_CSV_COLUMNS as unknown as string[];
  const required = (CSV_COLUMNS as unknown as string[]).filter((col) => !optional.includes(col));
  const missing = required.filter((col) => !header.includes(col));
  if (missing.length > 0) {
    return {
      members: [],
      errors: [`File CSV thiếu các cột bắt buộc (chuẩn 26 cột; file cũ 22–23 cột vẫn nhập được): ${missing.join(', ')}.`],
      hasIdMeColumn: header.includes('id_me'),
    };
  }
  const colIdx = Object.fromEntries(
    CSV_COLUMNS.map((col) => [col, header.indexOf(col)]),
  ) as Record<CsvColumnKey, number>;
  const members: Member[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  for (let line = 1; line < rows.length; line++) {
    const r = rows[line];
    if (r.every((c) => (c ?? '').trim() === '')) continue;
    const get = (k: CsvColumnKey) => (r[colIdx[k]] ?? '').trim();
    const id = get('id');
    if (!id) {
      errors.push(`Dòng ${line + 1}: thiếu thông tin định danh trong file.`);
      continue;
    }
    if (seen.has(id)) {
      errors.push(`Dòng ${line + 1}: ID "${id}" bị trùng.`);
      continue;
    }
    seen.add(id);
    const vaiTroRaw = get('vai_tro');
    const vai_tro: VaiTro =
      vaiTroRaw === 'vo_dau' ? 'vo_dau' : vaiTroRaw === 'con_gai' ? 'con_gai' : 'xuat_dinh';
    const gioiTinhRaw = get('gioi_tinh');
    const gioi_tinh: GioiTinh =
      gioiTinhRaw === 'Nu' || vai_tro !== 'xuat_dinh'
        ? gioiTinhRaw === 'Nam'
          ? 'Nam'
          : 'Nu'
        : 'Nam';
    const trangThaiRaw = get('trang_thai');
    // Khóa liên động: có ngày giỗ thì đã mất.
    const trang_thai: TrangThai =
      trangThaiRaw === 'da_mat' || get('ngay_gio_am').trim() ? 'da_mat' : 'con_song';
    members.push({
      id,
      ho_ten: normalizeHoTen(get('ho_ten')),
      vai_tro,
      gioi_tinh,
      doi: Math.max(1, parseInt(r[colIdx.doi] ?? '1', 10) || 1),
      id_bo: get('id_bo'),
      id_chong: get('id_chong'),
      thu_tu: Math.max(1, parseInt(get('thu_tu') || '1', 10) || 1),
      trang_thai,
      nam_sinh: get('nam_sinh'),
      ngay_mat: get('ngay_mat'),
      ngay_gio_am: get('ngay_gio_am'),
      thong_tin_chong: get('thong_tin_chong'),
      nghe_nghiep: get('nghe_nghiep'),
      noi_cong_tac: get('noi_cong_tac'),
      hoc_vi: get('hoc_vi'),
      hoc_ham: get('hoc_ham'),
      giai_thuong: get('giai_thuong'),
      so_dien_thoai: get('so_dien_thoai'),
      dia_chi: get('dia_chi'),
      ghi_chu: get('ghi_chu'),
      chua_xac_minh: get('chua_xac_minh') === '1' || get('chua_xac_minh').toLowerCase() === 'true',
      id_me: get('id_me'),
      biet_danh: colIdx.biet_danh >= 0 ? get('biet_danh') : '',
      noi_an_tang: colIdx.noi_an_tang >= 0 ? get('noi_an_tang') : '',
      link_ban_do: colIdx.link_ban_do >= 0 ? safeLink(get('link_ban_do')) : '',
      // CSV 23 cột không mang trạng thái xác nhận cả họ (mục 4) — mặc định
      // 'chua'; khi nhập file, app giữ nguyên trạng thái hiện tại theo ID.
      xac_nhan: 'chua',
      xac_nhan_boi: '',
      xac_nhan_luc: null,
      version: 1,
    });
  }
  return {
    members,
    errors,
    hasIdMeColumn: header.includes('id_me'),
    present013Columns: ['biet_danh', 'noi_an_tang', 'link_ban_do'].filter((c) => header.includes(c)),
  };
}

/** Parse the bundled CSV into members (used by the store to seed the app). */
export function parseMembersCsv(content: string): Member[] {
  const { members, errors } = parseCSVToMembers(content);
  if (errors.length > 0) {
    console.warn('[gia-pha] bundled CSV parse warnings:', errors);
  }
  return members;
}

function csvEscape(value: string | number | null | undefined): string {
  const s = String(value ?? '');
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function csvCell(value: string | number | boolean | null | undefined): string {
  if (typeof value === 'boolean') return value ? '1' : '';
  return csvEscape(value as string | number);
}

export function exportCSV(members: Member[], pendingRequests: PendingRequest[]): string {
  const header = CSV_COLUMNS.join(',');
  const rows = members.map((m) => {
    const line = CSV_COLUMNS.map((col) =>
      csvCell(
        col === 'ho_ten'
          ? normalizeHoTen(m.ho_ten)
          : (m[col as keyof Member] as string | number | boolean),
      ),
    );
    return line.join(',');
  });
  const pending = pendingRequests
    .filter((r) => r.status === 'PENDING')
    .map((r) => {
      const changes = r.changes ?? {};
      const get = (k: string) => {
        const d = changes[k];
        return d ? String(d.new ?? '') : '';
      };
      const base = [
        r.target_id ?? '',
        normalizeHoTen(get('ho_ten')),
        get('vai_tro'),
        get('gioi_tinh'),
        get('doi'),
        get('id_bo'),
        get('id_chong'),
        get('thu_tu'),
        get('trang_thai'),
        get('nam_sinh'),
        get('ngay_mat'),
        get('ngay_gio_am'),
        get('thong_tin_chong'),
        get('nghe_nghiep'),
        get('noi_cong_tac'),
        get('hoc_vi'),
        get('hoc_ham'),
        get('giai_thuong'),
        get('so_dien_thoai'),
        get('dia_chi'),
        get('ghi_chu'),
        get('chua_xac_minh'),
        get('id_me'),
        get('biet_danh'),
        get('noi_an_tang'),
        get('link_ban_do'),
      ];
      const pendingLine = base.map((v) => csvEscape(v)).join(',');
      return `#PENDING|$|${r.type}|${r.target_id ?? ''}|${r.by}|${r.ts}|${pendingLine}`;
    });
  return [header, ...rows, ...pending].join('\n');
}

export function downloadCSV(filename: string, content: string): void {
  const blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function parseExportFile(content: string): {
  members: Member[];
  pending: PendingRequest[];
  errors: string[];
} {  const lines = content.split('\n');
  const pendingLines = lines.filter((l) => l.startsWith('#PENDING|'));
  const csvContent = lines.filter((l) => !l.startsWith('#PENDING|')).join('\n');
  const { members, errors } = parseCSVToMembers(csvContent);
  const pending: PendingRequest[] = [];
  for (const line of pendingLines) {
    const parts = line.split('|');
    const [, reqId, type, targetId, by, ts, csvLine] = parts;
    const parsed = parseCSV(csvLine ?? '');
    const r = parsed[0] ?? [];
    const changes: Record<string, { old: string | number | null; new: string | number | null }> =
      {};
    const cols: CsvColumnKey[] = [
      'id',
      'ho_ten',
      'vai_tro',
      'gioi_tinh',
      'doi',
      'id_bo',
      'id_chong',
      'thu_tu',
      'trang_thai',
      'nam_sinh',
      'ngay_mat',
      'ngay_gio_am',
      'thong_tin_chong',
      'nghe_nghiep',
      'noi_cong_tac',
      'hoc_vi',
      'hoc_ham',
      'giai_thuong',
      'so_dien_thoai',
      'dia_chi',
      'ghi_chu',
      'chua_xac_minh',
      'id_me',
      'biet_danh',
      'noi_an_tang',
      'link_ban_do',
    ];
    cols.forEach((col, idx) => {
      const v = r[idx] ?? '';
      if (v !== '') changes[col] = { old: null, new: col === 'ho_ten' ? normalizeHoTen(v) : v };
    });
    pending.push({
      req_id: reqId,
      ts: parseInt(ts, 10) || 0,
      target_id: targetId || '',
      base_version: 1,
      type: type as 'add' | 'edit' | 'delete',
      note: '',
      by,
      changes,
      status: 'PENDING',
      created_at: new Date(parseInt(ts, 10) || 0).toISOString(),
    });
  }
  return { members, pending, errors };
}

/** Serialize members to the 26-column CSV (UTF-8 BOM for Excel). */
export function serializeMembersCsv(members: Member[]): string {
  const header = CSV_COLUMNS.join(',');
  const rows = members.map((m) => {
    const line = CSV_COLUMNS.map((col) =>
      csvCell(
        col === 'ho_ten'
          ? normalizeHoTen(m.ho_ten)
          : (m[col as keyof Member] as string | number | boolean),
      ),
    );
    return line.join(',');
  });
  return '\uFEFF' + [header, ...rows].join('\n');
}

/** Serialize a full backup (members + pending requests) as JSON. */
export function serializeBackupJson(members: Member[], requests: PendingRequest[]): string {
  return JSON.stringify(
    {
      version: 1,
      exportedAt: new Date().toISOString(),
      members: members.map((m) => ({ ...m, ho_ten: normalizeHoTen(m.ho_ten) })),
      requests: requests.map((r) =>
        r.changes?.ho_ten
          ? {
              ...r,
              changes: {
                ...r.changes,
                ho_ten: {
                  old: r.changes.ho_ten.old == null ? r.changes.ho_ten.old : normalizeHoTen(r.changes.ho_ten.old),
                  new: r.changes.ho_ten.new == null ? r.changes.ho_ten.new : normalizeHoTen(r.changes.ho_ten.new),
                },
              },
            }
          : r,
      ),
    },
    null,
    2,
  );
}

/** Parse a JSON backup produced by serializeBackupJson. */
export function parseBackupJson(text: string): {
  members: Member[];
  requests: PendingRequest[];
} {
  const data = JSON.parse(text) as {
    members?: unknown;
    requests?: unknown;
  };
  if (!data || !Array.isArray(data.members)) {
    throw new Error('File JSON không đúng định dạng sao lưu gia phả.');
  }
  const members = (data.members as Member[]).map((m) => ({
    ...m,
    ho_ten: normalizeHoTen(m.ho_ten),
    ...(String(m.ngay_gio_am || '').trim() && m.trang_thai !== 'da_mat'
      ? { trang_thai: 'da_mat' as TrangThai }
      : {}),
  }));
  const requests = (Array.isArray(data.requests) ? (data.requests as PendingRequest[]) : []).map(
    (r) =>
      r.changes?.ho_ten
        ? {
            ...r,
            changes: {
              ...r.changes,
              ho_ten: {
                old: r.changes.ho_ten.old == null ? r.changes.ho_ten.old : normalizeHoTen(r.changes.ho_ten.old),
                new: r.changes.ho_ten.new == null ? r.changes.ho_ten.new : normalizeHoTen(r.changes.ho_ten.new),
              },
            },
          }
        : r,
  );
  return { members, requests };
}

/** Trigger a browser download of text content. */
export function triggerFileDownload(content: string, filename: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
