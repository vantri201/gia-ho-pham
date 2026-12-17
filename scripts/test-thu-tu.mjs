// Test chèn/dịch thứ tự anh chị em (chốt 13/12/2026).
// Chạy: node --experimental-strip-types scripts/test-thu-tu.mjs
import { applySiblingOrderShift } from '../src/utils/genealogyRules.ts';

const base = {
  doi: 6, id_bo: 'CHA', id_chong: '', thu_tu: 1, trang_thai: 'con_song', nam_sinh: '',
  ngay_mat: '', ngay_gio_am: '', thong_tin_chong: '', nghe_nghiep: '', noi_cong_tac: '',
  hoc_vi: '', hoc_ham: '', giai_thuong: '', so_dien_thoai: '', dia_chi: '', ghi_chu: '',
  chua_xac_minh: false, id_me: '', version: 1,
};
const M = (id, ho_ten, vai_tro, thu_tu, extra = {}) => ({
  ...base, id, ho_ten, vai_tro, gioi_tinh: vai_tro === 'xuat_dinh' ? 'Nam' : 'Nu', thu_tu, ...extra,
});

// Nhà mẫu: MÙI 1, LAN 2, HUỆ 3
const family = () => [
  M('MUI', 'MẪU VĂN MÙI', 'xuat_dinh', 1),
  M('LAN', 'MẪU NGỌC LAN', 'con_gai', 2),
  M('HUE', 'MẪU THỊ HUỆ', 'con_gai', 3),
];
const order = (rows) =>
  rows.filter((m) => m.id_bo === 'CHA').sort((a, b) => a.thu_tu - b.thu_tu).map((m) => `${m.id}:${m.thu_tu}`).join(' ');

let pass = 0, fail = 0;
const check = (name, got, want) => {
  if (got === want) { pass++; console.log(`ĐẠT ${name}: ${got}`); }
  else { fail++; console.log(`SAI ${name}: được ${got}, mong ${want}`); }
};

// 1) Thêm LUYỆN Thứ 1 -> MÙI 2, LAN 3, HUỆ 4; changedRows gồm cả 3 người cũ
{
  const r = applySiblingOrderShift(family(), [M('LUYEN', 'MẪU THỊ LUYỆN', 'con_gai', 1)]);
  check('thêm Thứ 1 đẩy +1', order(r.members), 'LUYEN:1 MUI:2 LAN:3 HUE:4');
  check('changedRows đủ người bị dịch', r.changedRows.map((m) => m.id).sort().join(','), 'HUE,LAN,LUYEN,MUI');
}
// 2) Thêm Thứ 2 -> chèn giữa
{
  const r = applySiblingOrderShift(family(), [M('X', 'X', 'con_gai', 2)]);
  check('thêm Thứ 2', order(r.members), 'MUI:1 X:2 LAN:3 HUE:4');
}
// 3) Thêm cuối Thứ 99 -> clamp cuối, người cũ không đổi
{
  const r = applySiblingOrderShift(family(), [M('X', 'X', 'con_gai', 99)]);
  check('thêm cuối', order(r.members), 'MUI:1 LAN:2 HUE:3 X:4');
  check('thêm cuối chỉ ghi người mới', r.changedRows.map((m) => m.id).join(','), 'X');
}
// 4) Sửa HUỆ 3 -> 1: MÙI/LAN dịch +1
{
  const prev = family();
  const r = applySiblingOrderShift(prev, [{ ...prev[2], thu_tu: 1 }]);
  check('sửa 3->1', order(r.members), 'HUE:1 MUI:2 LAN:3');
}
// 5) Sửa MÙI 1 -> 3: LAN/HUỆ dịch -1 đóng hở
{
  const prev = family();
  const r = applySiblingOrderShift(prev, [{ ...prev[0], thu_tu: 3 }]);
  check('sửa 1->3', order(r.members), 'LAN:1 HUE:2 MUI:3');
}
// 6) Xoá LAN: HUỆ 3->2
{
  const r = applySiblingOrderShift(family(), [], ['LAN']);
  check('xoá đóng hở', order(r.members), 'MUI:1 HUE:2');
  check('xoá ghi hàng bị dịch', r.changedRows.map((m) => m.id).join(','), 'HUE');
}
// 7) Con dâu chưa rõ chồng luôn cuối dù thu_tu ghi 1
{
  const prev = [...family(), M('DAU', 'CON DÂU', 'vo_dau', 4)];
  const r = applySiblingOrderShift(prev, [M('LUYEN', 'MẪU THỊ LUYỆN', 'con_gai', 1)]);
  check('con dâu chưa rõ chồng cuối', order(r.members), 'LUYEN:1 MUI:2 LAN:3 HUE:4 DAU:5');
}
// 8) Vợ có chồng không bị dịch (thu_tu là thứ vợ)
{
  const prev = [...family(), M('MUI_V1', 'VỢ MÙI', 'vo_dau', 1, { id_bo: '', id_chong: 'MUI' })];
  const r = applySiblingOrderShift(prev, [M('LUYEN', 'MẪU THỊ LUYỆN', 'con_gai', 1)]);
  const wife = r.members.find((m) => m.id === 'MUI_V1');
  check('vợ giữ thứ vợ', String(wife.thu_tu), '1');
  check('vợ không vào changedRows', String(r.changedRows.some((m) => m.id === 'MUI_V1')), 'false');
}
// 9) Đổi nhà: LAN sang nhà khác Thứ 1 -> nhà cũ đóng hở
{
  const prev = [...family(), M('K1', 'K1', 'xuat_dinh', 1, { id_bo: 'CHA2' })];
  const r = applySiblingOrderShift(prev, [{ ...prev[1], id_bo: 'CHA2', thu_tu: 1 }]);
  check('đổi nhà đóng hở nhà cũ', order(r.members), 'MUI:1 HUE:2');
  const nha2 = r.members.filter((m) => m.id_bo === 'CHA2').sort((a, b) => a.thu_tu - b.thu_tu).map((m) => `${m.id}:${m.thu_tu}`).join(' ');
  check('đổi nhà chèn nhà mới', nha2, 'LAN:1 K1:2');
}
// 10) Sửa không liên quan thứ tự: không dịch ai
{
  const prev = family();
  const r = applySiblingOrderShift(prev, [{ ...prev[0], ghi_chu: 'ghi chú mới' }]);
  check('sửa ghi chú giữ thứ tự', order(r.members), 'MUI:1 LAN:2 HUE:3');
  check('sửa ghi chú chỉ ghi 1 hàng', r.changedRows.map((m) => m.id).join(','), 'MUI');
}

console.log(`\nKết quả: Đúng ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
