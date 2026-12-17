// Lệnh 026: chế độ "chỉ hiển thị đời N" phải xếp ô đúng thứ tự trái → phải
// như trên cây (vai vế lớn bên trái), dù dữ liệu nhập lộn xộn.
import { readFileSync } from 'node:fs';
import { parseMembersCsv } from '../src/utils/csv';
import { buildOrgTreeLayout } from '../src/utils/treeLayout';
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

const orderAt = (cards: { member: Member; x: number }[], doi: number) =>
  cards.filter((c) => c.member.doi === doi).sort((a, b) => a.x - b.x).map((c) => c.member.id);

// Xáo trộn có định (không ngẫu nhiên) để mô phỏng dữ liệu nhập không theo thứ tự.
function scramble<T>(list: T[], seed: number): T[] {
  const a = list.slice();
  let s = seed;
  for (let i = a.length - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) % 2147483648;
    const j = s % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function compareWithTree(label: string, members: Member[]) {
  const full = buildOrgTreeLayout(members, new Set(), null, false);
  const maxDoi = Math.max(...members.map((m) => m.doi));
  for (let doi = 1; doi <= maxDoi; doi++) {
    const treeOrder = orderAt(full.cards, doi);
    if (treeOrder.length === 0) continue;
    const single = buildOrgTreeLayout(members, new Set(), null, false, undefined, undefined, doi);
    const singleOrder = orderAt(single.cards, doi).filter((id) => treeOrder.includes(id));
    check(`${label}: đời ${doi} cùng thứ tự với cây`, singleOrder.join(',') === treeOrder.join(','),
      `\n  cây:   ${treeOrder.join(',')}\n  1 đời: ${singleOrder.join(',')}`);
  }
}

// 1. Họ Mẫu, đúng thứ tự file và 3 cách xáo trộn.
const mau = parseMembersCsv(readFileSync('data/gia-pha-mau.csv', 'utf8'));
compareWithTree('họ Mẫu', mau);
for (const seed of [7, 42, 2026]) compareWithTree(`họ Mẫu xáo ${seed}`, scramble(mau, seed));

// 2. Trường hợp anh báo: bố nhập sau nhưng vai vế lớn hơn.
const base: Omit<Member, 'id' | 'ho_ten' | 'doi' | 'id_bo' | 'thu_tu'> = {
  ...mau[0], vai_tro: 'xuat_dinh', gioi_tinh: 'Nam', id_chong: '', trang_thai: 'con_song',
};
const p = (id: string, doi: number, id_bo: string, thu_tu: number): Member => ({ ...base, id, ho_ten: `NGƯỜI ${id}`, doi, id_bo, thu_tu } as Member);
const nho = [
  p('C2B', 3, 'B2', 2), p('C2A', 3, 'B2', 1), // con của anh thứ hai, nhập trước
  p('B2', 2, 'A', 2),
  p('C1B', 3, 'B1', 2), p('C1A', 3, 'B1', 1),
  p('B1', 2, 'A', 1), // anh cả nhập sau cùng
  p('A', 1, '', 1),
];
const single3 = buildOrgTreeLayout(nho, new Set(), null, false, undefined, undefined, 3);
check('ví dụ nhỏ: đời 3 xếp nhà anh cả trước', orderAt(single3.cards, 3).join(',') === 'C1A,C1B,C2A,C2B', orderAt(single3.cards, 3).join(','));
compareWithTree('ví dụ nhỏ', nho);

// 3. Xem riêng một nhánh + 1 đời: chỉ người trong nhánh, vẫn đúng thứ tự.
const nhanh = buildOrgTreeLayout(nho, new Set(), 'B2', false, undefined, undefined, 3);
check('xem riêng nhánh B2, đời 3', orderAt(nhanh.cards, 3).join(',') === 'C2A,C2B', orderAt(nhanh.cards, 3).join(','));

console.log(`test-thu-tu-doi-026: ${passed} đạt, ${failed} không đạt`);
if (failed) process.exit(1);
