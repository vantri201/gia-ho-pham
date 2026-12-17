// Anh Hán 16/12/2026: phả đồ trực quan khối ghép con một đời phải có
// vạch mờ chia ngăn từng người và vạch phải chuẩn — nằm giữa hai người,
// không cắt chữ, đáy khối không thừa trống (lỗi ảnh 16/12: chữ vẽ dồn
// một mạch nên vạch càng xuống càng lệch, cắt vào tên).
import { readFileSync } from 'node:fs';
import { layoutPoster, posterChosenOptions } from '../src/utils/posterLayout';
import { blockPersonSlots } from '../src/utils/posterDraw';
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

const members = loadCsv('data/gia-pha-mau.csv');
const layout = layoutPoster(members, posterChosenOptions(members)!);
const blocks = layout.boxes.filter((b) => b.kind === 'block');
check('có khối ghép để kiểm', blocks.length > 0, `${blocks.length}`);

let badDivider = 0;
let badTail = 0;
for (const box of blocks) {
  const slots = blockPersonSlots(box);
  if (slots.length !== box.persons.length) badDivider++;
  if (slots[0].dividerY !== null) badDivider++;
  // Chữ từng người căn giữa ngăn của mình (cùng công thức posterDraw).
  const extents = box.persons.map((person, i) => {
    const ids = new Set([person.member.id, ...person.wives.map((w) => w.id)]);
    const lines = box.textLines.filter((l) => ids.has(l.memberId));
    const totalH = lines.reduce((s, l) => s + (l.lineHeightMm ?? l.fontMm * 1.25) + l.gapBeforeMm, 0);
    const start = slots[i].top + Math.max(2, (slots[i].height - totalH) / 2);
    return { start, end: start + totalH };
  });
  for (let i = 1; i < slots.length; i++) {
    const y = slots[i].dividerY!;
    // Vạch chính giữa khe 2mm giữa hai ngăn, cách chữ trên/dưới ≥ 2,5mm.
    if (Math.abs(y - (slots[i].top - 1)) > 0.001) badDivider++;
    if (y - extents[i - 1].end < 2.5) badDivider++;
    if (extents[i].start - y < 2.5) badDivider++;
  }
  // Đáy khối: chữ người cuối cách đáy đúng đệm 2mm, không thừa trống.
  if (Math.abs(box.y + box.h - extents[extents.length - 1].end - 2) > 0.01) badTail++;
}
check('mọi vạch nằm giữa hai người, không cắt chữ', badDivider === 0, `${badDivider} chỗ lệch`);
check('đáy khối ghép không thừa trống', badTail === 0, `${badTail} khối`);

// Khối ghép nhiều người nhất cũng phải đủ vạch từng người.
const caAnh = [...blocks].sort((a,b)=>b.persons.length-a.persons.length)[0];
check('khối ghép lớn nhất có vạch đủ từng người',
  !!caAnh && blockPersonSlots(caAnh).filter((s) => s.dividerY !== null).length === caAnh.persons.length - 1,
  caAnh ? `${caAnh.persons.length} người` : 'không thấy khối');

console.log(`test-vach-chia-ngan: ${passed} đạt, ${failed} không đạt`);
if (failed) process.exit(1);
