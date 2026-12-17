// Lệnh 024: test đổi mật khẩu (máy chủ /api/doi-mat-khau) bằng Supabase Auth giả.
import { doiMatKhau, newPasswordProblem as serverRule } from '../api/_doiMatKhau';
import { POST as handler } from '../api/doi-mat-khau';
import { newPasswordProblem as clientRule } from '../src/utils/matKhau';

let failed = 0;
let passed = 0;
function check(name: string, cond: boolean, extra = '') {
  if (cond) passed += 1;
  else {
    failed += 1;
    console.error(`KHÔNG ĐẠT: ${name} ${extra}`);
  }
}

const URL0 = 'https://gia.example.supabase.co';
const KEY = 'service-key-gia';
const ADMIN = { id: 'u-admin', email: 'admin@gia-pha.local', app_metadata: { role: 'admin' } };
const MEMBER = { id: 'u-member', email: 'thanhvien@gia-pha.local', app_metadata: { role: 'member' } };
const MEMBER2 = { id: 'u-member2', email: 'khac@gia-pha.local', app_metadata: { role: 'member' } };

interface Call { url: string; method: string; body: any; auth: string }

function fakeAuth(opts: {
  passwords?: Record<string, string>;
  tokens?: Record<string, any>;
  users?: any[];
  loginStatus?: number;
  putStatus?: number;
} = {}) {
  const passwords = opts.passwords ?? { 'admin@gia-pha.local': 'Admin-cu-123' };
  const tokens = opts.tokens ?? { 'tok-admin': ADMIN, 'tok-member': MEMBER };
  const users = opts.users ?? [ADMIN, MEMBER];
  const calls: Call[] = [];
  const fn = async (url: string, init: RequestInit = {}) => {
    const headers = (init.headers ?? {}) as Record<string, string>;
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    const call = { url, method: init.method ?? 'GET', body, auth: headers.Authorization ?? '' };
    calls.push(call);
    const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s });
    if (headers.apikey !== KEY) return json({ msg: 'no apikey' }, 401);
    const path = url.replace(URL0, '');
    if (path === '/auth/v1/user') {
      const u = tokens[call.auth.replace('Bearer ', '')];
      return u ? json(u) : json({ msg: 'bad jwt' }, 401);
    }
    if (path === '/auth/v1/token?grant_type=password') {
      if (opts.loginStatus) return json({ msg: 'x' }, opts.loginStatus);
      if (passwords[body.email] === body.password) {
        const u = users.find((x) => x.email === body.email);
        return json({ access_token: 'tok-kiem', user: u });
      }
      return json({ error: 'invalid_grant' }, 400);
    }
    if (path === '/auth/v1/logout?scope=local') return new Response(null, { status: 204 });
    if (path.startsWith('/auth/v1/admin/users?')) {
      return call.auth === `Bearer ${KEY}` ? json({ users }) : json({}, 403);
    }
    if (path.startsWith('/auth/v1/admin/users/') && call.method === 'PUT') {
      if (call.auth !== `Bearer ${KEY}`) return json({}, 403);
      if (opts.putStatus) return json({ msg: 'Password should be at least 8 characters' }, opts.putStatus);
      const id = decodeURIComponent(path.split('/').pop()!);
      const u = users.find((x) => x.id === id);
      if (!u) return json({}, 404);
      passwords[u.email] = body.password;
      return json(u);
    }
    return json({ msg: 'not found' }, 404);
  };
  return { fn, calls, passwords };
}

const env = { supabaseUrl: URL0, serviceKey: KEY, memberEmail: '' };
const req = (o: Partial<{ token: string; target: unknown; currentAdminPassword: unknown; newPassword: unknown }>) => ({
  token: 'tok-admin',
  target: 'member',
  currentAdminPassword: 'Admin-cu-123',
  newPassword: 'tv2026',
  ...o,
});

