// Lệnh CL 012 — kiểm tự động "Xuất bản in gia phả" hàng ngang (chỉ đọc).
// Dùng: node scripts/kiem-ban-in-nha-tho.mjs [file.json|file.csv] (mặc định seed họ Mẫu)
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(mkdtempSync(join(tmpdir(), 'rowposter-')), 'posterRowLayout.mjs');
execFileSync(join(root, 'node_modules/.bin/esbuild'), [
  join(root, 'src/utils/posterRowLayout.ts'), '--bundle', '--format=esm', `--outfile=${out}`,
], { stdio: 'pipe' });
const R = await import(pathToFileURL(out).href);
// Mặc định đọc seed họ Mẫu data/gia-pha-mau.csv; truyền tham số file .json
// (mảng members) hoặc .csv khác để kiểm dữ liệu khác.
const inputPath = process.argv[2] ?? join(root, 'data/gia-pha-mau.csv');
function loadMembers(path) {
  const raw = readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
  if (path.endsWith('.json')) return JSON.parse(raw);
  const rows = [];
  let row = [], cell = '', inQuotes = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i], next = raw[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') { cell += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cell += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') { row.push(cell.trim()); cell = ''; }
    else if (ch === '\n') { row.push(cell.trim()); rows.push(row); row = []; cell = ''; }
    else if (ch !== '\r') cell += ch;
  }
  if (cell || row.length) { row.push(cell.trim()); rows.push(row); }
  const headers = rows[0];
  return rows.slice(1).filter((r) => r.some((c) => c !== '')).map((cells) => {
    const o = {};
    headers.forEach((h, i) => (o[h] = (cells[i] ?? '').trim()));
    o.doi = Number(o.doi);
    o.thu_tu = Number(o.thu_tu);
    o.chua_xac_minh = o.chua_xac_minh === '1';
    o.version = 1;
    return o;
  });
}
const members = loadMembers(inputPath);
console.log(`Dữ liệu kiểm: ${inputPath} — ${members.length} người, đời ${Math.min(...members.map((m) => m.doi))}–${Math.max(...members.map((m) => m.doi))}`);

const m = R.measureRowPoster(members);
console.log('Bảng bước 5 (khổ khoá 120×240, vùng cây 216,0×88,6cm):');
for (const r of m.rows)
  console.log(`  ${r.key}: ngang ${r.needWcm.toFixed(1)}/${r.haveWcm.toFixed(1)}cm, cao ${r.needHcm.toFixed(1)}/${r.haveHcm.toFixed(1)}cm, ô chuẩn ${r.stdBoxW5}mm, chữ cap tên/phụ ${r.minMainCap.toFixed(2)}/${r.minSubCap.toFixed(2)}mm, cắt ${r.crossings} — ${r.fits ? 'VỪA' : 'KHÔNG VỪA'}`);
if (!m.chosen) { console.log('KHÔNG DÒNG NÀO VỪA — dừng theo lệnh 012'); process.exit(1); }
const row = m.rows.find((r) => r.key === m.chosenKey);
const L = R.layoutRowPoster(members, m.chosen);
console.log(`Dòng chọn: ${row.key} (${row.label}); font=${L.font}; gom hàng: ${L.groupedRows.join(',') || 'không'}`);
console.log(`Bề ngang hàng rộng nhất ${L.needW.toFixed(1)}mm/${L.haveW}mm, cao cần (đã dãn) ${L.needH.toFixed(1)}mm/${L.haveH}mm; khoảng cách nhà ${L.houseGapMm.toFixed(2)}mm`);
console.log(`Khối gom còn lại: ${L.groupedBlocks.count} khối/${L.groupedBlocks.persons} người (cỡ ${L.groupedBlocks.sizes.join(',')}), ban đầu ${L.groupedBlocks.initialCount} khối/${L.groupedBlocks.initialPersons} người, tất cả không có con: ${L.groupedBlocks.allLeaf ? 'ĐÚNG' : 'SAI'}`);
console.log(`Độ lệch TRƯỚC lặp dưới-lên/trên-xuống (mm): ${Object.entries(L.deviationBefore).map(([d, v]) => `đời ${d} TB ${v.avg.toFixed(0)}/max ${v.max.toFixed(0)}`).join('; ')}`);
console.log(`Độ lệch SAU lặp (mm): ${Object.entries(L.deviation).map(([d, v]) => `đời ${d} TB ${v.avg.toFixed(0)}/max ${v.max.toFixed(0)}`).join('; ')}`);
console.log(`Số tầng mỗi khe: ${Object.entries(L.tiersByGap).map(([d, v]) => `${d}→${Number(d) + 1}:${v}`).join(' ')}; chỗ cắt đếm đúng trước xếp tầng tô-pô (tô màu khoảng) ${L.crossingsBeforeTierOrder} (${Object.entries(L.crossingsBeforeTierOrderByGap).map(([d, v]) => `${d}→${Number(d) + 1}:${v}`).join(' ')}), sau xếp tô-pô ${L.crossings} (${Object.entries(L.crossingsByGap).map(([d, v]) => `${d}→${Number(d) + 1}:${v}`).join(' ')})`);
console.log(`Chiều cao khe đời (mm): ${Object.entries(L.gapHeights).map(([d, v]) => `${d}→${Number(d) + 1}:${v.toFixed(2)}`).join(' ')}; tổng khe ${Object.values(L.gapHeights).reduce((a, b) => a + b, 0).toFixed(2)}mm`);
for (const g of [4, 5, 6, 7]) {
  const ls = L.lines.filter((l) => l.gapDoi === g);
  if (!ls.length) continue;
  const bandBelow = L.bands.find((b) => b.doi === g + 1);
  const bandAbove = L.bands.find((b) => b.doi === g);
  const lastBusY = Math.max(...ls.map((l) => l.busY));
  const firstBusY = Math.min(...ls.map((l) => l.busY));
  console.log(`Khe ${g}→${g + 1}: busY tầng đầu ${firstBusY.toFixed(2)} (cách đáy hàng trên ${(firstBusY - (bandAbove.y + bandAbove.h)).toFixed(2)}mm), busY tầng cuối ${lastBusY.toFixed(2)} (cách nóc hàng dưới ${(bandBelow.y - lastBusY).toFixed(2)}mm)`);
}

