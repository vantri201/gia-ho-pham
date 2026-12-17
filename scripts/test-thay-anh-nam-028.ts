// Lệnh 028: thay được ảnh mộ đã tải; gia phả chỉ cần năm sinh, năm mất, ngày giỗ.
import { readFileSync } from 'node:fs';
import { assignGraveSlots, graveSlotProblem } from '../src/utils/moPhan';
import { chiNam, formatNamMat, identityChangeWarnings, kiemNam } from '../src/utils/genealogyRules';
import { FIELD_LABELS } from '../src/types/genealogy';
import type { Member, MemberMedia } from '../src/types/genealogy';
import { fontMainMm, fontSubMm, posterLifeText, posterLifeParts } from '../src/utils/posterLayout';

let failed = 0;
let passed = 0;
function check(name: string, cond: boolean, extra = '') {
  if (cond) passed += 1;
  else {
    failed += 1;
    console.error(`KHÔNG ĐẠT: ${name} ${extra}`);
  }
}
const anh = (id: string, caption: string, t: string) =>
  ({ id, member_id: 'X', kind: 'mo', caption, created_at: t, url: `https://x/mo/${id}.jpg` }) as MemberMedia;

// 1. Thay ảnh: ảnh mới nhất cùng nhãn giữ ô, ảnh cũ thành ảnh dư (Admin gỡ).
let r = assignGraveSlots([anh('cu', 'Ảnh mộ', '2026-12-15T09:00'), anh('bia', 'Ảnh bia mộ', '2026-12-15T09:01'), anh('moi', 'Ảnh mộ', '2026-12-15T10:00')]);
check('thay: ảnh mới vào ô mộ', r.slots.mo?.id === 'moi');
check('thay: ô bia giữ nguyên', r.slots.bia?.id === 'bia');
check('thay: ảnh cũ là ảnh dư', r.extra.length === 1 && r.extra[0].id === 'cu');
// Thứ tự trong danh sách không ảnh hưởng, chỉ theo thời gian tải.
r = assignGraveSlots([anh('moi', 'Ảnh mộ', '2026-12-15T10:00'), anh('cu', 'Ảnh mộ', '2026-12-15T09:00')]);
check('thay: không phụ thuộc thứ tự danh sách', r.slots.mo?.id === 'moi' && r.extra[0]?.id === 'cu');

// 2. graveSlotProblem khi thay.
const hai = [anh('m', 'Ảnh mộ', '1'), anh('b', 'Ảnh bia mộ', '2')];
check('ô đã có ảnh: thêm thường thì báo bấm Thay ảnh', graveSlotProblem(hai, 'mo').includes('Thay ảnh'));
check('ô đã có ảnh: thay được khi còn chỗ', graveSlotProblem(hai, 'mo', true) === '');
const ba = [...hai, anh('m0', 'Ảnh mộ', '0')];
// Lệnh 031: thay ảnh đi qua thay_anh_mo (gỡ dòng cũ trong cùng 1 lệnh) nên 3 ảnh cũng thay được.
check('đã 3 ảnh: thay vẫn được (031)', graveSlotProblem(ba, 'mo', true) === '');
check('ô trống + 1 ảnh dư: vẫn thêm được ảnh bia', graveSlotProblem([anh('m1', 'Ảnh mộ', '1'), anh('m2', 'Ảnh mộ', '2')], 'bia') === '');
check('ô trống nhưng đã 3 ảnh thật: báo', graveSlotProblem([anh('a', 'x', '1'), anh('b', 'y', '2'), anh('c', 'z', '3')], 'bia') !== '');

// 3. Giao diện + store có nút Thay ảnh.
const mo = readFileSync('src/components/MoPhanSection.tsx', 'utf8');
check('nút Thay ảnh trên ô có ảnh', mo.includes("'Thay ảnh'") && mo.includes('setReplacing(p)'));
check('bấm Thêm ở ô trống thì bỏ ảnh đang thay', mo.includes('setReplacing(null);\n                    fileRef.current?.click();'));
check('gửi ảnh cũ khi thay', mo.includes('onAddGravePhoto(member.id, file, slot.label, old ?? undefined)'));
const store = readFileSync('src/hooks/useGenealogyStore.ts', 'utf8');
check('store nhận ảnh cũ để thay', store.includes('async (memberId: string, file: File, caption: string, replace?: MemberMedia)'));
check('Admin thay: gỡ ảnh cũ', store.includes("isAdminReplace && replace && !oldRemovedFirst") && store.includes(".delete().eq('id', replace.id)"));
check('Thành viên thay: báo ảnh cũ chờ Admin', store.includes('Đã thay ảnh. Ảnh cũ chờ Admin gỡ.'));

