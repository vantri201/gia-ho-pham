// Lệnh 037: (1) nút "Tiến độ xác nhận" nằm trong hộp Xác nhận, ngay trên 2 nút
// Đã/Chưa xác nhận, cho cả Thành viên và Admin; nút "Chưa xác nhận" màu vàng.
// Thành viên mở bảng Tiến độ để xem và Copy link chi; ẩn ô "Bạn là ai",
// danh sách chờ duyệt/tranh chấp và nút Duyệt.
// (2) Màn đăng nhập một ô mật khẩu, một nút ĐĂNG NHẬP: thử Thành viên rồi Admin.
import { readFileSync } from 'node:fs';
import { loginAttemptsFor, missingLoginEmailVars } from '../src/lib/loginAccounts';
import { doiMatKhau } from '../api/_doiMatKhau';

let failed = 0;
let passed = 0;
function check(name: string, cond: boolean, extra = '') {
  if (cond) passed += 1;
  else {
    failed += 1;
    console.error(`KHÔNG ĐẠT: ${name} ${extra}`);
  }
}

const both = { admin: 'admin@ho.vn', member: 'tv@ho.vn' };
const auto = loginAttemptsFor(undefined, both);
check('một nút: thử Thành viên trước', auto[0]?.email === 'tv@ho.vn' && auto[0]?.asAdmin === false);
check('một nút: rồi thử Admin', auto[1]?.email === 'admin@ho.vn' && auto[1]?.asAdmin === true);
check('một nút: đúng 2 lần thử', auto.length === 2);
check('asAdmin=false cũng thử cả 2', loginAttemptsFor(false, both).length === 2);
const onlyAdmin = loginAttemptsFor(true, both);
check('bước cần Admin: chỉ thử Admin', onlyAdmin.length === 1 && onlyAdmin[0].asAdmin);
check('thiếu email Thành viên: chỉ thử Admin',
  loginAttemptsFor(undefined, { admin: 'admin@ho.vn', member: '' }).map((a) => a.email).join() === 'admin@ho.vn');
check('thiếu cả 2 email: không thử', loginAttemptsFor(undefined, { admin: '', member: ' ' }).length === 0);
check('2 email trùng: thử 1 lần', loginAttemptsFor(undefined, { admin: 'a@x.vn', member: 'A@x.vn ' }).length === 1);
check('báo đúng tên biến thiếu',
  missingLoginEmailVars(undefined, { admin: '', member: '' }).join() === 'VITE_MEMBER_EMAIL,VITE_ADMIN_EMAIL');

const auth = readFileSync('src/components/AuthAndBackupModal.tsx', 'utf8');
const login = auth.slice(auth.indexOf('export const LoginModal'), auth.indexOf('interface AdminBackupModalProps'));
check('màn đăng nhập có nút ĐĂNG NHẬP', login.includes("'ĐĂNG NHẬP'") && login.includes('data-nut-dang-nhap'));
check('không còn nút "Đăng nhập Admin"', !login.includes('Đăng nhập Admin'));
check('không còn nút "Đăng nhập Thành viên"', !login.includes('Đăng nhập Thành viên'));
check('chỉ 1 nút submit', (login.match(/type="submit"/g) ?? []).length === 1);
check('gọi onLogin không kèm asAdmin', /onLogin\(password\)/.test(login));
check('lỗi chung, không nói sai mật khẩu nào', login.includes('Mật khẩu không đúng. Vui lòng kiểm tra lại.') && !/Mật khẩu (Admin|Thành viên) không đúng/.test(login));

const store = readFileSync('src/hooks/useGenealogyStore.ts', 'utf8');
const fn = store.slice(store.indexOf('const loginWithPassword'), store.indexOf('const verifyAdminForEditTab'));
check('store thử lần lượt theo loginAttemptsFor', fn.includes('loginAttemptsFor(asAdmin)') && fn.includes('for (const attempt of attempts)'));
check('lần thử sai thì thử tiếp, không đăng xuất', /if \(error \|\| !data\.user\) continue;/.test(fn));

