// Anh Hán 16/12/2026: học bố trí line bản Vr5 vào "Xuất bản in gia phả"
// hàng ngang — đời 5+ anh chị em chung khung chia cột (khe 0mm, viền đỏ
// trùng nhau thành vạch dọc), line đỏ/xanh lá thuần xen kẽ, thả xuống tâm
// từng cột; đời 1–4 ô ngang giữ khe 3mm. Không hạ cỡ chữ để lấy line gọn.
// Phả đồ trực quan giữ nguyên (test-vach-chia-ngan kiểm riêng).
import { readFileSync } from 'node:fs';
import {
  ROW_LINE_COLORS, layoutRowPoster, measureRowPoster, rowSiblingGapMm,
} from '../src/utils/posterRowLayout';
import type { Member } from '../src/types/genealogy';

let failed = 0;
let passed = 0;
function check(name: string, cond: boolean, extra = '') {
  if (cond) passed += 1;
  else { failed += 1; console.error(`KHÔNG ĐẠT: ${name} ${extra}`); }
}

function loadCsv(path: string): Member[] {
  const raw = readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i], n = raw[i + 1];
    if (q) {
      if (c === '"' && n === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell.trim()); cell = ''; }
    else if (c === '\n') { row.push(cell.trim()); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  const h = rows[0];
  return rows.slice(1).filter((r) => r.some((c) => c !== '')).map((cs) => {
    const o: Record<string, unknown> = {};
    h.forEach((k, i) => { o[k] = (cs[i] ?? '').trim(); });
    o.doi = Number(o.doi); o.thu_tu = Number(o.thu_tu);
    o.chua_xac_minh = o.chua_xac_minh === '1'; o.version = 1;
    return o as unknown as Member;
  });
}

check('khe anh em đời 1–4 giữ 3mm', rowSiblingGapMm(1) === 3 && rowSiblingGapMm(4) === 3);
check('khe anh em đời 5+ chung khung 0mm',
  rowSiblingGapMm(5) === 0 && rowSiblingGapMm(7) === 0 && rowSiblingGapMm(9) === 0);
check('line đỏ/xanh lá thuần như Vr5',
  ROW_LINE_COLORS.red[0] === '#e60000' && ROW_LINE_COLORS.green[0] === '#009444');

const members = loadCsv('data/gia-pha-mau.csv');
const measure = measureRowPoster(members);
check('bản in vẫn vừa khổ', Boolean(measure.chosen), measure.chosenKey ?? 'không dòng nào vừa');
const layout = layoutRowPoster(members, measure.chosen!);
check('không hạ cỡ chữ đời 5+ (cap tên ≥ 4,14mm)', layout.minMainCap >= 4.14 - 0.01,
  `${layout.minMainCap.toFixed(2)}mm, dòng ${measure.chosenKey}`);
check('line 0 chỗ cắt', layout.crossings === 0, `${layout.crossings}`);

// Ô kề nhau cùng hàng: cùng nhà đời 5+ chạm nhau (chung khung), đời 1–4
// cách ≥3mm, khác nhà cách ≥6mm, không chồng ô.
let badGap = 0;
let sharedFrames = 0;
const byDoi = new Map<number, typeof layout.boxes>();
for (const b of layout.boxes) {
  const a = byDoi.get(b.doi) ?? [];
  a.push(b);
  byDoi.set(b.doi, a);
}
for (const rowBoxes of byDoi.values()) {
  const sorted = [...rowBoxes].sort((a, b) => a.x - b.x);
  for (let i = 1; i < sorted.length; i++) {
    const gap = sorted[i].x - (sorted[i - 1].x + sorted[i - 1].w);
    const sameHouse = Boolean(sorted[i].parentId)
      && sorted[i].parentId === sorted[i - 1].parentId;
    if (gap < -0.01) badGap++;
    else if (sameHouse && sorted[i].doi >= 5) {
      if (Math.abs(gap) > 0.01) badGap++;
      else sharedFrames++;
    } else if (sameHouse && gap < 3 - 0.01) badGap++;
    else if (!sameHouse && gap < 6 - 0.01) badGap++;
  }
}
check('chung khung chia cột đời 5+, khe còn lại đúng chuẩn', badGap === 0, `${badGap} chỗ lệch`);
check('có khung chung thật để nhìn thấy', sharedFrames > 10, `${sharedFrames} cặp cột kề`);

// Mọi điểm thả nằm trong bề ngang ô cha/con, bus ngang phủ đúng các điểm thả.
const boxByPerson = new Map<string, (typeof layout.boxes)[number]>();
for (const b of layout.boxes) for (const p of b.persons) boxByPerson.set(p.member.id, b);
let badDrop = 0;
for (const line of layout.lines) {
  const parent = boxByPerson.get(line.parentId)!;
  if (line.parentDropX < parent.x - 0.01 || line.parentDropX > parent.x + parent.w + 0.01) badDrop++;
  line.childIds.forEach((id, i) => {
    const child = boxByPerson.get(id)!;
    const x = line.childDropXs[i];
    if (x < child.x - 0.01 || x > child.x + child.w + 0.01) badDrop++;
  });
  const drops = [line.parentDropX, ...line.childDropXs];
  if (Math.abs(line.busX0 - Math.min(...drops)) > 0.01) badDrop++;
  if (Math.abs(line.busX1 - Math.max(...drops)) > 0.01) badDrop++;
}
check('điểm thả line trong ô, bus phủ đúng điểm thả', badDrop === 0, `${badDrop} chỗ lệch`);

// Anh Hán 16/12 17:24 + 17:39 + 17:54: bus gom phía dưới khe như Vr5
// nhưng thoáng — tầng thấp nhất cách nóc ô con 5mm, mỗi tầng trên +7mm.
let badChildDrop = 0;
let maxChildDrop = 0;
let minChildDrop = Infinity;
for (const line of layout.lines) {
  const childTop = layout.bands.find((b) => b.doi === line.gapDoi + 1)!.y;
  const drop = childTop - line.busY;
  const tiers = layout.tiersByGap[line.gapDoi];
  const expected = 5 + Math.max(0, tiers - 1 - line.tier) * 7;
  if (Math.abs(drop - expected) > 0.01) badChildDrop++;
  maxChildDrop = Math.max(maxChildDrop, drop);
  minChildDrop = Math.min(minChildDrop, drop);
}
check('bus gom dưới khe, bước tầng thoáng 7mm như Vr5', badChildDrop === 0,
  `${badChildDrop} nhà lệch, phía con ${minChildDrop.toFixed(1)}–${maxChildDrop.toFixed(1)}mm`);

console.log(`test-line-vr5: ${passed} đạt, ${failed} không đạt`);
if (failed) process.exit(1);
