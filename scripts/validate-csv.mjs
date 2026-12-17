import fs from 'node:fs';
import path from 'node:path';
import { DATA_RULES, checkDataRules } from '../src/utils/dataRules.mjs';

// Nhận đường dẫn file CSV làm tham số; mặc định file bundle trong app.
//   node scripts/validate-csv.mjs [đường dẫn CSV]
const CSV_PATH = process.argv[2]
  ? path.resolve(process.cwd(), process.argv[2])
  : path.resolve(process.cwd(), 'data/gia-pha-mau.csv');
const EXPECTED_HEADERS = [
  'id', 'ho_ten', 'vai_tro', 'gioi_tinh', 'doi', 'id_bo', 'id_chong', 'thu_tu',
  'trang_thai', 'nam_sinh', 'ngay_mat', 'ngay_gio_am', 'thong_tin_chong',
  'nghe_nghiep', 'noi_cong_tac', 'hoc_vi', 'hoc_ham', 'giai_thuong',
  'so_dien_thoai', 'dia_chi', 'ghi_chu', 'chua_xac_minh', 'id_me'
];

function parseCSV(text) {
  const clean = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], cell = '', inQuotes = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i], next = clean[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') { cell += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cell += ch;
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === ',') { row.push(cell.trim()); cell = ''; }
      else if (ch === '\r' && next === '\n') { row.push(cell.trim()); rows.push(row); row = []; cell = ''; i++; }
      else if (ch === '\n') { row.push(cell.trim()); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) { row.push(cell.trim()); rows.push(row); }
  return rows.filter(r => r.some(c => c !== ''));
}

function extractYear(val) {
  const m = String(val || '').match(/\b(1[6-9]\d{2}|20\d{2})\b/);
  return m ? Number(m[1]) : null;
}

const raw = fs.readFileSync(CSV_PATH, 'utf8');
const rows = parseCSV(raw);
const headers = rows[0];
const errors = [];
const warnings = [];

// Lệnh 013: chấp nhận 23 cột (mẫu cũ) hoặc 26 cột (thêm biet_danh, noi_an_tang, link_ban_do).
const EXTRA_013 = ['biet_danh', 'noi_an_tang', 'link_ban_do'];
const headerOk =
  headers.length >= EXPECTED_HEADERS.length &&
  EXPECTED_HEADERS.every((h, i) => headers[i] === h) &&
  (headers.length === EXPECTED_HEADERS.length ||
    (headers.length === EXPECTED_HEADERS.length + EXTRA_013.length &&
      EXTRA_013.every((h, i) => headers[EXPECTED_HEADERS.length + i] === h)));
if (!headerOk) {
  errors.push(`Header CSV không khớp 23 cột chuẩn (hoặc 26 cột có biet_danh, noi_an_tang, link_ban_do).`);
}

const members = rows.slice(1).map((r, idx) => {
  const obj = { _line: idx + 2 };
  EXPECTED_HEADERS.forEach((h, i) => obj[h] = (r[i] ?? '').trim());
  return obj;
});

const byId = new Map();
for (const m of members) {
  if (!m.id) errors.push(`Dòng ${m._line}: Thiếu id.`);
  else if (byId.has(m.id)) errors.push(`Dòng ${m._line}: Trùng id "${m.id}".`);
  else byId.set(m.id, m);

  if (!m.ho_ten) errors.push(`Dòng ${m._line} (${m.id}): Thiếu ho_ten.`);
  if (!['xuat_dinh', 'vo_dau', 'con_gai'].includes(m.vai_tro)) {
    errors.push(`Dòng ${m._line} (${m.id}): vai_tro không hợp lệ "${m.vai_tro}".`);
  }
  if (!['Nam', 'Nu'].includes(m.gioi_tinh)) {
    errors.push(`Dòng ${m._line} (${m.id}): gioi_tinh không hợp lệ "${m.gioi_tinh}".`);
  }
  if (m.chua_xac_minh !== '' && m.chua_xac_minh !== '0' && m.chua_xac_minh !== '1') {
    errors.push(`Dòng ${m._line} (${m.id}): chua_xac_minh chỉ nhận "" / "0" / "1", gặp "${m.chua_xac_minh}".`);
  }
  const doi = Number(m.doi);
  if (!Number.isInteger(doi) || doi < 1) {
    errors.push(`Dòng ${m._line} (${m.id}): doi không hợp lệ "${m.doi}".`);
  }
}

