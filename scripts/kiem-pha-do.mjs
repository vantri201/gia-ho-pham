// Lệnh CL 011 bước 6 — kiểm tự động phả đồ khổ lớn (chỉ đọc).
// Dùng: node scripts/kiem-pha-do.mjs [file.json|file.csv] (mặc định seed họ Mẫu)
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(mkdtempSync(join(tmpdir(), 'poster-')), 'posterLayout.mjs');
execFileSync(join(root, 'node_modules/.bin/esbuild'), [
  join(root, 'src/utils/posterLayout.ts'), '--bundle', '--format=esm', `--outfile=${out}`,
], { stdio: 'pipe' });
const PL = await import(pathToFileURL(out).href);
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
const m = PL.measurePoster(members);
const row = m.alternatives.find((a) => a.key === m.chosenKey);
for (const a of m.alternatives)
  console.log(`  ${a.key} (${a.label}): ngang ${a.needWcm.toFixed(1)}/${a.haveWcm.toFixed(1)}cm, cao ${a.needHcm.toFixed(1)}/${a.haveHcm.toFixed(1)}cm, ô chuẩn ${a.stdBoxW5}mm — ${a.fits ? 'VỪA' : 'KHÔNG VỪA'}`);
if (!row) { console.log('KHÔNG CÓ PHƯƠNG ÁN VỪA — không kiểm được bản vẽ'); process.exit(1); }
const opts = PL.posterChosenOptions(members) ?? { font: row.font, foldDoi: row.foldDoi, lineGapMm: row.foldDoi ? 20 : undefined, stretch: true };
const L = PL.layoutPoster(members, opts);
console.log(`Phương án: ${row.key} (${row.label}); opts=${JSON.stringify(opts)}; font=${L.font}; needW=${(L.needW/10).toFixed(1)}cm/${(L.haveW/10).toFixed(1)}cm; needH=${(L.needH/10).toFixed(1)}cm/${(L.haveH/10).toFixed(1)}cm; khe ngang=${L.gapMm.toFixed(2)}mm; khe line=${L.lineGapMm.toFixed(2)}mm`);

let allPass = true;
const check = (name, ok, detail) => { console.log(`${ok ? 'ĐẠT' : 'KHÔNG ĐẠT'} — ${name}: ${detail}`); if (!ok) allPass = false; };

// Đoạn thẳng vuông góc: giao nhau thật (cắt qua) giữa hai nhà khác nhau.
const segs = [];
for (const line of L.lines) for (const s of line.segments) segs.push({ ...s, parentId: line.parentId });
const cross = (a, b) => {
  const aV = a.x1 === a.x2, bV = b.x1 === b.x2;
  if (aV === bV) {
    // Song song: trùng đường chồng đoạn cũng tính là chồng line.
    if (aV && a.x1 === b.x1) {
      const lo = Math.max(Math.min(a.y1,a.y2), Math.min(b.y1,b.y2));
      const hi = Math.min(Math.max(a.y1,a.y2), Math.max(b.y1,b.y2));
      return hi > lo + 0.01;
    }
    if (!aV && a.y1 === b.y1) {
      const lo = Math.max(Math.min(a.x1,a.x2), Math.min(b.x1,b.x2));
      const hi = Math.min(Math.max(a.x1,a.x2), Math.max(b.x1,b.x2));
      return hi > lo + 0.01;
    }
    return false;
  }
  const v = aV ? a : b, h = aV ? b : a;
  const xIn = v.x1 > Math.min(h.x1,h.x2) + 0.01 && v.x1 < Math.max(h.x1,h.x2) - 0.01;
  const yIn = h.y1 > Math.min(v.y1,v.y2) + 0.01 && h.y1 < Math.max(v.y1,v.y2) - 0.01;
  return xIn && yIn;
};
let crossings = 0;
for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
  if (segs[i].parentId === segs[j].parentId) continue;
  if (cross(segs[i], segs[j])) crossings++;
}
check('Line hai nhà khác nhau cắt/chồng nhau = 0', crossings === 0, `${crossings} chỗ`);