async function main() {
  // Thiếu biến máy chủ
  {
    const r = await doiMatKhau(req({}), { supabaseUrl: '', serviceKey: '' }, fakeAuth().fn);
    check('thiếu biến server → 500', r.status === 500);
  }
  // Không có phiên
  {
    const r = await doiMatKhau(req({ token: '' }), env, fakeAuth().fn);
    check('không token → 401', r.status === 401);
  }
  // Đích sai
  {
    const r = await doiMatKhau(req({ target: 'root' }), env, fakeAuth().fn);
    check('target lạ → 400', r.status === 400);
  }
  // Luật mật khẩu mới
  for (const [name, o, msg] of [
    ['tv 5 ký tự', { newPassword: '12345' }, 'tối thiểu 6'],
    ['admin 7 ký tự', { target: 'admin', newPassword: 'abcdefg' }, 'tối thiểu 8'],
    ['tv trùng mk admin', { newPassword: 'Admin-cu-123' }, 'trùng mật khẩu Admin'],
    ['admin mới = cũ', { target: 'admin', newPassword: 'Admin-cu-123' }, 'khác mật khẩu hiện tại'],
    ['dấu cách đầu', { newPassword: ' tv2026x' }, 'dấu cách'],
    ['quá dài', { newPassword: 'ạ'.repeat(30) }, 'quá dài'],
    ['thiếu mk hiện tại', { currentAdminPassword: '  ' }, 'mật khẩu Admin hiện tại'],
  ] as const) {
    const a = fakeAuth();
    const r = await doiMatKhau(req(o as any), env, a.fn);
    check(`luật: ${name} → 400`, r.status === 400 && String(r.body.error).includes(msg), JSON.stringify(r));
    check(`luật: ${name} không gọi Supabase`, a.calls.length === 0);
  }
  // Phiên hết hạn / không phải Admin
  {
    const r = await doiMatKhau(req({ token: 'tok-gia' }), env, fakeAuth().fn);
    check('token sai → 401', r.status === 401);
    const r2 = await doiMatKhau(req({ token: 'tok-member' }), env, fakeAuth().fn);
    check('phiên Thành viên → 403', r2.status === 403);
  }
  // Sai mật khẩu Admin hiện tại: không đổi gì
  {
    const a = fakeAuth();
    const r = await doiMatKhau(req({ currentAdminPassword: 'sai-roi' }), env, a.fn);
    check('sai mk hiện tại → 403', r.status === 403 && /không đúng/.test(String(r.body.error)));
    check('sai mk hiện tại: không PUT', !a.calls.some((c) => c.method === 'PUT'));
    check('sai mk hiện tại: mk thành viên không đổi', a.passwords['thanhvien@gia-pha.local'] === undefined);
  }
  // Thử sai nhiều lần
  {
    const r = await doiMatKhau(req({}), env, fakeAuth({ loginStatus: 429 }).fn);
    check('429 → 429', r.status === 429);
  }
  // Đổi mật khẩu Thành viên thành công
  {
    const a = fakeAuth();
    const r = await doiMatKhau(req({}), env, a.fn);
    check('đổi tv → 200', r.status === 200 && r.body.ok === true && r.body.target === 'member', JSON.stringify(r));
    check('đổi tv: mk mới đã đặt', a.passwords['thanhvien@gia-pha.local'] === 'tv2026');
    check('đổi tv: mk admin giữ nguyên', a.passwords['admin@gia-pha.local'] === 'Admin-cu-123');
    const put = a.calls.find((c) => c.method === 'PUT');
    check('đổi tv: PUT đúng người', !!put && put.url.endsWith('/admin/users/u-member'));
    check('đổi tv: PUT dùng khóa service', put?.auth === `Bearer ${KEY}`);
    check('đổi tv: đăng xuất phiên kiểm', a.calls.some((c) => c.url.includes('/logout') && c.auth === 'Bearer tok-kiem'));
    check('đổi tv: mật khẩu không nằm trên URL', a.calls.every((c) => !c.url.includes('tv2026') && !c.url.includes('Admin-cu-123')));
    check('đổi tv: phản hồi không chứa mật khẩu', !JSON.stringify(r.body).includes('tv2026'));
    check('đổi tv: kiểm mk trước khi PUT', a.calls.findIndex((c) => c.url.includes('grant_type=password')) < a.calls.findIndex((c) => c.method === 'PUT'));
  }
  // Đổi mật khẩu Admin thành công
  {
    const a = fakeAuth();
    const r = await doiMatKhau(req({ target: 'admin', newPassword: 'Admin-moi-2026' }), env, a.fn);
    check('đổi admin → 200', r.status === 200 && r.body.target === 'admin');
    check('đổi admin: mk mới', a.passwords['admin@gia-pha.local'] === 'Admin-moi-2026');
    check('đổi admin: không đọc danh sách user', !a.calls.some((c) => c.url.includes('/admin/users?')));
    const r2 = await doiMatKhau(req({ target: 'admin', newPassword: 'X-khac-2026' }), env, a.fn);
    check('mk cũ hết dùng được', r2.status === 403);
  }
  // Nhiều / không có tài khoản Thành viên
  {
    const users = [ADMIN, MEMBER, MEMBER2];
    const r = await doiMatKhau(req({}), env, fakeAuth({ users }).fn);
    check('2 tài khoản tv, không email → 409', r.status === 409);
    const a = fakeAuth({ users });
    const r2 = await doiMatKhau(req({}), { ...env, memberEmail: 'KHAC@gia-pha.local' }, a.fn);
    check('2 tài khoản tv + email → đổi đúng', r2.status === 200 && a.passwords['khac@gia-pha.local'] === 'tv2026');
    const r3 = await doiMatKhau(req({}), env, fakeAuth({ users: [ADMIN] }).fn);
    check('không có tài khoản tv → 409', r3.status === 409);
  }
  // Supabase từ chối mật khẩu
  {
    const r = await doiMatKhau(req({}), env, fakeAuth({ putStatus: 422 }).fn);
    check('422 → 400 kèm lý do', r.status === 400 && /không nhận/.test(String(r.body.error)));
  }
  // Luật trình duyệt = luật máy chủ
  const samples: [any, string, string][] = [
    ['member', '', 'x'], ['member', '12345', 'x'], ['member', '123456', 'x'], ['admin', '1234567', 'x'],
    ['admin', '12345678', 'x'], ['member', ' abcdef', 'x'], ['member', 'abc def', 'x'], ['admin', 'Trùng-123', ' Trùng-123 '],
    ['member', 'Trùng-123', 'Trùng-123'], ['member', 'ạ'.repeat(24), 'x'], ['member', 'ạ'.repeat(25), 'x'], ['admin', 'Ấn-độ-2026', 'x'],
  ];
  for (const [t, n, c] of samples) {
    check(`luật 2 bên giống: ${t}/${n}`, clientRule(t, n, c) === serverRule(t, n, c));
  }
  check('luật: dấu cách giữa hợp lệ', clientRule('member', 'abc def', 'x') === '');
  // Handler
  {
    const g = await handler(new Request('https://x/api/doi-mat-khau', { method: 'GET' }));
    check('handler GET → 405', g.status === 405);
    const b = await handler(new Request('https://x/api/doi-mat-khau', { method: 'POST', body: 'không phải json' }));
    check('handler body hỏng → 400', b.status === 400);
    delete process.env.SUPABASE_URL;
    const e = await handler(
      new Request('https://x/api/doi-mat-khau', {
        method: 'POST',
        headers: { authorization: 'Bearer tok-admin' },
        body: JSON.stringify({ target: 'member', currentAdminPassword: 'a', newPassword: 'tv2026' }),
      }),
    );
    check('handler thiếu biến → 500', e.status === 500 && e.headers.get('cache-control') === 'no-store');
  }

  console.log(`test-doi-mat-khau-024: ${passed} đạt, ${failed} không đạt`);
  if (failed) process.exit(1);
}
main();