const childOrderSet = new Set();
const wifeOrderSet = new Set();

for (const m of members) {
  const doi = Number(m.doi);
  if (m.vai_tro === 'vo_dau') {
    if (!m.id_chong || !byId.has(m.id_chong)) {
      errors.push(`Dòng ${m._line} (${m.id}): vo_dau thiếu hoặc sai id_chong "${m.id_chong}".`);
    } else {
      const h = byId.get(m.id_chong);
      if (h.vai_tro !== 'xuat_dinh') errors.push(`Dòng ${m._line} (${m.id}): id_chong "${m.id_chong}" không phải xuat_dinh.`);
      if (Number(h.doi) !== doi) errors.push(`Dòng ${m._line} (${m.id}): Lệch đời vợ (${doi}) - chồng (${h.doi}).`);
      const k = `${m.id_chong}::${m.thu_tu}`;
      if (wifeOrderSet.has(k)) errors.push(`Dòng ${m._line} (${m.id}): Trùng thu_tu vợ (${m.thu_tu}) của chồng ${m.id_chong}.`);
      wifeOrderSet.add(k);

      const yH = extractYear(h.nam_sinh), yW = extractYear(m.nam_sinh);
      if (yH && yW && Math.abs(yH - yW) > 35) {
        warnings.push(`Chênh tuổi vợ-chồng > 35: ${h.ho_ten} (${yH}) & ${m.ho_ten} (${yW}).`);
      }
    }
  } else if (doi > 1) {
    if (!m.id_bo || !byId.has(m.id_bo)) {
      errors.push(`Dòng ${m._line} (${m.id}): Đời ${doi} thiếu hoặc sai id_bo "${m.id_bo}".`);
    } else {
      const dad = byId.get(m.id_bo);
      if (dad.vai_tro === 'con_gai') {
        // Ngoại lệ phả đồ: con nối theo mẹ (con nối theo mẹ), ghi chú trong ghi_chu.
        warnings.push(`Nối theo mẹ (con_gai): ${m.ho_ten} (${m.id}) -> mẹ ${dad.ho_ten} (${dad.id}).`);
      } else if (dad.vai_tro !== 'xuat_dinh') errors.push(`Dòng ${m._line} (${m.id}): id_bo "${m.id_bo}" không phải xuat_dinh.`);
      if (Number(dad.doi) !== doi - 1) errors.push(`Dòng ${m._line} (${m.id}): Lệch đời con (${doi}) - bố (${dad.doi}).`);
      const k = `${m.id_bo}::${m.thu_tu}`;
      if (childOrderSet.has(k)) errors.push(`Dòng ${m._line} (${m.id}): Trùng thu_tu con (${m.thu_tu}) của bố ${m.id_bo}.`);
      childOrderSet.add(k);

      const yD = extractYear(dad.nam_sinh), yC = extractYear(m.nam_sinh);
      if (yD && yC && (yC - yD < 15 || yC - yD > 75)) {
        warnings.push(`Tuổi bố-con cần lưu ý (${yC - yD} tuổi): bố ${dad.ho_ten} (${yD}) → con ${m.ho_ten} (${yC}).`);
      }
    }
  }

  // Mẹ (id_me): nếu có phải là vợ (vo_dau) hoặc mẹ con_gai nối theo mẹ.
  // Mẹ không phải vợ của bố chỉ cảnh báo, không chặn build.
  if (m.id_me) {
    const mother = byId.get(m.id_me);
    if (!mother) {
      errors.push(`Dòng ${m._line} (${m.id}): id_me "${m.id_me}" không tồn tại trong danh sách.`);
    } else if (mother.id === m.id) {
      errors.push(`Dòng ${m._line} (${m.id}): id_me không được trỏ về chính mình.`);
    } else if (mother.vai_tro === 'vo_dau') {
      if (Number(mother.doi) !== doi - 1) {
        errors.push(`Dòng ${m._line} (${m.id}): Lệch đời con (${doi}) - mẹ ${mother.ho_ten} (${mother.doi}).`);
      }
      if (!m.id_bo || mother.id_chong !== m.id_bo) {
        warnings.push(`Mẹ không phải vợ của bố: con ${m.ho_ten} (${m.id}), mẹ ${mother.ho_ten} (${mother.id}), id_bo "${m.id_bo || '(trống)'}".`);
      }
    } else if (mother.vai_tro === 'con_gai' && m.id_bo === mother.id) {
      if (Number(mother.doi) !== doi - 1) {
        errors.push(`Dòng ${m._line} (${m.id}): Lệch đời con (${doi}) - mẹ ${mother.ho_ten} (${mother.doi}).`);
      }
    } else {
      errors.push(`Dòng ${m._line} (${m.id}): id_me "${m.id_me}" (${mother.ho_ten}) phải là vo_dau hoặc mẹ con_gai nối theo mẹ (id_bo trỏ về mẹ).`);
    }
    if (m.vai_tro === 'vo_dau') {
      warnings.push(`Vợ/con dâu có id_me (thường để trống): ${m.ho_ten} (${m.id}) -> ${m.id_me}.`);
    }
  }

  // Check birth <= death
  const yB = extractYear(m.nam_sinh), yM = extractYear(m.ngay_mat);
  if (yB && yM && yM < yB) {
    errors.push(`Dòng ${m._line} (${m.id}): Năm mất (${yM}) nhỏ hơn năm sinh (${yB}).`);
  }

  // Check cycle
  let cur = m, steps = 0;
  while (cur && cur.id_bo && steps < 20) {
    cur = byId.get(cur.id_bo);
    steps++;
    if (cur && cur.id === m.id) {
      errors.push(`Dòng ${m._line} (${m.id}): Phát hiện vòng lặp bố-con!`);
      break;
    }
  }
}