// Line xuyên phần trong ô/khối (chạm mép điểm nối không tính).
let through = 0;
for (const s of segs) for (const b of L.boxes) {
  const eps = 0.05;
  if (s.x1 === s.x2) {
    if (s.x1 > b.x + eps && s.x1 < b.x + b.w - eps) {
      const lo = Math.max(Math.min(s.y1,s.y2), b.y + eps), hi = Math.min(Math.max(s.y1,s.y2), b.y + b.h - eps);
      if (hi > lo) through++;
    }
  } else if (s.y1 > b.y + eps && s.y1 < b.y + b.h - eps) {
    const lo = Math.max(Math.min(s.x1,s.x2), b.x + eps), hi = Math.min(Math.max(s.x1,s.x2), b.x + b.w - eps);
    if (hi > lo) through++;
  }
}
check('Line xuyên phần trong ô/khối = 0', through === 0, `${through} chỗ`);

// Ô chồng nhau + khoảng cách tối thiểu.
let overlaps = 0, minDist = Infinity;
for (let i = 0; i < L.boxes.length; i++) for (let j = i + 1; j < L.boxes.length; j++) {
  const a = L.boxes[i], b = L.boxes[j];
  const dx = Math.max(0, Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w)));
  const dy = Math.max(0, Math.max(a.y - (b.y + b.h), b.y - (a.y + a.h)));
  if (dx === 0 && dy === 0) overlaps++;
  else minDist = Math.min(minDist, Math.hypot(dx, dy));
}
check('Cặp ô/khối chồng nhau = 0', overlaps === 0, `${overlaps} cặp`);
check('Khoảng cách tối thiểu giữa hai ô >= 4mm', minDist >= 4 - 0.01, `${minDist.toFixed(2)}mm`);

// Vùng cấm: ô/line trong vùng cây; nhãn trong làn; chân trang trên viền.
const z = L.zone;
const outZone = L.boxes.filter((b) => b.x < z.x - 0.01 || b.x + b.w > z.x + z.w + 0.01 || b.y < z.y - 0.01 || b.y + b.h > z.y + z.h + 0.01).length;
const lineOut = segs.filter((s) => Math.min(s.x1,s.x2) < z.x - 0.01 || Math.max(s.x1,s.x2) > z.x + z.w + 0.01 || Math.min(s.y1,s.y2) < z.y - 0.01 || Math.max(s.y1,s.y2) > z.y + z.h + 0.01).length;
check('Mọi ô/line trong vùng cây, ngoài vùng cấm', outZone === 0 && lineOut === 0, `ô ngoài ${outZone}, đoạn line ngoài ${lineOut}; vùng cây x=${z.x} y=${z.y} ${z.w}x${z.h}mm`);

// Mỗi người đúng 1 lần.
const seen = new Map();
for (const b of L.boxes) for (const p of b.persons) {
  seen.set(p.member.id, (seen.get(p.member.id) ?? 0) + 1);
  for (const w of p.wives) seen.set(w.id, (seen.get(w.id) ?? 0) + 1);
}
const dup = [...seen.values()].filter((v) => v !== 1).length;
check('Mỗi người đúng 1 lần, tổng = phạm vi', seen.size === members.length && dup === 0,
  `${seen.size}/${members.length} người, trùng/thiếu ${dup + Math.abs(members.length - seen.size)}`);

// Con trong khoảng nhánh cha + bus chỉ từ con đầu tới con cuối (+ tâm cha).
const boxById = new Map(L.boxes.map((b) => [b.id, b]));
const childrenOfBox = new Map();
for (const b of L.boxes) if (b.parentId) {
  const a = childrenOfBox.get(b.parentId) ?? []; a.push(b); childrenOfBox.set(b.parentId, a);
}
const subtreeSpan = (id) => {
  let lo = Infinity, hi = -Infinity;
  const walk = (bid) => { const b = boxById.get(bid); lo = Math.min(lo, b.x); hi = Math.max(hi, b.x + b.w);
    for (const c of childrenOfBox.get(bid) ?? []) walk(c.id); };
  walk(id); return [lo, hi];
};
let childOut = 0, busBad = 0;
for (const line of L.lines) {
  const [lo, hi] = subtreeSpan(line.parentId);
  const kidCxs = line.childIds.map((id) => { const b = boxById.get(id); return b.x + b.w / 2; });
  for (const cx of kidCxs) if (cx < lo - 0.01 || cx > hi + 0.01) childOut++;
  const p = boxById.get(line.parentId), pcx = p.x + p.w / 2;
  if (Math.abs(line.busX0 - Math.min(pcx, ...kidCxs)) > 0.01 || Math.abs(line.busX1 - Math.max(pcx, ...kidCxs)) > 0.01) busBad++;
}
check('Con trong khoảng nhánh cha; bus đúng con đầu-cuối', childOut === 0 && busBad === 0, `con ngoài ${childOut}, bus sai ${busBad}`);