const list = readFileSync('src/components/ConfirmationListModal.tsx', 'utf8');
const nut = list.indexOf('data-nut-tien-do-trong-xac-nhan');
const loc = list.indexOf("setFilter('da')");
check('hộp Xác nhận có nút Tiến độ', nut > 0 && list.includes('Tiến độ xác nhận'));
check('nút Tiến độ nằm trên 2 nút lọc', nut > 0 && nut < loc);
check('nút Tiến độ chỉ hiện khi có onOpenProgress', list.includes('{onOpenProgress && ('));
check('nút Tiến độ màu vàng cam đậm', list.includes('bg-amber-500') && !list.includes('bg-red-900'));
check('nút Chưa xác nhận màu vàng chanh, khác sắc nút Tiến độ', list.includes('bg-yellow-300') && list.includes('bg-yellow-50') && !/bg-amber-500[^`]*yellow|yellow[^\n]*bg-amber-500/.test(list));

const app = readFileSync('src/App.tsx', 'utf8');
const listJsx = app.slice(app.indexOf('<ConfirmationListModal'), app.indexOf('<KinshipModal'));
check('App truyền onOpenProgress cho cả Admin và Thành viên', /onOpenProgress=\{\s*store\.role === 'admin' \|\| store\.role === 'member'/.test(listJsx) && listJsx.includes(': undefined'));
check('bấm Tiến độ: đóng danh sách, mở bảng', listJsx.includes('setConfirmationListOpen(false)') && listJsx.includes('setConfirmationProgressOpen(true)'));
check('đã bỏ nút khiên Tiến độ trên thanh trên cùng', !app.includes('data-nut-tien-do-xac-nhan'));
const progJsx = app.slice(app.lastIndexOf('{(', app.indexOf('<ConfirmationProgressModal')), app.indexOf('/>', app.indexOf('<ConfirmationProgressModal')));
check('bảng Tiến độ mở được cho Admin và Thành viên, không cho khách', progJsx.startsWith("{(store.role === 'admin' || store.role === 'member') && ("));
check('bảng Tiến độ nhận isAdmin chỉ khi là Admin', progJsx.includes("isAdmin={store.role === 'admin'}"));

// Bảng Tiến độ: phần chỉ Admin nằm trong {isAdmin && …}
const prog = readFileSync('src/components/ConfirmationProgressModal.tsx', 'utf8');
const guarded = (needle: string) => {
  const i = prog.indexOf(needle);
  if (i < 0) return false;
  const g = prog.lastIndexOf('isAdmin &&', i);
  const ternary = prog.lastIndexOf('isAdmin ?', i);
  return Math.max(g, ternary) > 0 && i - Math.max(g, ternary) < 2500;
};
check('isAdmin mặc định false (ẩn phần Admin nếu quên truyền)', prog.includes('isAdmin = false'));
check('ô "Bạn là ai" chỉ Admin', guarded('Bạn là ai? (tên Admin duyệt xác nhận)'));
check('cột Link xác nhận hiện cho cả Thành viên và Admin', prog.includes('<th className="py-2 px-3 font-semibold">Link xác nhận</th>') && !prog.includes('{isAdmin && <th'));
check('nút Copy link chi hiện cho cả Thành viên và Admin', prog.includes('data-copy-link-chi') && prog.includes('copyBranchLink(b.head)') && !prog.includes('{isAdmin && (\n                      <td'));
check('danh sách chờ duyệt + nút Duyệt chỉ Admin', guarded('Chờ Admin duyệt xác nhận') && guarded('Duyệt Đã xác nhận'));
check('danh sách tranh chấp chỉ Admin', guarded('Tranh chấp ({disputeList.length})'));
check('hàm duyệt tự chặn khi không phải Admin', /const approve = async[^]*?if \(!isAdmin\) return;/.test(prog));
check('Thành viên thấy lời copy link chi', prog.includes('data-tien-do-thanh-vien') && prog.includes('Bạn có thể copy link từng chi'));
const adminSection = prog.indexOf('{isAdmin && (\n          <>');
const theoDoi = prog.indexOf('>Theo đời</h3>');
check('Tổng hiện cho mọi người', prog.indexOf('Tổng: Đã xác nhận') < prog.indexOf('isAdmin &&'));
check('Theo đời hiện cho mọi người (sau bảng chi, trước phần chỉ Admin)', theoDoi > prog.indexOf('</table>') && adminSection > theoDoi);

// Đổi mật khẩu Admin: không cho trùng mật khẩu Thành viên (nếu trùng, nút
// ĐĂNG NHẬP sẽ vào quyền Thành viên trước và Admin mất quyền).
{
  const URL0 = 'https://gia.example.supabase.co';
  const KEY = 'service-key-gia';
  const ADMIN = { id: 'u-admin', email: 'admin@ho.local', app_metadata: { role: 'admin' } };
  const MEMBER = { id: 'u-member', email: 'tv@ho.local', app_metadata: { role: 'member' } };
  const passwords: Record<string, string> = { 'admin@ho.local': 'Admin-cu-123', 'tv@ho.local': 'thanhvien-2026' };
  const users = [ADMIN, MEMBER];
  let puts = 0;
  const fn = async (url: string, init: RequestInit = {}) => {
    const headers = (init.headers ?? {}) as Record<string, string>;
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    const json = (b: unknown, st = 200) => new Response(JSON.stringify(b), { status: st });
    const path = url.replace(URL0, '');
    if (path === '/auth/v1/user') return headers.Authorization === 'Bearer tok-admin' ? json(ADMIN) : json({}, 401);
    if (path === '/auth/v1/token?grant_type=password') {
      if (passwords[body.email] === body.password) {
        return json({ access_token: 'tok-kiem', user: users.find((u) => u.email === body.email) });
      }
      return json({ error: 'invalid_grant' }, 400);
    }
    if (path === '/auth/v1/logout?scope=local') return new Response(null, { status: 204 });
    if (path.startsWith('/auth/v1/admin/users/') && init.method === 'PUT') {
      puts += 1;
      const id = decodeURIComponent(path.split('/').pop()!);
      const u = users.find((x) => x.id === id)!;
      passwords[u.email] = body.password;
      return json(u);
    }
    return json({}, 404);
  };
  const env = { supabaseUrl: URL0, serviceKey: KEY, memberEmail: 'tv@ho.local' };
  const req = (newPassword: string) => ({ token: 'tok-admin', target: 'admin', currentAdminPassword: 'Admin-cu-123', newPassword });
  const r1 = await doiMatKhau(req('thanhvien-2026'), env, fn);
  check('đổi Admin trùng mk Thành viên → từ chối', r1.status === 400 && /trùng mật khẩu Thành viên/.test(String(r1.body.error)));
  check('trùng thì không đổi gì', puts === 0 && passwords['admin@ho.local'] === 'Admin-cu-123');
  const r2 = await doiMatKhau(req('Admin-moi-2026'), env, fn);
  check('đổi Admin khác mk Thành viên → được', r2.status === 200 && passwords['admin@ho.local'] === 'Admin-moi-2026');
}

console.log(`test-tien-do-dang-nhap-037: ${passed} đạt, ${failed} không đạt`);
if (failed > 0) process.exit(1);
