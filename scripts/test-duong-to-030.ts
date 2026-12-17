// Lệnh 030: rê chuột / xem chi tiết một ô thì sáng ánh kim vàng đường từ cụ tổ
// xuống ô đó (ô tổ tiên + đoạn nối). Chỉ màn hình: bản in, phả đồ không đổi.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parseMembersCsv } from '../src/utils/csv';
import { buildOrgTreeLayout } from '../src/utils/treeLayout';
import { duongToIds, duongToLines, type DuongToLine } from '../src/utils/duongTo';
import type { Member } from '../src/types/genealogy';

let failed = 0;
let passed = 0;
function check(name: string, cond: boolean, extra = '') {
  if (cond) passed += 1;
  else {
    failed += 1;
    console.error(`KHÔNG ĐẠT: ${name} ${extra}`);
  }
}

const mau: Member[] = parseMembersCsv(readFileSync('data/gia-pha-mau.csv', 'utf8'));
const byId = new Map(mau.map((m) => [m.id, m]));
const layout = buildOrgTreeLayout(mau, new Set(), null, false);
const connectorById = new Map<string, DuongToLine>(layout.connectors.map((l) => [l.id, l]));
const cards = layout.cards;
const maxDoi = Math.max(...cards.map((c) => c.member.doi));

// 1. Ô gốc không có ô cha; mọi ô khác có ô cha đúng là bố (hoặc chồng của bố… theo cây).
const roots = cards.filter((c) => !c.parentCardId);
check('có đúng 1 ô gốc (cụ tổ) trên cây mẫu', roots.length === 1, `có ${roots.length}`);
check('ô gốc là đời 1', roots[0]?.member.doi === 1);
let badParent = 0;
for (const c of cards) {
  if (!c.parentCardId) continue;
  const p = layout.cardById.get(c.parentCardId);
  if (!p || p.member.id !== c.parentCardId) badParent += 1;
  else if (c.member.id_bo && byId.has(c.member.id_bo) && p.member.id !== c.member.id_bo) badParent += 1;
}
check('ô cha của mỗi ô trùng người bố trong dữ liệu', badParent === 0, `${badParent} ô lệch`);

// 2. Đường từ ô sâu nhất: bắt đầu ở cụ tổ, mỗi bước xuống đúng 1 ô cha → con.
const deepest = cards.filter((c) => c.member.doi === maxDoi)[0];
const ids = duongToIds(layout.cardById, deepest.member.id);
check('đường bắt đầu ở cụ tổ', ids[0] === roots[0].member.id);
check('đường kết thúc ở ô đang rê', ids[ids.length - 1] === deepest.member.id);
check('đường đi qua đủ số đời', ids.length === maxDoi, `${ids.length} ô / ${maxDoi} đời`);
let chainOk = true;
for (let i = 1; i < ids.length; i++) {
  if (layout.cardById.get(ids[i])?.parentCardId !== ids[i - 1]) chainOk = false;
}
check('mỗi ô trên đường là con của ô trước', chainOk);

// 3. Đoạn nối: mỗi cặp cha → con có 2–3 đoạn, tất cả nằm giữa đáy ô cha và đầu ô con.
const lines = duongToLines(ids, connectorById);
check('có đoạn nối cho mỗi cặp cha → con', lines.length >= 2 * (ids.length - 1), `${lines.length} đoạn`);
let linesInside = true;
for (let i = 0; i + 1 < ids.length; i++) {
  const p = layout.cardById.get(ids[i])!;
  const c = layout.cardById.get(ids[i + 1])!;
  const own = lines.filter((l) => l.id.includes(ids[i]) && (l.id.startsWith('dt-p-') || l.id.includes(ids[i + 1])));
  for (const l of own) {
    const top = Math.min(l.y1, l.y2);
    const bot = Math.max(l.y1, l.y2);
    if (top < p.y + p.height - 0.5 || bot > c.y + 0.5) linesInside = false;
  }
  const cdrop = lines.find((l) => l.id === `dt-c-${ids[i]}-${ids[i + 1]}`);
  if (!cdrop || Math.abs(cdrop.x1 - (c.x + c.width / 2)) > 0.5) linesInside = false;
}
check('đoạn nối nằm đúng giữa ô cha và ô con, rơi vào giữa ô con', linesInside);
const horiz = lines.filter((l) => l.id.startsWith('dt-b-'));
check('thanh ngang chỉ vẽ phần giữa ô cha và ô con (không cả thanh)', horiz.every((h) => {
  const full = connectorById.get(`bus-${h.id.slice(5).split('-')[0]}`);
  return !full || (h.x1 >= full.x1 - 0.5 && h.x2 <= full.x2 + 0.5);
}));

// 4. Vợ / con gái gộp ô: rê vào thì sáng đường tới ô gia đình.
const wifeCard = cards.find((c) => c.wives.length > 0 && c.parentCardId);
if (wifeCard) {
  const w = duongToIds(layout.cardById, wifeCard.wives[0].id);
  check('vợ trong ô: đường tới ô gia đình', w[w.length - 1] === wifeCard.member.id);
}

// 5. Cụ tổ / id lạ / rỗng: không sáng gì.
check('rê vào cụ tổ: không có đường', duongToIds(layout.cardById, roots[0].member.id).length === 0);
check('id không có trên cây: không có đường', duongToIds(layout.cardById, 'khong-co').length === 0);
check('không chọn ai: không có đường', duongToIds(layout.cardById, null).length === 0);

// 6. Chỉ màn hình: bản in / phả đồ không dùng tới đường vàng.
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
const printFiles = walk('src').filter((f) => /print|poster/i.test(f));
check('có file bản in để soát', printFiles.length >= 2);
check('bản in / phả đồ không dùng duongTo hay màu đường vàng', printFiles.every((f) => {
  const t = readFileSync(f, 'utf8');
  return !/duongTo|duong-to|#c9971c|#d4a72c/i.test(t);
}));
const css = readFileSync('src/index.css', 'utf8');
check('CSS: khi in thì tắt quầng vàng', /@media print[^}]*org-card-duong-to/.test(css));
const canvas = readFileSync('src/components/OrgChartCanvas.tsx', 'utf8');
check('rê chuột chỉ tính chuột thật (điện thoại không dính)', /pointerType === 'mouse'/.test(canvas));
check('chế độ Sửa & Nối không sáng đường', /editableMode \|\| connectingSource \? null/.test(canvas));
check('không dùng màu xanh cho đường', !/data-duong-to[\s\S]{0,900}stroke="#(?:2563eb|3b82f6|1d4ed8|0ea5e9)"/i.test(canvas));

console.log(`test-duong-to-030: ${passed} đạt, ${failed} không đạt`);
if (failed > 0) process.exit(1);