// Thứ tự anh em theo thu_tu (trái->phải; trong khối trên->dưới).
let orderBad = 0;
for (const [, kids] of childrenOfBox) {
  const byX = [...kids].sort((a, b) => a.x - b.x);
  for (let i = 1; i < byX.length; i++) {
    const prev = byX[i-1].persons[byX[i-1].persons.length-1].member;
    const cur = byX[i].persons[0].member;
    const prevDau = PL.isStandaloneDau(prev) ? 1 : 0, curDau = PL.isStandaloneDau(cur) ? 1 : 0;
    if (prevDau > curDau || (prevDau === curDau && prev.thu_tu > cur.thu_tu)) orderBad++;
  }
}
for (const b of L.boxes) for (let i = 1; i < b.persons.length; i++)
  if (b.persons[i-1].member.thu_tu > b.persons[i].member.thu_tu) orderBad++;
check('Thứ tự anh em đúng thu_tu', orderBad === 0, `${orderBad} chỗ sai`);

// Cỡ chữ tối thiểu + chữ vừa ô (đo font thật).
const scale = PL.fontScale(opts);
let minMain = Infinity, minSub = Infinity, textOverflow = 0, heightOverflow = 0;
for (const b of L.boxes) {
  const innerW = b.w - 2 * PL.PAD_MM;
  let h = 4;
  for (const line of b.textLines) {
    if (line.kind === 'main' || line.kind === 'placeholder') minMain = Math.min(minMain, line.fontMm / scale);
    else minSub = Math.min(minSub, line.fontMm / scale);
    if (PL.textWidthMm(line.text, line.fontMm, opts) > innerW + 0.01) textOverflow++;
    h += (line.lineHeightMm ?? line.fontMm * 1.25) + line.gapBeforeMm;
  }
  h += (b.persons.length - 1) * 2;
  if (h > b.h + 0.01) heightOverflow++;
}
check('Cỡ chữ nhỏ nhất >= tối thiểu (thang BeVN: tên 5,6 / phụ 4,2 đời 5+)',
  minMain >= 5.6 - 0.01 && minSub >= 4.2 - 0.01,
  `tên nhỏ nhất ${(minMain*scale).toFixed(2)}mm em (cap ${(minMain*scale*0.70).toFixed(2)}mm), phụ nhỏ nhất ${(minSub*scale).toFixed(2)}mm em`);
check('Không dòng chữ rộng hơn ô; chiều cao chữ không vượt ô',
  textOverflow === 0 && heightOverflow === 0, `tràn rộng ${textOverflow} dòng, tràn cao ${heightOverflow} ô`);

const segDist = (cx, cy, s) => {
  const dx = s.x2 - s.x1, dy = s.y2 - s.y1;
  const t = Math.max(0, Math.min(1, ((cx - s.x1) * dx + (cy - s.y1) * dy) / ((dx * dx + dy * dy) || 1)));
  return Math.hypot(cx - (s.x1 + t * dx), cy - (s.y1 + t * dy));
};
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
let labelBoxHit = 0, labelLineHit = 0;
const labelDetail = [];
for (const lb of L.labels) {
  const r = labelRect(lb);
  const bh = L.boxes.filter((b) => rectHitsBox(r, b)).length;
  const lh = segs.filter((s) => rectHitsSeg(r, s)).length;
  labelBoxHit += bh; labelLineHit += lh;
  labelDetail.push(`Đời ${lb.doi} (${lb.cx},${lb.cy.toFixed(0)}): ô ${bh}, line ${lh}`);
}
check('Nhãn đời ô ngang không chồng ô/line', labelBoxHit === 0 && labelLineHit === 0,
  labelDetail.join('; '));
check('Nhãn đời cùng một cột (khung Gemini: cột cạnh chữ câu đối in sẵn ở tầm chữ), ô ngang (rộng > cao)',
  L.labels.every((lb) => lb.cx === PL.genLabelCx(lb.cy)) && L.labels.every((lb) => lb.w > lb.h),
  `cột x: ${[...new Set(L.labels.map((lb) => lb.cx))].join(', ')}`);

