// Lệnh 029: form Đề xuất (sửa, thêm con, thêm vợ) màn rộng: Ngày giỗ cột trái,
// Năm mất cột phải thẳng dưới Năm sinh. Chỉ đổi chỗ hiện.
import { readFileSync } from 'node:fs';

let failed = 0;
let passed = 0;
function check(name: string, cond: boolean) {
  if (cond) passed += 1;
  else { failed += 1; console.error(`KHÔNG ĐẠT: ${name}`); }
}
const f = readFileSync('src/components/ProposalModal.tsx', 'utf8');
const list = f.slice(f.indexOf('const EDITABLE_PROFILE_FIELDS'), f.indexOf('];', f.indexOf('const EDITABLE_PROFILE_FIELDS')));
const order = [...list.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
check('4 ô đầu luôn hiện, Năm sinh đứng thứ 4 (cột phải)', order.slice(0, 4).join(',') === 'ho_ten,biet_danh,trang_thai,nam_sinh');
check('điện thoại 1 cột: Năm sinh, Năm mất, Ngày giỗ', order.indexOf('ngay_mat') === 4 && order.indexOf('ngay_gio_am') === 5);
check('lưới 2 cột xếp dày', f.includes('sm:grid-cols-2 sm:grid-flow-row-dense'));
check('Năm mất cột phải', f.includes("col === 'ngay_mat' ? 'sm:col-start-2'"));
check('Ngày giỗ cột trái', f.includes("col === 'ngay_gio_am' ? 'sm:col-start-1'"));
// Nút "Thêm vợ / con dâu" đổi thành "Thêm vợ" (anh 15/12); giữ dòng phụ và nút con dâu chưa rõ chồng.
check('nút Thêm vợ, không còn "Thêm vợ / con dâu"', f.includes('Thêm vợ\n') && !f.includes('Thêm vợ / con dâu'));
// Lệnh 030: rà không phân biệt hoa thường, mọi nút/tab "Thêm vợ / con dâu" (cả tab "💍 Thêm Vợ / Con dâu").
check('tab hồ sơ ghi "💍 Thêm vợ"', f.includes('💍 Thêm vợ\n'));
{
  const { readdirSync, statSync } = await import('node:fs');
  const walk = (d: string): string[] => readdirSync(d).flatMap((n) => {
    const p = `${d}/${n}`;
    return statSync(p).isDirectory() ? walk(p) : /\.(tsx?|mjs)$/.test(n) ? [p] : [];
  });
  const sot = walk('src').filter((p) => /thêm\s*vợ\s*\/\s*con\s*dâu/iu.test(readFileSync(p, 'utf8')));
  check('không còn nhãn "Thêm vợ / con dâu" (mọi kiểu hoa thường, có/không dấu cách)', sot.length === 0);
  if (sot.length) console.error('  còn ở:', sot.join(', '));
}
check('giữ dòng phụ và nút con dâu chưa rõ chồng', f.includes('Chọn chồng trước, rồi điền tên vợ') && f.includes('Thêm con dâu chưa rõ chồng'));
check('tiêu đề bước sau khớp', f.includes("'Thêm vợ — chọn chồng'") && f.includes("'Thêm vợ cho'"));
check('hướng dẫn cập nhật khớp', readFileSync('src/components/UpdateGuide.tsx', 'utf8').includes('Thêm vợ (chọn chồng)'));
// Lớp CSS có thật trong bản build (Tailwind sinh lớp khi thấy trong mã).
try {
  const dir = 'dist/assets';
  const fs = await import('node:fs');
  const css = fs.readdirSync(dir).filter((x) => x.endsWith('.css')).map((x) => fs.readFileSync(`${dir}/${x}`, 'utf8')).join('');
  if (css) {
    check('CSS có sm:grid-flow-row-dense', css.includes('grid-flow-row-dense'));
    check('CSS có sm:col-start-1 và sm:col-start-2', css.includes('col-start-1') && css.includes('col-start-2'));
  }
} catch { /* chưa build thì bỏ qua phần CSS */ }
console.log(`test-doi-cho-gio-029: ${passed} đạt, ${failed} không đạt`);
if (failed) process.exit(1);
