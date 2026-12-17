// Lệnh 027: tải 1 ảnh mộ không được hiện ở cả 2 ô; nhãn "Năm mất" (HDT tự làm);
// sửa API đổi mật khẩu (HDT tự làm) đã gộp vào code CL; 2 hàm cron cùng mẫu;
// khung chi tiết cố định đầu và chân, chỉ phần giữa cuộn.
import { readFileSync } from 'node:fs';
import { assignGraveSlots, graveSlotProblem, upsertMediaById } from '../src/utils/moPhan';
import type { MemberMedia } from '../src/types/genealogy';

let failed = 0;
let passed = 0;
function check(name: string, cond: boolean, extra = '') {
  if (cond) passed += 1;
  else {
    failed += 1;
    console.error(`KHÔNG ĐẠT: ${name} ${extra}`);
  }
}
const anh = (id: string, caption: string, t: string, sig = 'a') =>
  ({ id, member_id: 'X', kind: 'mo', caption, created_at: t, url: `https://x/mo/${id}.jpg?token=${sig}` }) as MemberMedia;

// 1. Đúng lỗi anh gặp: một ảnh "Ảnh mộ" nằm 2 lần trong danh sách (app + realtime).
let r = assignGraveSlots([anh('m1', 'Ảnh mộ', '1', 'a'), anh('m1', 'Ảnh mộ', '1', 'b')]);
check('ảnh trùng id: chỉ ô Ảnh mộ', r.slots.mo?.id === 'm1' && r.slots.bia === null);
check('ảnh trùng id: không thành ảnh dư', r.extra.length === 0);
check('ảnh trùng id: vẫn thêm được ảnh bia', graveSlotProblem([anh('m1', 'Ảnh mộ', '1'), anh('m1', 'Ảnh mộ', '1')], 'bia') === '');

// 2. Cùng đường dẫn, khác chữ ký tạm: vẫn là 1 ảnh.
r = assignGraveSlots([anh('m1', 'Ảnh mộ', '1', 'a'), { ...anh('m1', 'Ảnh mộ', '1', 'z'), id: 'tam' }]);
check('cùng file khác id tạm: 1 ảnh', r.slots.bia === null && r.extra.length === 0);

// 3. Hai ảnh thật cùng nhãn "Ảnh mộ": không nhảy sang ô bia.
// Lệnh 028 đổi: ảnh MỚI nhất giữ ô (ảnh vừa thay), ảnh cũ là ảnh dư; ô bia vẫn thêm được.
r = assignGraveSlots([anh('m1', 'Ảnh mộ', '1'), anh('m2', 'Ảnh mộ', '2')]);
check('2 ảnh cùng nhãn mộ: ô bia trống', r.slots.mo?.id === 'm2' && r.slots.bia === null);
check('2 ảnh cùng nhãn mộ: ảnh cũ là dư', r.extra.length === 1 && r.extra[0].id === 'm1');
check('2 ảnh cùng nhãn mộ: ô bia vẫn thêm được (028)', graveSlotProblem([anh('m1', 'Ảnh mộ', '1'), anh('m2', 'Ảnh mộ', '2')], 'bia') === '');

// 4. Ảnh cũ không nhãn (gói 013) vẫn vào ô trống theo thứ tự tải.
r = assignGraveSlots([anh('o1', '', '1'), anh('o2', 'Lối vào', '2')]);
check('ảnh cũ không nhãn: ô mộ', r.slots.mo?.id === 'o1');
check('ảnh cũ không nhãn: ô bia', r.slots.bia?.id === 'o2');
r = assignGraveSlots([anh('o1', '', '1'), anh('b1', 'Ảnh bia mộ', '2')]);
check('ảnh cũ + ảnh bia: cũ vào ô mộ', r.slots.mo?.id === 'o1' && r.slots.bia?.id === 'b1');

// 5. upsertMediaById: không bao giờ 2 bản cùng id.
const a = anh('m1', 'Ảnh mộ', '1', 'a');
let list = upsertMediaById([], [a]);
list = upsertMediaById(list, [anh('m1', 'Ảnh mộ', '1', 'b')]);
check('upsert cùng id: 1 bản', list.length === 1 && list[0].url.endsWith('token=b'));
list = upsertMediaById(list, [anh('m2', 'Ảnh bia mộ', '2')]);
check('upsert id mới: thêm', list.length === 2);