// Khoảng hở bus với mép ô ≥6mm (nhận xét CL 012 lần 2 mục 3): bus cách
// đáy khối/ô phía trên chồng khoảng ngang của bus, và cách nóc hàng con.
let busClearBad = 0, minBusClear = Infinity, minBusInfo = '';
for (const line of L.lines) {
  const kidTop = Math.min(...line.childIds.map((id) => boxById.get(id).y));
  const below = kidTop - line.busY;
  if (below < minBusClear) { minBusClear = below; minBusInfo = `bus nhà ${line.parentId} tới nóc hàng con`; }
  if (below < 6 - 0.01) busClearBad++;
  for (const b of L.boxes) {
    if (b.y >= kidTop) continue;
    if (Math.min(b.x + b.w, line.busX1) - Math.max(b.x, line.busX0) <= 0.01) continue;
    const d = line.busY - (b.y + b.h);
    if (d < minBusClear) { minBusClear = d; minBusInfo = `bus nhà ${line.parentId} tới đáy ô/khối ${b.id}`; }
    if (d < 6 - 0.01) busClearBad++;
  }
}
check('Khoảng hở bus với mép ô trên/dưới ≥6mm', busClearBad === 0,
  `${busClearBad} chỗ vi phạm, nhỏ nhất ${minBusClear.toFixed(2)}mm (${minBusInfo}); khe dọc từng đời ${Object.entries(L.lineGapByDoi).map(([d, v]) => `${d}→${Number(d) + 1}:${v.toFixed(2)}`).join(' ')}mm`);

// Huy hiệu số đời trên đầu mỗi khung (bổ sung 012): mỗi khung đúng một
// huy hiệu đúng số đời, đường kính 5mm, tâm cách mép trái 2,5mm, đáy cách
// mép trên 0,5mm; cách mọi line ≥2mm; không đè ô/khối khác (ô của chính
// nó cách 0,5mm theo thiết kế, không tính vào khoảng hở nhỏ nhất).
{
  const badges = L.badges ?? [];
  const byBox = new Map();
  for (const bd of badges) {
    const a = byBox.get(bd.boxId) ?? []; a.push(bd); byBox.set(bd.boxId, a);
  }
  let badgeBad = 0;
  for (const b of L.boxes) {
    const a = byBox.get(b.id) ?? [];
    if (a.length !== 1) { badgeBad++; continue; }
    const bd = a[0];
    if (bd.doi !== b.doi) badgeBad++;
    if (Math.abs(bd.r * 2 - 5) > 0.01) badgeBad++;
    if (Math.abs(bd.cx - b.x - 2.5) > 0.01) badgeBad++;
    if (Math.abs(b.y - (bd.cy + bd.r) - 0.5) > 0.01) badgeBad++;
    // Mọi người trong khối cùng đời với huy hiệu (khối chỉ một huy hiệu).
    if (b.persons.some((p) => p.member.doi !== bd.doi)) badgeBad++;
  }
  if (badges.length !== L.boxes.length) badgeBad++;
  check('Mỗi khung đúng một huy hiệu số đời (Ø5mm, tâm cách mép trái 2,5mm, đáy cách mép trên 0,5mm)',
    badgeBad === 0, `${badges.length} huy hiệu / ${L.boxes.length} khung (${L.boxes.filter((b) => b.kind === 'block').length} khối xếp chồng), sai ${badgeBad}`);

  let minLineClear = Infinity, minLineInfo = '', lineViol = 0;
  let minBoxClear = Infinity, minBoxInfo = '', boxHit = 0;
  for (const bd of badges) {
    for (const s of segs) {
      const clear = segDist(bd.cx, bd.cy, s) - bd.r;
      if (clear < minLineClear) { minLineClear = clear; minLineInfo = `huy hiệu ${bd.boxId} (đời ${bd.doi}) tới line nhà ${s.parentId}`; }
      if (clear < 2 - 0.01) lineViol++;
    }
    for (const b of L.boxes) {
      if (b.id === bd.boxId) continue;
      const nx = Math.max(b.x, Math.min(bd.cx, b.x + b.w));
      const ny = Math.max(b.y, Math.min(bd.cy, b.y + b.h));
      const clear = Math.hypot(bd.cx - nx, bd.cy - ny) - bd.r;
      if (clear < minBoxClear) { minBoxClear = clear; minBoxInfo = `huy hiệu ${bd.boxId} (đời ${bd.doi}) tới ô/khối ${b.id}`; }
      if (clear < -0.01) boxHit++;
    }
  }
  check('Huy hiệu cách mọi line ≥2mm', lineViol === 0,
    `${lineViol} chỗ vi phạm, khoảng hở nhỏ nhất tới line ${minLineClear.toFixed(2)}mm (${minLineInfo})`);
  check('Huy hiệu không đè ô/khối khác', boxHit === 0,
    `${boxHit} chỗ đè, khoảng hở nhỏ nhất tới ô/khối khác ${minBoxClear.toFixed(2)}mm (${minBoxInfo})`);
  console.log(`Khoảng hở nhỏ nhất của huy hiệu: ${Math.min(minLineClear, minBoxClear).toFixed(2)}mm ` +
    `(tới line ${minLineClear.toFixed(2)}mm; tới ô/khối khác ${minBoxClear.toFixed(2)}mm; ` +
    `đáy huy hiệu cách mép trên khung của nó 0,50mm theo thiết kế)`);
}

