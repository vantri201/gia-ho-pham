// Lệnh 031: nút xóa ảnh mộ, ảnh bia mộ, ảnh đại diện.
// Thêm, thay ảnh không cần duyệt. Thành viên xóa = đề xuất chờ Admin duyệt;
// đang chờ thì ô bị khóa (không tải, không thay). Admin xóa ngay.
import { readFileSync } from 'node:fs';
import { anhChoXoa, CHO_XOA_THONG_BAO, graveSlotProblem, isChoXoa } from '../src/utils/moPhan';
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

function anh(id: string, kind: MemberMedia['kind'], caption: string, at: string, cho = '', luc = ''): MemberMedia {
  return { id, member_id: 'P1', kind, url: `${kind}/${id}.jpg`, caption, created_at: at, xoa_de_xuat_boi: cho, xoa_de_xuat_luc: luc } as MemberMedia;
}

// 1. Nhận biết ảnh chờ xóa.
check('ảnh thường không chờ xóa', !isChoXoa(anh('a', 'mo', 'Ảnh mộ', '1')));
check('ảnh có người đề xuất là chờ xóa', isChoXoa(anh('a', 'mo', 'Ảnh mộ', '1', 'Nguyễn Văn A', '2026-12-15T11:00')));
check('undefined không lỗi', !isChoXoa(undefined));

// 2. Danh sách chờ duyệt của Admin: chỉ ảnh mộ + ảnh đại diện, xếp theo giờ đề xuất.
const ds = [
  anh('m', 'mo', 'Ảnh mộ', '1', 'B', '2026-12-15T12:00'),
  anh('v', 'avatar', '', '1', 'A', '2026-12-15T11:00'),
  anh('p', 'photo', '', '1', 'C', '2026-12-15T10:00'),
  anh('b', 'mo', 'Ảnh bia mộ', '1'),
];
const cho = anhChoXoa(ds);
check('chỉ lấy ảnh mộ và ảnh đại diện đang chờ', cho.length === 2, String(cho.length));
check('xếp theo giờ đề xuất', cho[0]?.id === 'v' && cho[1]?.id === 'm');

// 3. Ô đang chờ xóa bị khóa cả thêm lẫn thay; ô khác không ảnh hưởng.
const hai = [anh('m', 'mo', 'Ảnh mộ', '1', 'B', '2026-12-15T12:00'), anh('b', 'mo', 'Ảnh bia mộ', '2')];
check('ô chờ xóa: thay bị chặn', graveSlotProblem(hai, 'mo', true) === CHO_XOA_THONG_BAO);
check('ô chờ xóa: thêm bị chặn', graveSlotProblem(hai, 'mo') === CHO_XOA_THONG_BAO);
check('ô bia không chờ: thay được', graveSlotProblem(hai, 'bia', true) === '');
check('thông báo nói rõ chờ Admin', CHO_XOA_THONG_BAO.includes('chờ Admin duyệt xóa'));
// Sau khi Admin duyệt, dòng ảnh bị xóa → ô trống, tải ảnh mới được.
check('duyệt xong ô trống: thêm được', graveSlotProblem([hai[1]], 'mo') === '');

// 4. Giao diện có nút xóa ở góc + dải chờ duyệt.
const moPhan = readFileSync('src/components/MoPhanSection.tsx', 'utf8');
const media = readFileSync('src/components/MemberMediaSections.tsx', 'utf8');
const queue = readFileSync('src/components/ApprovalQueueModal.tsx', 'utf8');
const store = readFileSync('src/hooks/useGenealogyStore.ts', 'utf8');
const app = readFileSync('src/App.tsx', 'utf8');
check('Mộ phần có nút xóa', moPhan.includes('data-nut-xoa-anh="true"'));
check('Mộ phần nút xóa ở góc trên phải', /data-nut-xoa-anh[\s\S]{0,400}top-1 right-1|top-1 right-1[\s\S]{0,400}data-nut-xoa-anh/.test(moPhan));
check('Mộ phần có dải chờ xóa', moPhan.includes('data-cho-xoa="true"'));
check('Ảnh đại diện có nút xóa', media.includes('data-nut-xoa-anh="true"'));
check('Ảnh đại diện có dải chờ xóa', media.includes('data-cho-xoa="true"'));
check('Hàng duyệt có mục ảnh chờ xóa', queue.includes('data-anh-cho-xoa="true"'));
check('Hàng duyệt có nút Duyệt xóa và Giữ ảnh', queue.includes('Duyệt xóa') && queue.includes('Giữ ảnh'));
check('store gọi de_xuat_xoa_anh', store.includes("'de_xuat_xoa_anh'"));
check('store gọi thay_anh_mo', store.includes("'thay_anh_mo'"));
check('store có xoaAnh, duyetXoaAnh, giuAnh', ['xoaAnh', 'duyetXoaAnh', 'giuAnh'].every((f) => store.includes(f)));
check('badge Duyệt đếm cả ảnh chờ xóa', app.includes('anhChoXoa(store.media).length'));

// 5. SQL 031 riêng, chạy nhiều lần được, thông báo khớp với app.
const sql = readFileSync('supabase/031-xoa-anh.sql', 'utf8');
const schema = readFileSync('supabase/schema.sql', 'utf8');
check('SQL thêm 2 cột (if not exists)', sql.includes('add column if not exists xoa_de_xuat_boi') && sql.includes('add column if not exists xoa_de_xuat_luc'));
check('SQL có 2 hàm mới', sql.includes('function public.de_xuat_xoa_anh') && sql.includes('function public.thay_anh_mo'));
check('SQL chặn đổi ảnh đại diện khi chờ xóa', /set_member_avatar[\s\S]*xoa_de_xuat_boi/.test(sql));
check('thông báo SQL khớp regex app', (sql.match(/cho duyet xoa/gi) ?? []).length >= 2 && /\/cho duyet xoa\/i/.test(store));
check('SQL cấp quyền authenticated, bỏ anon', sql.includes('to authenticated') && sql.includes('from anon, public'));
check('schema.sql có cùng phần 031', schema.includes('function public.thay_anh_mo') && schema.includes('xoa_de_xuat_boi'));
check('SQL không có khóa bí mật', !/service_role|eyJ/i.test(sql));

console.log(`test-xoa-anh-031: ${passed} đạt, ${failed} không đạt`);
if (failed > 0) process.exit(1);