let allPass = true;
const check = (name, ok, detail) => { console.log(`${ok ? 'ĐẠT' : 'KHÔNG ĐẠT'} — ${name}: ${detail}`); if (!ok) allPass = false; };
const segs = [];
for (const line of L.lines) for (const s of line.segments)
  segs.push({ ...s, parentId: line.parentId, color: line.color, gapDoi: line.gapDoi });
const isV = (s) => s.x1 === s.x2;
const overlap1d = (a1, a2, b1, b2) => Math.min(Math.max(a1, a2), Math.max(b1, b2)) - Math.max(Math.min(a1, a2), Math.min(b1, b2));

// 1. Đoạn trùng nhau (cùng phương, cùng đường thẳng, có phần chung).
let coincident = 0;
for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
  const a = segs[i], b = segs[j];
  if (a.parentId === b.parentId) continue;
  if (isV(a) && isV(b) && Math.abs(a.x1 - b.x1) < 0.01 && overlap1d(a.y1, a.y2, b.y1, b.y2) > 0.01) coincident++;
  if (!isV(a) && !isV(b) && Math.abs(a.y1 - b.y1) < 0.01 && overlap1d(a.x1, a.x2, b.x1, b.x2) > 0.01) coincident++;
}
check('Cặp đoạn line trùng nhau = 0', coincident === 0, `${coincident} cặp`);

// 2. Line qua phần trong ô/chữ (điểm nối mép ô không tính).
let through = 0;
for (const s of segs) for (const b of L.boxes) {
  const eps = 0.05;
  if (isV(s)) {
    if (s.x1 > b.x + eps && s.x1 < b.x + b.w - eps
      && overlap1d(s.y1, s.y2, b.y + eps, b.y + b.h - eps) > 0) through++;
  } else if (s.y1 > b.y + eps && s.y1 < b.y + b.h - eps
    && overlap1d(s.x1, s.x2, b.x + eps, b.x + b.w - eps) > 0) through++;
}
check('Đoạn line qua phần trong ô/chữ = 0', through === 0, `${through} chỗ`);

// 3. Đoạn ngang chồng khoảng ngang: khác cao độ, cách ≥7mm (bus gom
// dưới khe theo Vr5, nới thoáng anh Hán 16/12 17:39 + 17:54).
const buses = L.lines.map((l) => ({ x0: l.busX0, x1: l.busX1, y: l.busY, gapDoi: l.gapDoi, parentId: l.parentId }));
let busBad = 0, minTierStep = Infinity;
for (let i = 0; i < buses.length; i++) for (let j = i + 1; j < buses.length; j++) {
  const a = buses[i], b = buses[j];
  if (a.gapDoi !== b.gapDoi) continue;
  if (overlap1d(a.x0, a.x1, b.x0, b.x1) > 0.01) {
    minTierStep = Math.min(minTierStep, Math.abs(a.y - b.y));
    if (Math.abs(a.y - b.y) < 7 - 0.01) busBad++;
  }
}
check('Đoạn ngang chồng khoảng ngang cách nhau ≥7mm', busBad === 0,
  `${busBad} cặp vi phạm, khoảng tầng nhỏ nhất ${Number.isFinite(minTierStep) ? minTierStep.toFixed(2) : '—'}mm`);

// 4. Đoạn dọc chồng khoảng cao: cách nhau ≥2mm theo phương ngang.
const verts = segs.filter(isV);
let vertBad = 0, minVertSep = Infinity;
for (let i = 0; i < verts.length; i++) for (let j = i + 1; j < verts.length; j++) {
  const a = verts[i], b = verts[j];
  if (a.parentId === b.parentId) continue;
  if (overlap1d(a.y1, a.y2, b.y1, b.y2) > 0.01) {
    minVertSep = Math.min(minVertSep, Math.abs(a.x1 - b.x1));
    if (Math.abs(a.x1 - b.x1) < 2 - 0.01) vertBad++;
  }
}
check('Đoạn dọc chồng khoảng cao cách nhau ≥2mm', vertBad === 0,
  `${vertBad} cặp vi phạm, khoảng nhỏ nhất ${Number.isFinite(minVertSep) ? minVertSep.toFixed(2) : '—'}mm`);