// Con dâu chưa rõ chồng: luôn ô riêng (không gom khối với anh chị em),
// xếp cuối anh chị em (chuẩn 13/12).
{
  const dau = members.filter((mm) => PL.isStandaloneDau(mm));
  let dauBad = 0;
  for (const d of dau) {
    const b = L.boxes.find((x) => x.persons.some((p) => p.member.id === d.id));
    if (!b || b.kind !== 'box' || b.persons.length !== 1 || b.id !== d.id) { dauBad++; continue; }
    const sibs = L.boxes.filter((x) => x.parentId === b.parentId && x.id !== b.id);
    if (sibs.some((x) => x.x > b.x + 0.01)) dauBad++;
  }
  check('Con dâu chưa rõ chồng ô riêng, xếp cuối anh chị em', dauBad === 0,
    `${dau.length} người (${dau.map((d) => d.id).join(', ') || 'không có'}), sai ${dauBad}`);
}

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
  // Dòng năm ("1868 – 1903", lệnh 028 chỉ in năm), LIỆT SỸ, nhà chồng làm ô rộng hơn
  // nên lệch tâm theo nhánh cũng lớn theo: mức đời 3+ = max(mức cũ, 22% bề ngang cây)
  // (cùng cách kiểm với bản đã chốt cho họ dùng).
  const treeW = Math.max(...L.boxes.map((b) => b.x + b.w)) - Math.min(...L.boxes.map((b) => b.x));
  const tol3 = Math.max(50, 0.22 * treeW), tol4 = Math.max(35, 0.22 * treeW);
  check(`Cụ Tổ giữa vùng cây, tâm hàng đời 1–2 lệch ≤1mm, đời 3 lệch ≤${tol3.toFixed(0)}mm, đời 4+ lệch ≤${tol4.toFixed(0)}mm (22% bề ngang cây)`,
    Math.abs(rootOff) <= 1 && centers.every((c) => Math.abs(c.off) <= (c.d <= 2 ? 1 : c.d === 3 ? tol3 : tol4)),
    `Cụ Tổ lệch ${rootOff.toFixed(2)}mm; ${centers.map((c) => `đời ${c.d} ${c.off >= 0 ? '+' : ''}${c.off.toFixed(1)}mm`).join('; ')} (tâm vùng cây ${zoneCx}mm)`);
}

