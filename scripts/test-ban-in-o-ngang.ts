// Anh Hán 16/12/2026: bản in ô ngang, chữ đời 1–4 to lên,
// chiều cao ô không thay đổi (khoảng cách dòng giữ nguyên).
import { readFileSync } from 'node:fs';
import {
  boxHeightMm, boxWidthMm, fontMainMm, layoutPoster, personTextLines, posterChosenOptions,
} from '../src/utils/posterLayout';
import { layoutRowPoster, measureRowPoster } from '../src/utils/posterRowLayout';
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

// 1. Chữ đời 1–4 to hơn, đời 5+ giữ nguyên.
const o = { font: 'cond' as const, oneLineNames: 'early' as const, earlyTextScale: 1.35 };
for (const d of [1, 2, 3, 4])
  check(`đời ${d} chữ to ×1,35`, Math.abs(fontMainMm(d, o) / fontMainMm(d, { font: 'cond' }) - 1.35) < 0.001);
check('đời 5 chữ giữ nguyên', fontMainMm(5, o) === fontMainMm(5, { font: 'cond' }));

// 2. Ô đời 1–4: tên một dòng, rộng hơn, cao đúng bằng ô ngang cỡ thường.
const root = members.find((m) => m.doi === 1)!;
const wives = members.filter((m) => m.vai_tro === 'vo_dau' && m.id_chong === root.id);
const wThuong = boxWidthMm(root, wives, 20.5, { font: 'cond', oneLineNames: 'early' });
const wTo = boxWidthMm(root, wives, 20.5, o);
check('ô Cụ Tổ rộng hơn', wTo > wThuong, `${wThuong} -> ${wTo}`);
check('ô Cụ Tổ cao không đổi',
  Math.abs(boxHeightMm(root, wives, wTo, o) - boxHeightMm(root, wives, wThuong, { font: 'cond', oneLineNames: 'early' })) < 0.001);
const lines = personTextLines(root, wives, wTo - 3, o);
check('tên Cụ Tổ một dòng', lines.filter((l) => l.kind === 'main').length === 1);

// 3. Cả hai bản in chọn ô ngang đời 1–4 + chữ to, vẫn vừa khổ, ô không chồng.
const overlap = (bs: { x: number; y: number; w: number; h: number }[]) => {
  let n = 0;
  for (let i = 0; i < bs.length; i++)
    for (let j = i + 1; j < bs.length; j++) {
      const a = bs[i], b = bs[j];
      if (a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 &&
          a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01) n++;
    }
  return n;
};
// Họ Mẫu ít người nên máy chọn phương án chữ to hơn nữa (textScale lớn,
// tên một dòng mọi đời) — vẫn đúng tinh thần ô ngang + chữ đời đầu to.
const rowChosen = measureRowPoster(members).chosen;
check('bản in hàng ngang: ô ngang, chữ to (×1,35 đời đầu hoặc to hơn)',
  rowChosen?.earlyTextScale === 1.35 || (rowChosen?.textScale ?? 0) > 1, JSON.stringify(rowChosen));
const rowLayout = layoutRowPoster(members, rowChosen!);
check('bản in hàng ngang vừa khổ, ô không chồng', rowLayout.fits && overlap(rowLayout.boxes) === 0);

const posterOpts = posterChosenOptions(members);
check('phả đồ: ô ngang + chữ to (×1,35 đời đầu hoặc to hơn)',
  (posterOpts?.oneLineNames === 'early' && posterOpts?.earlyTextScale === 1.35) ||
  (posterOpts?.oneLineNames === 'all' && (posterOpts?.textScale ?? 0) > 1), JSON.stringify(posterOpts));
const posterLayout = layoutPoster(members, posterOpts!);
check('phả đồ vừa khổ, ô không chồng', posterLayout.fits && overlap(posterLayout.boxes) === 0,
  `needW ${posterLayout.needW.toFixed(0)}/${posterLayout.haveW}`);

console.log(`test-ban-in-o-ngang: ${passed} đạt, ${failed} không đạt`);
if (failed) process.exit(1);