// 5. Mọi chỗ cắt dọc×ngang khác màu; nhà kề nhau khác họ màu đỏ/xanh.
// Đếm cắt ĐÚNG (mục 0b): đoạn dọc thật sự đi qua cao độ đường ngang.
let crossCount = 0, crossSameColor = 0, crossSameFamily = 0;
const trueCrossings = [];
for (const a of L.lines) for (const b of L.lines) {
  if (a === b || a.gapDoi !== b.gapDoi) continue;
  for (const seg of a.segments.filter(isV)) {
    const yLo = Math.min(seg.y1, seg.y2), yHi = Math.max(seg.y1, seg.y2);
    if (seg.x1 > b.busX0 + 0.01 && seg.x1 < b.busX1 - 0.01 && b.busY > yLo + 0.01 && b.busY < yHi - 0.01) {
      crossCount++;
      if (a.color === b.color) crossSameColor++;
      if (a.colorFamily === b.colorFamily) crossSameFamily++;
      trueCrossings.push({
        a: a.parentId, b: b.parentId, gapDoi: a.gapDoi, x: seg.x1, y: b.busY,
        endDist: Math.min(seg.x1 - b.busX0, b.busX1 - seg.x1, b.busY - yLo, yHi - b.busY),
      });
    }
  }
}
let adjBad = 0;
for (const gapDoi of Object.keys(L.tiersByGap).map(Number)) {
  const houses = L.lines.filter((l) => l.gapDoi === gapDoi);
  for (let i = 1; i < houses.length; i++)
    if (!houses[i].motherLink && !houses[i - 1].motherLink
      && houses[i].colorFamily === houses[i - 1].colorFamily) adjBad++;
}
check('Mọi chỗ cắt là hai nhà khác màu; nhà kề đỏ/xanh xen kẽ',
  crossSameColor === 0 && adjBad === 0,
  `tổng cắt đúng ${crossCount}, cùng màu ${crossSameColor}, cắt cùng họ màu khác sắc ${crossSameFamily}, kề cùng họ màu ${adjBad}`);

// 5b. (1c) Số chỗ cắt bản in gia phả = 0, hoặc bằng đúng số cặp không
// tránh được (liệt kê từng cặp).
const unavoidable = L.unavoidableCrossPairs ?? [];
check('(1c) Số chỗ cắt line = 0 (hoặc đúng số cặp không tránh được)',
  crossCount === 0 || (unavoidable.length > 0 && crossCount <= unavoidable.length),
  crossCount === 0
    ? `0 chỗ cắt, cặp không tránh được ${unavoidable.length}`
    : `${crossCount} chỗ cắt, cặp không tránh được: ${unavoidable.map((u) => `khe ${u.gapDoi}→${u.gapDoi + 1} nhà ${u.a}×${u.b}`).join('; ')}`);

// 6. Ô không chồng; anh em đời 1–4 khe ≥3mm, đời 5+ chung khung chia cột
// khe 0mm (Vr5, anh Hán 16/12), khác nhà ≥6mm.
let boxOverlap = 0, gapBad = 0, minSiblingGap = Infinity, minHouseGap = Infinity;
const byDoi = new Map();
for (const b of L.boxes) { const a = byDoi.get(b.doi) ?? []; a.push(b); byDoi.set(b.doi, a); }
for (const [, rowBoxes] of byDoi) {
  const sorted = [...rowBoxes].sort((a, b) => a.x - b.x);
  for (let i = 1; i < sorted.length; i++) {
    const gap = sorted[i].x - (sorted[i - 1].x + sorted[i - 1].w);
    if (gap < -0.01) boxOverlap++;
    const sameHouse = sorted[i].parentId && sorted[i].parentId === sorted[i - 1].parentId;
    if (sameHouse) { minSiblingGap = Math.min(minSiblingGap, gap); const need = sorted[i].doi >= 5 ? 0 : 3; if (gap < need - 0.01 || (sorted[i].doi >= 5 && gap > 0.01)) gapBad++; }
    else { minHouseGap = Math.min(minHouseGap, gap); if (gap < 6 - 0.01) gapBad++; }
  }
}
check('Ô không chồng; khe anh em đời 1–4 ≥3mm, đời 5+ chung khung 0mm, khác nhà ≥6mm', boxOverlap === 0 && gapBad === 0,
  `chồng ${boxOverlap}, vi phạm khe ${gapBad}, khe anh em nhỏ nhất ${minSiblingGap.toFixed(2)}mm, khác nhà nhỏ nhất ${minHouseGap.toFixed(2)}mm`);

// 7. Đủ người đúng 1 lần; thứ tự anh em thu_tu; thứ tự nhà theo hàng trên.
const seen = new Map();
for (const b of L.boxes) for (const p of b.persons) {
  seen.set(p.member.id, (seen.get(p.member.id) ?? 0) + 1);
  for (const w of p.wives) seen.set(w.id, (seen.get(w.id) ?? 0) + 1);
}
const dup = [...seen.values()].filter((v) => v !== 1).length;
let orderBad = 0;
const personSeqByDoi = new Map();
for (const [doi, rowBoxes] of byDoi)
  personSeqByDoi.set(doi, [...rowBoxes].sort((a, b) => a.x - b.x).flatMap((b) => b.persons.map((p) => p.member)));