// Bảng quy tắc R1–R8 (module dùng chung src/utils/dataRules.mjs).
const ruleMembers = members.map((m) => ({
  ...m,
  doi: Number(m.doi),
  thu_tu: Number(m.thu_tu),
  chua_xac_minh: m.chua_xac_minh === '1',
}));
const ruleResult = checkDataRules(ruleMembers, {
  stats: {
    total: ruleMembers.length,
    alive: ruleMembers.filter((m) => m.trang_thai === 'con_song').length,
    dead: ruleMembers.filter((m) => m.trang_thai === 'da_mat').length,
  },
});
console.log('📋 Kiểm tra tự động R1–R8:');
for (const rule of DATA_RULES) {
  const n = ruleResult.counts[rule.code] ?? 0;
  const mark = n === 0 ? '✅' : rule.level === 'block' ? '❌' : '⚠️ ';
  console.log(`   ${mark} ${rule.code} (${rule.level === 'block' ? 'Chặn' : 'Cảnh báo'}): ${n} — ${rule.label}`);
}
for (const issue of ruleResult.issues) {
  if (issue.level === 'block') {
    errors.push(`[${issue.rule}] ${issue.memberName} (${issue.memberId}): ${issue.message}`);
  }
}

console.log(`✅ Đã kiểm tra ${members.length} thành viên.`);
if (warnings.length) {
  console.log(`⚠️  Cảnh báo (${warnings.length}) [không chặn build]:`);
  warnings.forEach(w => console.log('   -', w));
}
if (errors.length) {
  console.error(`❌ Lỗi nghiêm trọng (${errors.length}) [chặn build]:`);
  errors.forEach(e => console.error('   -', e));
  process.exit(1);
}