// 4. Năm sinh, năm mất: chỉ hiện năm.
check('chiNam: ngày đủ', chiNam('19/8/1903') === '1903');
check('chiNam: số 0 đầu', chiNam('06/08/1979') === '1979');
check('chiNam: dấu chấm', chiNam(' 27.9.1950 ') === '1950');
check('chiNam: 1903-08-19', chiNam('1903-08-19') === '1903');
check('chiNam: tháng/năm', chiNam('8/1903') === '1903');
check('chiNam: chỉ năm', chiNam('1937') === '1937');
check('chiNam: trống', chiNam('') === '' && chiNam(undefined) === '');
check('chiNam: chữ khác giữ nguyên', chiNam('Khoảng 1950') === 'Khoảng 1950');
check('chiNam: ngày sai giữ nguyên', chiNam('45/8/1903') === '45/8/1903');
check('chiNam: có thêm chữ giữ nguyên', chiNam('19/8/1903 (âm)') === '19/8/1903 (âm)');
check('formatNamMat (027) = chiNam', formatNamMat('19/8/1903') === '1903');
const goc = { ho_ten: 'NGUYỄN VĂN A', nam_sinh: '1/2/1880', ngay_mat: '19/8/1903' } as unknown as Member;
const cb = identityChangeWarnings(goc, { ho_ten: 'NGUYỄN VĂN B', nam_sinh: '1881', ngay_mat: '1904' });
check('cảnh báo đổi tên: chỉ năm', cb.includes('Năm sinh: 1880 -> 1881') && cb.includes('Năm mất: 1903 -> 1904'), JSON.stringify(cb));

// 5. Nhập: chỉ năm 4 chữ số khi nhập mới hoặc sửa.
check('kiemNam: năm đúng', kiemNam('Năm sinh', '1937') === '');
check('kiemNam: trống được', kiemNam('Năm sinh', '') === '');
check('kiemNam: ngày đủ bị từ chối', kiemNam('Năm mất', '19/8/1903').startsWith('Năm mất: chỉ gõ năm'));
check('kiemNam: 2 chữ số bị từ chối', kiemNam('Năm sinh', '37') !== '');
check('kiemNam: năm tương lai xa bị từ chối', kiemNam('Năm sinh', '2999') !== '');
check('nhãn form: Năm sinh', FIELD_LABELS.nam_sinh === 'Năm sinh');
check('nhãn form: Năm mất', FIELD_LABELS.ngay_mat === 'Năm mất');
const form = readFileSync('src/components/ProposalModal.tsx', 'utf8');
check('form: gợi ý VD: 1937 và VD: 1903', form.includes("'VD: 1937'") && form.includes("'VD: 1903'"));
check('form: chỉ kiểm khi ô đó đổi', form.includes('if (!(col in computedChanges)) continue;') && form.includes('kiemNam(FIELD_LABELS[col], draft[col])'));
check('form: vẫn nạp giá trị cũ của người được sửa', form.includes('init[col] = member[col];'));
const adm = readFileSync('src/components/AdminDirectEditModal.tsx', 'utf8');
check('Admin sửa trực tiếp: cùng kiểm năm', adm.includes('kiemNam(FIELD_LABELS[col], draft[col])') && adm.includes('|| namLoi) return;'));
const hd = readFileSync('src/content/huongDan.ts', 'utf8');
check('trợ giúp ? Năm mất', hd.includes("ngay_mat: 'nam_mat'") && hd.includes('Ngày mất âm lịch ghi ở ô Ngày giỗ.'));
const drawer = readFileSync('src/components/MemberDetailDrawer.tsx', 'utf8');
check('chi tiết: Năm sinh, Năm mất chỉ năm', drawer.includes("value={chiNam(member.nam_sinh) || '—'}") && drawer.includes("value={chiNam(member.ngay_mat) || '—'}"));
const xn = readFileSync('src/components/ConfirmationPage.tsx', 'utf8');
check('trang xác nhận: chỉ năm', xn.includes("{chiNam(m.nam_sinh) || '—'}") && xn.includes("{chiNam(m.ngay_mat) || '—'}"));

// Bản in, phả đồ: in chỉ năm, nhưng đo bề rộng ô như ngày đủ (giữ khổ ô đã chốt).
const nguoi = { id: 'P', ho_ten: 'NGUYỄN VĂN A', doi: 5, nam_sinh: '1868', ngay_mat: '19/8/1903' } as unknown as Member;
check('in: chỉ năm', posterLifeText(nguoi) === '1868 – 1903', posterLifeText(nguoi));
check('đo ô: như ngày đủ', posterLifeText(nguoi, true) === '1868 – 19/8/1903', posterLifeText(nguoi, true));
check('đo ô: phần tách như ngày đủ', posterLifeParts(nguoi, true).join('|').includes('19/8/1903'));
// Cỡ chữ đời 1–4 theo -Ocach 015 lần 3 (đời 1–2 = 4/3, đời 3–4 = 7/6 cỡ đời 5+).
const o = { font: 'bevn' as const };
check('chữ tên đời 1 = 4/3 đời 5', Math.abs(fontMainMm(1, o) - fontMainMm(5, o) * 4 / 3) < 1e-9);
check('chữ tên đời 3 = 7/6 đời 5', Math.abs(fontMainMm(3, o) - fontMainMm(5, o) * 7 / 6) < 1e-9);
check('chữ phụ đời 2 = 5/4 đời 5', Math.abs(fontSubMm(2, o) - fontSubMm(5, o) * 5 / 4) < 1e-9);
check('chữ phụ đời 4 = 9/8 đời 5', Math.abs(fontSubMm(4, o) - fontSubMm(5, o) * 9 / 8) < 1e-9);
const pm = readFileSync('src/components/PrintModal.tsx', 'utf8');
check('hộp in: báo rõ chưa xem trước được', pm.includes('Chưa xem trước được:'));

console.log(`test-thay-anh-nam-028: ${passed} đạt, ${failed} không đạt`);
if (failed) process.exit(1);