for (const [doi, seq] of personSeqByDoi) {
  const byParent = new Map();
  for (const person of seq) {
    if (!person.id_bo) continue;
    const a = byParent.get(person.id_bo) ?? []; a.push(person); byParent.set(person.id_bo, a);
  }
  for (const [, kids] of byParent)
    for (let i = 1; i < kids.length; i++) {
      const prevDau = kids[i - 1].vai_tro === 'vo_dau' && !kids[i - 1].id_chong ? 1 : 0;
      const curDau = kids[i].vai_tro === 'vo_dau' && !kids[i].id_chong ? 1 : 0;
      if (prevDau > curDau || (prevDau === curDau && kids[i - 1].thu_tu > kids[i].thu_tu)) orderBad++;
    }
  // Thứ tự nhà: cha xuất hiện lần đầu theo đúng thứ tự cha ở hàng trên.
  const parentSeq = personSeqByDoi.get(doi - 1) ?? [];
  const parentRank = new Map(parentSeq.map((p, i) => [p.id, i]));
  let lastRank = -1;
  const seenParents = new Set();
  for (const person of seq) {
    if (!person.id_bo || seenParents.has(person.id_bo) || !parentRank.has(person.id_bo)) continue;
    seenParents.add(person.id_bo);
    if (parentRank.get(person.id_bo) < lastRank) orderBad++;
    lastRank = Math.max(lastRank, parentRank.get(person.id_bo));
  }
}
check('Đủ người đúng 1 lần; thứ tự anh em + thứ tự nhà đúng',
  seen.size === members.length && dup === 0 && orderBad === 0,
  `${seen.size}/${members.length} người, trùng/thiếu ${dup + Math.abs(members.length - seen.size)}, sai thứ tự ${orderBad}`);

// 8. Chữ vừa ô; cỡ chữ nhỏ nhất ≥ mức dòng đã chọn.
let textOverflow = 0, heightOverflow = 0;
for (const b of L.boxes) {
  const innerW = b.w - 2 * 1.5;
  for (const line of b.textLines)
    if (R.textWidthMm(line.text, line.fontMm, m.chosen) > innerW + 0.01) textOverflow++;
  // Chiều cao chữ từng người không vượt phần ô của người đó.
  b.persons.forEach((p, i) => {
    const lines = b.textLines.filter((l) => l.memberId === p.member.id
      || p.wives.some((w) => w.id === l.memberId));
    const h = 4 + lines.reduce((s, l) => s + (l.lineHeightMm ?? l.fontMm * 1.25) + l.gapBeforeMm, 0);
    const top = b.personTops[i];
    const bottom = i + 1 < b.personTops.length ? b.personTops[i + 1] - 2 : b.y + b.h;
    if (top + h > bottom + 0.01 && b.kind === 'block') heightOverflow++;
    if (b.kind === 'box' && h > b.h + 0.01) heightOverflow++;
  });
}
const capFloorMain = row.key.startsWith('cond-ha-chu') ? 3.4 : 4.14;
const capFloorSub = row.key.startsWith('cond-ha-chu') ? 2.8 : 3.11;
check('Không dòng chữ rộng hơn ô/tràn đáy; cỡ chữ nhỏ nhất ≥ mức đã chọn',
  textOverflow === 0 && heightOverflow === 0
    && L.minMainCap >= capFloorMain - 0.01 && L.minSubCap >= capFloorSub - 0.01,
  `tràn rộng ${textOverflow}, tràn cao ${heightOverflow}, cap tên ${L.minMainCap.toFixed(2)}mm, cap phụ ${L.minSubCap.toFixed(2)}mm`);

// 8b. Chữ không tràn khi VẼ THẬT: khối cột dọc chia chiều cao theo nội
// dung từng người (posterRowDraw), phần của mỗi người phải chứa đủ dòng
// của người đó; lề ngang mỗi bên của mọi dòng ≥1mm (đo font thật).
// Bắt lỗi một ô vợ chồng đời sâu tràn năm 2004 dưới đáy ô (14/12)
// mà mục 8 cũ không thấy vì đo theo personTops tự nhiên, không theo slot vẽ.
{
  let slotOverflow = 0, minSideMargin = Infinity, marginInfo = '';
  for (const b of L.boxes) {
    for (const line of b.textLines) {
      const mg = (b.w - R.textWidthMm(line.text, line.fontMm, m.chosen)) / 2;
      if (mg < minSideMargin) { minSideMargin = mg; marginInfo = `${b.id} "${line.text}"`; }
    }
    if (b.kind !== 'block') continue;
    const naturals = b.persons.map((p) => {
      const ids = new Set([p.member.id, ...p.wives.map((w) => w.id)]);
      const lines = b.textLines.filter((l) => ids.has(l.memberId));
      return { id: p.member.id, total: lines.reduce((s, l) => s + (l.lineHeightMm ?? l.fontMm * 1.25) + l.gapBeforeMm, 0) };
    });
    const naturalTotal = naturals.reduce((s, n) => s + n.total + 4, 0) + (b.persons.length - 1) * 2;
    const scale = b.h / naturalTotal;
    for (const n of naturals) {
      const slot = (n.total + 4) * scale;
      const start = Math.max(2, (slot - n.total) / 2);
      if (start + n.total > slot + 0.01) slotOverflow++;
    }
  }
  check('Chữ vẽ thật không tràn phần ô của từng người; lề ngang ≥1mm',
    slotOverflow === 0 && minSideMargin >= 1,
    `tràn slot ${slotOverflow} người, lề ngang nhỏ nhất ${minSideMargin.toFixed(2)}mm (${marginInfo})`);
}