// Tiêu đề trong ô giấy cuộn thư + nhãn Đời không đè câu đối (CL 017 mục 1-2):
// đo chữ tiêu đề bằng bảng advance Barlow Semi Condensed như posterDraw vẽ.
{
  const TZ = PL.POSTER_TITLE_ZONE, CZ = PL.POSTER_COUPLET_ZONE;
  const rootM = [...members].sort((a, b) => a.doi - b.doi)[0];
  const surname = (rootM?.ho_ten ?? '').trim().split(/\s+/)[0].toUpperCase();
  const fit = (t) => { let s = 28; while (s > 10 && PL.textWidthMm(t, s, { font: 'semi' }) > TZ.maxTextW) s -= 1; return s; };
  const size = Math.min(fit('GIA PHẢ DÒNG TỘC'), surname ? fit(`HỌ ${surname}`) : 28);
  const w1 = PL.textWidthMm('GIA PHẢ DÒNG TỘC', size, { font: 'semi' });
  const w2 = surname ? PL.textWidthMm(`HỌ ${surname}`, size, { font: 'semi' }) : 0;
  const titleOk = (TZ.x0 + TZ.x1) / 2 - w1 / 2 >= TZ.x0 && (TZ.x0 + TZ.x1) / 2 + w1 / 2 <= TZ.x1
    && (TZ.x0 + TZ.x1) / 2 - w2 / 2 >= TZ.x0 && (TZ.x0 + TZ.x1) / 2 + w2 / 2 <= TZ.x1
    && TZ.line1Y - size / 2 >= TZ.y0 && TZ.line2Y + size / 2 <= TZ.y1;
  check('Tiêu đề nằm trong ô giấy cuộn thư (x 1110-1310, y 125-195mm)', titleOk,
    `cỡ ${size}mm, dòng 1 rộng ${w1.toFixed(1)}mm (x ${((TZ.x0 + TZ.x1) / 2 - w1 / 2).toFixed(1)}-${((TZ.x0 + TZ.x1) / 2 + w1 / 2).toFixed(1)}), dòng 2 rộng ${w2.toFixed(1)}mm, tâm y ${TZ.line1Y}/${TZ.line2Y}mm`);
  // Lệnh 032: khung Gemini mới có chữ câu đối in sẵn tới y 373mm (x tới 126mm);
  // nhãn ở tầm đó đo hở tới mép chữ in sẵn, nhãn thấp hơn đo như cũ.
  const GEM = PL.KHUNG_IN_CO_SAN_CHU ? PL.POSTER_KHUNG_GEMINI_CAM[0] : null;
  const minLabelGap = Math.min(...L.labels.map((lb) => lb.cx - lb.w / 2
    - (GEM && lb.cy - lb.h / 2 < GEM.y1 ? GEM.x1 - 3 : CZ.leftTextX1)));
  if (PL.KHUNG_IN_CO_SAN_CHU) {
    const segsG = L.lines.flatMap((ln) => ln.segments);
    const inCam = (x0, y0, x1, y1) => PL.POSTER_KHUNG_GEMINI_CAM.some((c) => x0 < c.x1 && x1 > c.x0 && y0 < c.y1 && y1 > c.y0);
    const boxIn = L.boxes.filter((b) => inCam(b.x, b.y, b.x + b.w, b.y + b.h)).length;
    const lineIn = segsG.filter((g) => inCam(Math.min(g.x1, g.x2), Math.min(g.y1, g.y2), Math.max(g.x1, g.x2) + 0.01, Math.max(g.y1, g.y2) + 0.01)).length;
    const labelIn = L.labels.filter((lb) => inCam(lb.cx - lb.w / 2, lb.cy - lb.h / 2, lb.cx + lb.w / 2, lb.cy + lb.h / 2)).length;
    const labelHit = L.labels.filter((lb) => { const h = PL.genLabelHits(lb.cx, lb.cy, L.boxes, segsG); return h.box + h.line > 0; }).length;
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
    const widest=(sz)=>Math.max(...words.map(w=>(PL).textWidthMm(w.toUpperCase(),sz,{font:'semi'})));
    while(size>18&&widest(size)>CZ.maxTextW)size-=2;return{words,size,widest};};
  const fitL=coupletFit('Phúc Đức Tổ Tiên Gieo Trồng Từ Kiếp Trước');
  const fitR=coupletFit('Nhân Tâm Con Cháu Bồi Đắp Mãi Về Sau');
  const sharedSize=Math.min(fitL.size,fitR.size);
  const coupletCheck=(fit,cx,x0,x1)=>{const size=sharedSize;const w=fit.widest(size);
    return{size,w,ok:cx-w/2>=x0-0.01&&cx+w/2<=x1+0.01,word:fit.words.reduce((a,b)=>((PL).textWidthMm(b.toUpperCase(),size,{font:'semi'})>(PL).textWidthMm(a.toUpperCase(),size,{font:'semi'})?b:a)).toUpperCase()};};
  const cl=coupletCheck(fitL,CZ.leftCx,CZ.leftTextX0,CZ.leftTextX1);
  const cr=coupletCheck(fitR,CZ.rightCx,CZ.rightTextX0,CZ.rightTextX1);
  check('Câu đối từng từ in hoa nằm trong cột x 42-106 / 2294-2358',cl.ok&&cr.ok,
    `trái cỡ ${cl.size}mm từ rộng nhất ${cl.word} ${cl.w.toFixed(1)}mm x ${(CZ.leftCx-cl.w/2).toFixed(1)}-${(CZ.leftCx+cl.w/2).toFixed(1)}; phải cỡ ${cr.size}mm ${cr.word} ${cr.w.toFixed(1)}mm x ${(CZ.rightCx-cr.w/2).toFixed(1)}-${(CZ.rightCx+cr.w/2).toFixed(1)}`);

}

console.log(allPass ? 'KẾT LUẬN KIỂM: TẤT CẢ ĐẠT' : 'KẾT LUẬN KIỂM: CÓ MỤC KHÔNG ĐẠT');
process.exit(allPass ? 0 : 1);
