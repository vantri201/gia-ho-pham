// Lệnh 024: Mộ phần 2 ô ảnh có nhãn (Ảnh mộ, Ảnh bia mộ), form đề xuất bỏ 5
// mục nghề nghiệp, và sửa lỗi bấm tên trên cây không mở được người.
import { readFileSync } from 'node:fs';
import { assignGraveSlots, graveSlotProblem, slotFromCaption, MAX_GRAVE_PHOTOS } from '../src/utils/moPhan';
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

const anh = (id: string, caption: string, t: string) =>
  ({ id, caption, created_at: t, url: `https://x/${id}.jpg` }) as unknown as MemberMedia;

check('tối đa 2 ảnh', MAX_GRAVE_PHOTOS === 2);
check('nhãn Ảnh mộ', slotFromCaption('Ảnh mộ') === 'mo');
check('nhãn Ảnh bia mộ', slotFromCaption('Ảnh bia mộ') === 'bia');
check('nhãn có chữ bia', slotFromCaption('bia mộ cụ') === 'bia');
check('chú thích tự do không nhãn', slotFromCaption('Lối vào nghĩa trang') === null);
check('rỗng không nhãn', slotFromCaption('') === null);

// Có nhãn: đúng ô, bất kể thứ tự tải.
let r = assignGraveSlots([anh('b', 'Ảnh bia mộ', '1'), anh('m', 'Ảnh mộ', '2')]);
check('ô mộ', r.slots.mo?.id === 'm');
check('ô bia', r.slots.bia?.id === 'b');
check('không dư', r.extra.length === 0);

// Dữ liệu cũ gói 013: 3 ảnh chú thích tự do → 2 ô theo thứ tự tải + 1 dư.
r = assignGraveSlots([anh('c', 'ba', '3'), anh('a', 'một', '1'), anh('b', 'hai', '2')]);
check('ảnh cũ thứ 1 vào ô mộ', r.slots.mo?.id === 'a');
check('ảnh cũ thứ 2 vào ô bia', r.slots.bia?.id === 'b');
check('ảnh cũ thứ 3 dư', r.extra.length === 1 && r.extra[0].id === 'c');

// Có nhãn ưu tiên giữ ô của mình, ảnh không nhãn vào ô còn trống.
r = assignGraveSlots([anh('x', 'cũ', '1'), anh('m', 'Ảnh mộ', '2')]);
check('nhãn giữ ô mộ', r.slots.mo?.id === 'm');
check('không nhãn sang ô bia', r.slots.bia?.id === 'x');

check('ô trống thêm được', graveSlotProblem([], 'mo') === '');
check('ô đã có ảnh thì báo', graveSlotProblem([anh('m', 'Ảnh mộ', '1')], 'mo') !== '');
check('ô bia còn trống', graveSlotProblem([anh('m', 'Ảnh mộ', '1')], 'bia') === '');
check('đủ 2 ảnh thì báo', graveSlotProblem([anh('a', 'x', '1'), anh('b', 'y', '2'), anh('c', 'z', '3')], 'bia') !== '');

// Form đề xuất: chỉ bỏ 5 mục ở form thành viên, khung Admin vẫn giữ.
const proposal = readFileSync('src/components/ProposalModal.tsx', 'utf8');
const listStart = proposal.indexOf('const EDITABLE_PROFILE_FIELDS');
const list = proposal.slice(listStart, proposal.indexOf('];', listStart));
for (const k of ['nghe_nghiep', 'noi_cong_tac', 'hoc_vi', 'hoc_ham', 'giai_thuong']) {
  check(`form đề xuất bỏ ${k}`, !new RegExp(`'${k}'`).test(list));
}
for (const k of ['so_dien_thoai', 'dia_chi']) {
  check(`form đề xuất giữ ${k}`, new RegExp(`'${k}'`).test(list));
}

// Bấm tên trên cây: vùng no-pan không được return sớm (sẽ giữ cờ "vừa kéo").
const canvas = readFileSync('src/components/OrgChartCanvas.tsx', 'utf8');
check('không còn return sớm ở vùng no-pan', !/closest\('\[data-no-pan="true"\]'\)\) return;/.test(canvas));
check('bấm thẻ tiêu thụ cờ kéo', /dragStateRef\.current\.moved = false;\s*\n\s*return;/.test(canvas));

// Hướng dẫn lần đầu: ghi đã xem ngay khi tự mở; nút Hướng dẫn có cả khi thu gọn.
const app = readFileSync('src/App.tsx', 'utf8');
check('hướng dẫn ghi đã xem ngay khi tự mở', /!guideSeen\(\)\) \{\s*\n\s*markGuideSeen\(\);\s*\n\s*setGuideOpen\(true\);/.test(app));
check('nút Hướng dẫn khi thu gọn', /headerCollapsed && \(\s*\n\s*<button[\s\S]{0,200}setGuideOpen\(true\)/.test(app));

console.log(`test-mo-phan-024: ${passed} đạt, ${failed} không đạt`);
if (failed) process.exit(1);