// 9. Ô/line trong vùng cây; nhãn đời không chồng ô/line, không đè câu đối.
const z = L.zone;
const outBox = L.boxes.filter((b) => b.x < z.x - 0.01 || b.x + b.w > z.x + z.w + 0.01
  || b.y < z.y - 0.01 || b.y + b.h > z.y + z.h + 0.01).length;
const outLine = segs.filter((s) => Math.min(s.x1, s.x2) < z.x - 0.01 || Math.max(s.x1, s.x2) > z.x + z.w + 0.01
  || Math.min(s.y1, s.y2) < z.y - 0.01 || Math.max(s.y1, s.y2) > z.y + z.h + 0.01).length;
// Nhãn đời ô ngang (lệnh 023): hình chữ nhật w×h quanh (cx,cy).
const labelRect = (lb) => ({ x0: lb.cx - lb.w / 2, x1: lb.cx + lb.w / 2, y0: lb.cy - lb.h / 2, y1: lb.cy + lb.h / 2 });
const rectHitsBox = (r, b) => b.x < r.x1 - 0.01 && b.x + b.w > r.x0 + 0.01 && b.y < r.y1 - 0.01 && b.y + b.h > r.y0 + 0.01;
const rectHitsSeg = (r, s) => {
  // Đoạn trục ngang/dọc hay chéo: cắt Liang–Barsky với hình nới 0,5mm.
  const x0 = r.x0 - 0.5, x1 = r.x1 + 0.5, y0 = r.y0 - 0.5, y1 = r.y1 + 0.5;
  let t0 = 0, t1 = 1;
  const dx = s.x2 - s.x1, dy = s.y2 - s.y1;
  for (const [p, q] of [[-dx, s.x1 - x0], [dx, x1 - s.x1], [-dy, s.y1 - y0], [dy, y1 - s.y1]]) {
    if (p === 0) { if (q < 0) return false; continue; }
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
  }
  return true;
};
let labelHit = 0;
for (const lb of L.labels) {
  const r = labelRect(lb);
  labelHit += L.boxes.filter((b) => rectHitsBox(r, b)).length;
  labelHit += segs.filter((s) => rectHitsSeg(r, s)).length;
  if (r.x0 < 110 - 0.01) labelHit++; // đè cột câu đối trái
}
check('Mọi ô/line trong vùng cây; nhãn đời không chồng ô/line/câu đối',
  outBox === 0 && outLine === 0 && labelHit === 0,
  `ô ngoài ${outBox}, đoạn line ngoài ${outLine}, nhãn chạm ${labelHit}; vùng cây x=${z.x} y=${z.y} ${z.w}×${z.h}mm`);
{
  const offBand = L.labels.filter((lb) => {
    const b = L.bands.find((x) => x.doi === lb.doi);
    return !b || Math.abs(lb.cy - (b.y + b.h / 2)) > 0.01;
  });
  check('Nhãn đời ô ngang, cùng một cột (khung Gemini: cột cạnh chữ in sẵn ở tầm chữ), căn giữa dải đời (lệnh 023)',
    L.labels.every((lb) => lb.cx === R.genLabelCx(lb.cy)) && L.labels.every((lb) => lb.w > lb.h) && offBand.length === 0,
    `cột x: ${[...new Set(L.labels.map((lb) => lb.cx))].join(', ')}; lệch dải: ${offBand.map((lb) => lb.doi).join(',') || 'không'}`);
}

// 10. Vr5 nới thoáng: bus gom dưới khe — cách đáy hàng trên ≥6mm, cách
// nóc hàng dưới ≥5mm và tầng thấp nhất đúng 5mm (đoạn dọc phía con ngắn).
let busEdgeBad = 0, minBusEdge = Infinity;
for (const l of L.lines) {
  const above = L.bands.find((b) => b.doi === l.gapDoi);
  const below = L.bands.find((b) => b.doi === l.gapDoi + 1);
  const dTop = l.busY - (above.y + above.h);
  const dBot = below.y - l.busY;
  minBusEdge = Math.min(minBusEdge, dTop, dBot);
  if (dTop < 6 - 0.01 || dBot < 5 - 0.01) busEdgeBad++;
}
check('Mọi bus cách đáy hàng trên ≥6mm, nóc hàng con ≥5mm (Vr5 thoáng)', busEdgeBad === 0,
  `${busEdgeBad} đường vi phạm, khoảng hở nhỏ nhất ${minBusEdge.toFixed(2)}mm`);

