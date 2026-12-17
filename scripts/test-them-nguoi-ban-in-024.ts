// Lệnh 024 (gộp bản đầy đủ): nút "Thêm người" trên màn chính cho Thành viên,
// và dòng ngày tháng / LIỆT SỸ / nhà chồng trên bản in.
import { readFileSync } from 'node:fs';
import { personTextLines, posterLifeParts, posterLifeText, posterGioText } from '../src/utils/posterLayout';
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

// 1. Nút "Thêm người" trên màn chính (cả khi thu gọn và khi mở thanh trên).
const app = readFileSync('src/App.tsx', 'utf8');
const nut = app.split('data-testid="nut-them-nguoi"');
check('có 2 nút Thêm người (thu gọn + mở)', nut.length === 3, String(nut.length - 1));
for (let i = 0; i < nut.length - 1; i++) {
  const truoc = nut[i].slice(-400);
  const sau = nut[i + 1].slice(0, 300);
  check(`nút ${i + 1} chỉ cho Thành viên`, /store\.role === 'member'/.test(truoc));
  check(`nút ${i + 1} mở thẳng bước thêm người`, /startWithAdd: true/.test(sau));
  check(`nút ${i + 1} đi qua form đề xuất (chờ Admin duyệt)`, /setProposalState\(/.test(sau));
}
check('ProposalModal nhận startWithAdd', /startWithAdd=\{proposalState\.startWithAdd === true\}/.test(app));
const form = readFileSync('src/components/ProposalModal.tsx', 'utf8');
check('form có 3 cách thêm', ['Thêm con mới', 'Thêm vợ', 'Thêm con dâu chưa rõ chồng'].every((t) => form.includes(t)));
check('form mở ở bước chọn cách thêm', /setAddChooser\(startWithAdd\)/.test(form));

// 2. Bản in: dòng ngày tháng, LIỆT SỸ, nhà chồng.
const nguoi = (p: Partial<Member>): Member =>
  ({
    id: 'X', ho_ten: 'NGUYỄN VĂN MẪU', doi: 5, thu_tu: 1, vai_tro: 'con_trai', gioi_tinh: 'nam',
    id_bo: 'B', id_chong: '', nam_sinh: '', ngay_mat: '', ngay_gio_am: '', trang_thai: 'da_mat',
    ghi_chu: '', thong_tin_chong: '', ...p,
  }) as unknown as Member;
check('sinh + mất đủ ngày', posterLifeText(nguoi({ nam_sinh: '1868', ngay_mat: '19/08/1903' })) === '1868 – 1903'); // lệnh 028: bản in chỉ năm
check('chỉ năm', posterLifeText(nguoi({ nam_sinh: '1895', ngay_mat: '1933' })) === '1895 – 1933');
check('còn sống', posterLifeText(nguoi({ nam_sinh: '1975', trang_thai: 'con_song' })) === '1975 –');
check('thiếu năm sinh', posterLifeText(nguoi({ ngay_mat: '1903-08-19' })) === '– 1903'); // lệnh 028
check('chỉ có giỗ âm', posterLifeText(nguoi({ ngay_gio_am: '24/1' })) === '24/01');
check('người sống không in giỗ', posterLifeText(nguoi({ trang_thai: 'con_song', ngay_gio_am: '24/1' })) === '');
check('không có gì thì rỗng', posterLifeParts(nguoi({})).length === 0);
check('giỗ sai bỏ qua', posterGioText('45/13') === '');

const ls = personTextLines(nguoi({ nam_sinh: '1940', ngay_mat: '1968', ghi_chu: 'Liệt sỹ' }), [], 60);
check('dòng LIỆT SỸ', ls.some((l) => l.kind === 'martyr' && l.text === 'LIỆT SỸ'));
const ns = personTextLines(nguoi({ vai_tro: 'con_gai', thong_tin_chong: 'Lấy chồng bên nhà ông Mẫu' }), [], 60);
check('dòng nhà chồng con gái', ns.filter((l) => l.kind === 'note').map((l) => l.text).join(' ') === 'LẤY CHỒNG BÊN NHÀ ÔNG MẪU');
const nt = personTextLines(nguoi({ vai_tro: 'con_trai', thong_tin_chong: 'Lấy chồng bên nhà ông Mẫu' }), [], 60);
check('con trai không in dòng nhà chồng', !nt.some((l) => l.kind === 'note'));
const hep = personTextLines(nguoi({ nam_sinh: '1868', ngay_mat: '19/8/1903' }), [], 8);
check('ô hẹp: ngày tháng xuống 2 dòng', hep.filter((l) => l.kind === 'life').length === 2);

console.log(`test-them-nguoi-ban-in-024: ${passed} đạt, ${failed} không đạt`);
if (failed) process.exit(1);