// 6. Code: tải ảnh mộ và ảnh tư liệu dùng upsert, không còn thêm thẳng.
const store = readFileSync('src/hooks/useGenealogyStore.ts', 'utf8');
check('ảnh mộ thêm theo id', /setMedia\(\(prev\) => upsertMediaById\(prev, \[\s*normalizeMediaRow\(\{\s*id: String\(newId/.test(store));
check('ảnh tư liệu thêm theo id', store.includes('setMedia((prev) => upsertMediaById(prev, resolvedAdded))'));
check('không còn thêm thẳng ...prev, ...resolvedAdded', !store.includes('[...prev, ...resolvedAdded]'));

// 7. Nhãn "Năm mất" (HDT tự làm 15/12, đã gộp).
const drawer = readFileSync('src/components/MemberDetailDrawer.tsx', 'utf8');
check('chi tiết: Năm mất', drawer.includes('label="Năm mất"') && !drawer.includes('label="Ngày mất"'));
check('trang xác nhận: Năm mất', readFileSync('src/components/ConfirmationPage.tsx', 'utf8').includes('Năm mất: </dt>'));
check('cảnh báo đổi tên: Năm mất', readFileSync('src/utils/genealogyRules.ts', 'utf8').includes("['ngay_mat', 'Năm mất']"));

// 8. API đổi mật khẩu (HDT tự làm 15/12, đã gộp): import có đuôi .js, export POST.
const api = readFileSync('api/doi-mat-khau.ts', 'utf8');
check('API: import ./_doiMatKhau.js', api.includes("from './_doiMatKhau.js'"));
check('API: export POST', /export async function POST\(/.test(api) && !/export default/.test(api));


// 9. Hai hàm cron cùng mẫu cũ (HDT nêu còn tồn): export GET, import có đuôi .js.
const keep = readFileSync('api/keep-alive.ts', 'utf8');
const remind = readFileSync('api/remind-gio.ts', 'utf8');
check('keep-alive: export GET', /export async function GET\(/.test(keep) && !/export default/.test(keep));
check('remind-gio: export GET', /export async function GET\(/.test(remind) && !/export default/.test(remind));
check('remind-gio: import ./_lunar.js', remind.includes("from './_lunar.js'"));
for (const f of ['api/keep-alive.ts', 'api/remind-gio.ts', 'api/doi-mat-khau.ts']) {
  const s = readFileSync(f, 'utf8');
  const thieuDuoi = [...s.matchAll(/from '(\.\/[^']+)'/g)].filter((m) => !m[1].endsWith('.js'));
  check(`${f}: mọi import nội bộ có đuôi .js`, thieuDuoi.length === 0, thieuDuoi.map((m) => m[1]).join(','));
}

// 10. Khung chi tiết: đầu và chân cố định, chỉ phần giữa cuộn.
const khung = drawer.slice(drawer.indexOf('return (\n    <div className="fixed inset-0 z-40"'));
check('khung: cột flex, không tự cuộn cả khung', /h-dvh w-full max-w-md bg-white shadow-2xl flex flex-col overflow-hidden/.test(khung));
check('khung: đầu không co', /data-vung="dau" className="shrink-0/.test(khung));
check('khung: phần giữa cuộn', /data-vung="giua" className="flex-1 min-h-0 overflow-y-auto/.test(khung));
check('khung: chân không co, giới hạn cao 45%', /data-vung="chan"[\s\S]{0,40}className="shrink-0[^"]*max-h-\[45dvh\] overflow-y-auto/.test(khung));
const iGiua = khung.indexOf('data-vung="giua"');
const iChan = khung.indexOf('data-vung="chan"');
const iLichSu = khung.indexOf('<MemberHistorySection');
const iXacNhan = khung.indexOf('id="xac-nhan-cuoi-ho-so"');
const iNut = khung.indexOf('Đề xuất sửa');
check('khung: lịch sử nằm phần giữa', iGiua < iLichSu && iLichSu < iChan);
check('khung: ô xác nhận nằm ở chân', iChan < iXacNhan);
check('khung: hàng nút nằm ở chân', iChan < iNut);
check('khung: đang gõ tên thì ẩn hàng nút', /\{!askName && \(\s*<div className="flex flex-wrap gap-1\.5">/.test(khung));
check('khung: chừa vùng an toàn đáy iPhone', khung.includes('env(safe-area-inset-bottom)'));

// 11. Năm mất: lệnh 028 thay cách hiện của 027 (chỉ năm); kiểm chi tiết ở test-028.
check('khung chi tiết dùng chiNam cho năm mất', drawer.includes("value={chiNam(member.ngay_mat) || '—'}"));

console.log(`test-anh-mo-027: ${passed} đạt, ${failed} không đạt`);
if (failed) process.exit(1);