// 11. Đoạn thả phía bố mẹ ≥6mm; phía con ngắn theo Vr5 nhưng ≥5mm.
let dropBad = 0, minDrop = Infinity;
// Đoạn thả = đoạn đầu (cha xuống) + các đoạn từ thứ 3 (xuống con); đoạn
// ngang điểm (cha-con thẳng hàng, 1 con) không phải đoạn thả.
for (const l of L.lines) l.segments.forEach((s, i) => {
  if (i === 1) return;
  const len = Math.abs(s.y2 - s.y1);
  minDrop = Math.min(minDrop, len);
  if (len < (i === 0 ? 6 : 5) - 0.01) dropBad++;
});
check('Đoạn thả bố mẹ ≥6mm, phía con ≥5mm (Vr5 thoáng)', dropBad === 0,
  `${dropBad} đoạn vi phạm, đoạn ngắn nhất ${minDrop.toFixed(2)}mm`);

// 12. Đầu mút line cách line nhà khác ≥3mm (chuẩn 0b; bước tầng bus 7mm) (chỗ cắt
// thật là giao điểm trong-trong, không phải đầu mút, nên không loại trừ).
const ptSegDist = (px, py, s) => {
  const dx = s.x2 - s.x1, dy = s.y2 - s.y1;
  const t = Math.max(0, Math.min(1, ((px - s.x1) * dx + (py - s.y1) * dy) / ((dx * dx + dy * dy) || 1)));
  return Math.hypot(px - (s.x1 + t * dx), py - (s.y1 + t * dy));
};
let endBad = 0, minEndDist = Infinity, minEndInfo = '';
for (const line of L.lines) {
  const pts = new Map();
  for (const s of line.segments) {
    pts.set(`${s.x1.toFixed(2)},${s.y1.toFixed(2)}`, [s.x1, s.y1]);
    pts.set(`${s.x2.toFixed(2)},${s.y2.toFixed(2)}`, [s.x2, s.y2]);
  }
  for (const [px, py] of pts.values()) for (const s of segs) {
    if (s.parentId === line.parentId) continue;
    const d = ptSegDist(px, py, s);
    if (d < minEndDist) { minEndDist = d; minEndInfo = `đầu mút nhà ${line.parentId} (${px.toFixed(1)},${py.toFixed(1)}) tới line nhà ${s.parentId}`; }
    if (d < 3 - 0.01) endBad++;
  }
}
check('Đầu mút line cách line nhà khác ≥3mm', endBad === 0,
  `${endBad} chỗ vi phạm, nhỏ nhất ${minEndDist.toFixed(2)}mm (${minEndInfo})`);

// 13. (0b) Chỗ cắt đúng cách đầu mút cả hai đoạn ≥3mm.
const crossEndBad = trueCrossings.filter((c) => c.endDist < 3 - 0.01);
const minCrossEnd = trueCrossings.length ? Math.min(...trueCrossings.map((c) => c.endDist)) : Infinity;
check('(0b) Chỗ cắt đúng cách đầu mút hai đoạn ≥3mm', crossEndBad.length === 0,
  `${trueCrossings.length} chỗ cắt đúng, ${crossEndBad.length} chỗ sát đầu mút, khoảng cách đầu mút nhỏ nhất ${Number.isFinite(minCrossEnd) ? minCrossEnd.toFixed(2) : '—'}mm`);

// 14. (0b) In 5 khoảng hở nhỏ nhất line–mép ô (không phải ô nhà đó).
const segRectDist = (s, b) => {
  const corners = [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]];
  const ptRect = (px, py) => Math.hypot(
    Math.max(b.x - px, 0, px - (b.x + b.w)),
    Math.max(b.y - py, 0, py - (b.y + b.h)),
  );
  let d = Math.min(ptRect(s.x1, s.y1), ptRect(s.x2, s.y2));
  for (const [cx, cy] of corners) d = Math.min(d, ptSegDist(cx, cy, s));
  // Đoạn cắt qua ô thì khoảng hở 0 (mục 2 đã kiểm riêng).
  if (isV(s) && s.x1 >= b.x && s.x1 <= b.x + b.w && overlap1d(s.y1, s.y2, b.y, b.y + b.h) > 0) d = 0;
  if (!isV(s) && s.y1 >= b.y && s.y1 <= b.y + b.h && overlap1d(s.x1, s.x2, b.x, b.x + b.w) > 0) d = 0;
  return d;
};
const gapsLineBox = [];
for (const line of L.lines) {
  const own = new Set([line.parentId, ...line.childIds]);
  for (const s of line.segments) for (const b of L.boxes) {
    if (own.has(b.id)) continue;
    // Chỉ xét ô ở hai hàng kề khe line (xa hơn thì khoảng hở luôn lớn).
    if (b.doi !== line.gapDoi && b.doi !== line.gapDoi + 1) continue;
    gapsLineBox.push({ d: segRectDist(s, b), line: line.parentId, box: b.id, gapDoi: line.gapDoi });
  }
}
gapsLineBox.sort((a, b) => a.d - b.d);
console.log(`(0b) 5 khoảng hở line–mép ô nhỏ nhất (không phải ô nhà đó): ${gapsLineBox.slice(0, 5).map((g) => `${g.d.toFixed(2)}mm line nhà ${g.line}–ô ${g.box} (khe ${g.gapDoi}→${g.gapDoi + 1})`).join('; ')}`);
check('Khoảng hở line–mép ô nhà khác ≥5mm (bus thoáng Vr5)', gapsLineBox[0].d >= 5 - 0.01,
  `nhỏ nhất ${gapsLineBox[0].d.toFixed(2)}mm`);

// Suất đinh/con trai không gom khối dọc, mỗi người ô riêng.
{
  const bad = L.boxes.filter((b) => b.persons.length > 1
    && b.persons.some((p) => p.member.vai_tro === 'xuat_dinh' && p.member.doi <= 4));
  const blocks = L.boxes.filter((b) => b.persons.length > 1);
  check('Suất đinh đời 1–4 không gom khối, mỗi người ô riêng', bad.length === 0,
    `${blocks.length} khối/${blocks.reduce((s, b) => s + b.persons.length, 0)} người, khối chứa suất đinh đời 1–4 ${bad.length}`);
}

// Cụ Tổ giữa hẳn + tâm từng hàng đời về giữa vùng cây.
{
  const zoneCx = L.zone.x + L.zone.w / 2;
  const centers = [];
  for (const d of [...new Set(L.boxes.map((b) => b.doi))].sort((a, b) => a - b)) {
    const row = L.boxes.filter((b) => b.doi === d);
    const lo = Math.min(...row.map((b) => b.x)), hi = Math.max(...row.map((b) => b.x + b.w));
    centers.push({ d, off: (lo + hi) / 2 - zoneCx });
  }
  const root = L.boxes.filter((b) => b.doi === Math.min(...L.boxes.map((b) => b.doi)));
  const rootOff = root.length === 1 ? root[0].x + root[0].w / 2 - zoneCx : Infinity;
  // Lệnh 023: chữ phóng textScale lần thì ô rộng theo, độ lệch do con xếp
  // dưới cha cũng tăng theo tỉ lệ đó, nên trần đời 6–8 = 35mm × textScale.
  const ts = Math.max(1, m.chosen.textScale ?? 1);
  check(`Cụ Tổ giữa vùng cây, tâm hàng đời 1–5 và đời cuối lệch ≤1mm, đời 6–8 lệch ≤${(35 * ts).toFixed(0)}mm (35mm × phóng chữ ${ts})`,
    Math.abs(rootOff) <= 1 && centers.every((c) => Math.abs(c.off) <= (c.d <= 5 || c.d === centers[centers.length - 1].d ? 1 : 35 * ts)),
    `Cụ Tổ lệch ${rootOff.toFixed(2)}mm; ${centers.map((c) => `đời ${c.d} ${c.off >= 0 ? '+' : ''}${c.off.toFixed(1)}mm`).join('; ')} (tâm vùng cây ${zoneCx}mm)`);
}

// Tiêu đề trong ô giấy cuộn thư + nhãn Đời không đè câu đối (CL 017 mục 1-2):
// đo chữ tiêu đề bằng bảng advance Barlow Semi Condensed như posterDraw vẽ.
{
  const TZ = R.POSTER_TITLE_ZONE, CZ = R.POSTER_COUPLET_ZONE;
  const rootM = [...members].sort((a, b) => a.doi - b.doi)[0];
  const surname = (rootM?.ho_ten ?? '').trim().split(/\s+/)[0].toUpperCase();
  const fit = (t) => { let s = 28; while (s > 10 && R.textWidthMm(t, s, { font: 'semi' }) > TZ.maxTextW) s -= 1; return s; };
  const size = Math.min(fit('GIA PHẢ DÒNG TỘC'), surname ? fit(`HỌ ${surname}`) : 28);
  const w1 = R.textWidthMm('GIA PHẢ DÒNG TỘC', size, { font: 'semi' });
  const w2 = surname ? R.textWidthMm(`HỌ ${surname}`, size, { font: 'semi' }) : 0;
  const titleOk = (TZ.x0 + TZ.x1) / 2 - w1 / 2 >= TZ.x0 && (TZ.x0 + TZ.x1) / 2 + w1 / 2 <= TZ.x1
    && (TZ.x0 + TZ.x1) / 2 - w2 / 2 >= TZ.x0 && (TZ.x0 + TZ.x1) / 2 + w2 / 2 <= TZ.x1
    && TZ.line1Y - size / 2 >= TZ.y0 && TZ.line2Y + size / 2 <= TZ.y1;
  check('Tiêu đề nằm trong ô giấy cuộn thư (x 1110-1310, y 125-195mm)', titleOk,
    `cỡ ${size}mm, dòng 1 rộng ${w1.toFixed(1)}mm (x ${((TZ.x0 + TZ.x1) / 2 - w1 / 2).toFixed(1)}-${((TZ.x0 + TZ.x1) / 2 + w1 / 2).toFixed(1)}), dòng 2 rộng ${w2.toFixed(1)}mm, tâm y ${TZ.line1Y}/${TZ.line2Y}mm`);
  // Lệnh 032: khung Gemini mới có chữ câu đối in sẵn tới y 373mm (x tới 126mm);
  // nhãn ở tầm đó đo hở tới mép chữ in sẵn, nhãn thấp hơn đo như cũ.
  const GEM = R.KHUNG_IN_CO_SAN_CHU ? R.POSTER_KHUNG_GEMINI_CAM[0] : null;
  const minLabelGap = Math.min(...L.labels.map((lb) => lb.cx - lb.w / 2
    - (GEM && lb.cy - lb.h / 2 < GEM.y1 ? GEM.x1 - 3 : CZ.leftTextX1)));
  if (R.KHUNG_IN_CO_SAN_CHU) {
    const segsG = L.lines.flatMap((ln) => ln.segments);
    const inCam = (x0, y0, x1, y1) => R.POSTER_KHUNG_GEMINI_CAM.some((c) => x0 < c.x1 && x1 > c.x0 && y0 < c.y1 && y1 > c.y0);
    const boxIn = L.boxes.filter((b) => inCam(b.x, b.y, b.x + b.w, b.y + b.h)).length;
    const lineIn = segsG.filter((g) => inCam(Math.min(g.x1, g.x2), Math.min(g.y1, g.y2), Math.max(g.x1, g.x2) + 0.01, Math.max(g.y1, g.y2) + 0.01)).length;
    const labelIn = L.labels.filter((lb) => inCam(lb.cx - lb.w / 2, lb.cy - lb.h / 2, lb.cx + lb.w / 2, lb.cy + lb.h / 2)).length;
    const labelHit = L.labels.filter((lb) => { const h = R.genLabelHits(lb.cx, lb.cy, L.boxes, segsG); return h.box + h.line > 0; }).length;
    check('Khung Gemini: ô, line, nhãn Đời không đè chữ câu đối in sẵn; nhãn không chạm ô/line',
      boxIn === 0 && lineIn === 0 && labelIn === 0 && labelHit === 0,
      `ô đè ${boxIn}, đoạn line đè ${lineIn}, nhãn đè ${labelIn}, nhãn chạm ô/line ${labelHit}; vùng chữ trái x 67-129, phải x 2271-2333, y 0-373mm`);
  }
  const minDoi = Math.min(...L.boxes.map((b) => b.doi));
  const rootTop = Math.min(...L.boxes.filter((b) => b.doi === minDoi).map((b) => b.y));
  check('Nhãn Đời cách mép chữ câu đối trái ≥3mm; ô Cụ Tổ top ≥265mm',
    minLabelGap >= 3 - 0.01 && rootTop >= 265 - 0.01,
    `hở nhãn nhỏ nhất ${minLabelGap.toFixed(1)}mm (chữ câu đối trái x ${CZ.leftTextX0}-${CZ.leftTextX1}, phải x ${CZ.rightTextX0}-${CZ.rightTextX1}), top ô Cụ Tổ ${rootTop.toFixed(1)}mm`);
  // Câu đối thật: đo từng từ in hoa, font semi 600 cùng cỡ vòng lặp posterDraw,
  // kiểm chữ nằm trong cột x 42-106 / 2294-2358 (không lấy sẵn hằng số).
  const coupletFit=(t)=>{const words=t.trim().split(/\s+/);const step=Math.min(72,600/words.length);let size=Math.min(40,step*0.72);
    const widest=(sz)=>Math.max(...words.map(w=>(R).textWidthMm(w.toUpperCase(),sz,{font:'semi'})));
    while(size>18&&widest(size)>CZ.maxTextW)size-=2;return{words,size,widest};};
  const fitL=coupletFit('Phúc Đức Tổ Tiên Gieo Trồng Từ Kiếp Trước');
  const fitR=coupletFit('Nhân Tâm Con Cháu Bồi Đắp Mãi Về Sau');
  const sharedSize=Math.min(fitL.size,fitR.size);
  const coupletCheck=(fit,cx,x0,x1)=>{const size=sharedSize;const w=fit.widest(size);
    return{size,w,ok:cx-w/2>=x0-0.01&&cx+w/2<=x1+0.01,word:fit.words.reduce((a,b)=>((R).textWidthMm(b.toUpperCase(),size,{font:'semi'})>(R).textWidthMm(a.toUpperCase(),size,{font:'semi'})?b:a)).toUpperCase()};};
  const cl=coupletCheck(fitL,CZ.leftCx,CZ.leftTextX0,CZ.leftTextX1);
  const cr=coupletCheck(fitR,CZ.rightCx,CZ.rightTextX0,CZ.rightTextX1);
  check('Câu đối từng từ in hoa nằm trong cột x 42-106 / 2294-2358',cl.ok&&cr.ok,
    `trái cỡ ${cl.size}mm từ rộng nhất ${cl.word} ${cl.w.toFixed(1)}mm x ${(CZ.leftCx-cl.w/2).toFixed(1)}-${(CZ.leftCx+cl.w/2).toFixed(1)}; phải cỡ ${cr.size}mm ${cr.word} ${cr.w.toFixed(1)}mm x ${(CZ.rightCx-cr.w/2).toFixed(1)}-${(CZ.rightCx+cr.w/2).toFixed(1)}`);

}

console.log(allPass ? 'KẾT LUẬN KIỂM: TẤT CẢ ĐẠT' : 'KẾT LUẬN KIỂM: CÓ MỤC KHÔNG ĐẠT');
process.exit(allPass ? 0 : 1);
