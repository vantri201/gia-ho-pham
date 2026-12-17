// Lệnh 024: lõi đổi mật khẩu (Admin hoặc Thành viên) — chạy trên máy chủ.
// Tách khỏi api/doi-mat-khau.ts để test được với fetch giả
// (scripts/test-doi-mat-khau-024.ts). Tên file bắt đầu bằng "_" nên Vercel
// không coi là một đường dẫn /api riêng.
//
// Luồng:
// 1. Kiểm phiên đăng nhập gửi kèm (Authorization: Bearer <access token>)
//    là tài khoản có app_metadata.role = 'admin'.
// 2. Kiểm mật khẩu Admin hiện tại bằng cách đăng nhập lại thật trên Supabase
//    Auth (không so ở trình duyệt), rồi đăng xuất ngay phiên kiểm đó.
// 3. Đổi mật khẩu tài khoản đích bằng khóa service role (chỉ có trên máy chủ).
// Không bao giờ ghi mật khẩu ra log hay trả lại trong phản hồi.

export type DoiMatKhauTarget = 'admin' | 'member';

export const MIN_PASSWORD_LENGTH: Record<DoiMatKhauTarget, number> = { admin: 8, member: 6 };
export const MAX_PASSWORD_BYTES = 72;

export interface DoiMatKhauEnv {
  supabaseUrl: string;
  serviceKey: string;
  /** Email tài khoản Thành viên (VITE_MEMBER_EMAIL), dùng khi có nhiều tài khoản role member. */
  memberEmail?: string;
}

export interface DoiMatKhauInput {
  token: string;
  target: unknown;
  currentAdminPassword: unknown;
  newPassword: unknown;
}

export interface DoiMatKhauResult {
  status: number;
  body: { ok?: true; target?: DoiMatKhauTarget; error?: string };
}

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

function fail(status: number, error: string): DoiMatKhauResult {
  return { status, body: { error } };
}

/** Giống newPasswordProblem trong src/utils/matKhau.ts (test so khớp hai bên). */
export function newPasswordProblem(
  target: DoiMatKhauTarget,
  newPassword: string,
  currentAdminPassword: string,
): string {
  const who = target === 'admin' ? 'Admin' : 'Thành viên';
  if (!newPassword) return 'Chưa nhập mật khẩu mới.';
  if (newPassword !== newPassword.trim()) {
    return 'Mật khẩu mới không được có dấu cách ở đầu hoặc cuối.';
  }
  if ([...newPassword].length < MIN_PASSWORD_LENGTH[target]) {
    return `Mật khẩu ${who} mới tối thiểu ${MIN_PASSWORD_LENGTH[target]} ký tự.`;
  }
  if (new TextEncoder().encode(newPassword).length > MAX_PASSWORD_BYTES) {
    return 'Mật khẩu mới quá dài (tối đa khoảng 70 ký tự không dấu).';
  }
  const current = currentAdminPassword.trim();
  if (target === 'admin' && newPassword === current) {
    return 'Mật khẩu Admin mới phải khác mật khẩu hiện tại.';
  }
  if (target === 'member' && newPassword === current) {
    return 'Không đặt mật khẩu Thành viên trùng mật khẩu Admin.';
  }
  return '';
}

interface AuthUser {
  id: string;
  email?: string;
  app_metadata?: { role?: string };
}

async function readJson(res: Response): Promise<any> {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

export async function doiMatKhau(
  input: DoiMatKhauInput,
  env: DoiMatKhauEnv,
  fetchFn: FetchFn = fetch,
): Promise<DoiMatKhauResult> {
  const base = (env.supabaseUrl || '').replace(/\/$/, '');
  const key = env.serviceKey || '';
  if (!base || !key) {
    return fail(
      500,
      'Máy chủ chưa đặt biến SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY (đặt trên Vercel, không tiền tố VITE_).',
    );
  }
  if (!input.token) return fail(401, 'Cần đăng nhập Admin để đổi mật khẩu.');

  const target = input.target;
  if (target !== 'admin' && target !== 'member') {
    return fail(400, 'Chưa chọn đổi mật khẩu cho Admin hay Thành viên.');
  }
  if (typeof input.currentAdminPassword !== 'string' || typeof input.newPassword !== 'string') {
    return fail(400, 'Thiếu mật khẩu.');
  }
  const current = input.currentAdminPassword.trim();
  const next = input.newPassword;
  if (!current) return fail(400, 'Chưa nhập mật khẩu Admin hiện tại.');
  const problem = newPasswordProblem(target, next, current);
  if (problem) return fail(400, problem);

  const authHeaders = { apikey: key, 'content-type': 'application/json' };

  // 1. Phiên gửi kèm phải là Admin.
  const meRes = await fetchFn(`${base}/auth/v1/user`, {
    headers: { ...authHeaders, Authorization: `Bearer ${input.token}` },
  });
  if (!meRes.ok) return fail(401, 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập Admin lại.');
  const me = (await readJson(meRes)) as AuthUser;
  if (me?.app_metadata?.role !== 'admin' || !me.id || !me.email) {
    return fail(403, 'Chỉ Admin mới đổi được mật khẩu.');
  }

  // 2. Kiểm mật khẩu Admin hiện tại bằng đăng nhập lại thật.
  const loginRes = await fetchFn(`${base}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({ email: me.email, password: current }),
  });
  if (loginRes.status === 429) {
    return fail(429, 'Nhập sai nhiều lần. Đợi vài phút rồi thử lại.');
  }
  if (!loginRes.ok) return fail(403, 'Mật khẩu Admin hiện tại không đúng.');
  const login = await readJson(loginRes);
  if (login?.user?.id && login.user.id !== me.id) {
    return fail(403, 'Mật khẩu Admin hiện tại không đúng.');
  }
  if (typeof login?.access_token === 'string') {
    // Đăng xuất phiên vừa tạo để kiểm, không để lại phiên thừa.
    try {
      await fetchFn(`${base}/auth/v1/logout?scope=local`, {
        method: 'POST',
        headers: { ...authHeaders, Authorization: `Bearer ${login.access_token}` },
      });
    } catch {
      /* bỏ qua: phiên kiểm tự hết hạn */
    }
  }

  // 3. Xác định tài khoản đích.
  let targetId = me.id;
  if (target === 'member') {
    const listRes = await fetchFn(`${base}/auth/v1/admin/users?page=1&per_page=200`, {
      headers: { ...authHeaders, Authorization: `Bearer ${key}` },
    });
    if (!listRes.ok) return fail(502, 'Không đọc được danh sách tài khoản trên Supabase.');
    const list = await readJson(listRes);
    const users: AuthUser[] = Array.isArray(list?.users) ? list.users : [];
    const members = users.filter((u) => u?.app_metadata?.role === 'member');
    let chosen: AuthUser | undefined;
    if (members.length === 1) {
      chosen = members[0];
    } else if (members.length > 1 && env.memberEmail) {
      const want = env.memberEmail.trim().toLowerCase();
      chosen = members.find((u) => (u.email || '').toLowerCase() === want);
    }
    if (!chosen) {
      return fail(
        409,
        members.length === 0
          ? 'Chưa có tài khoản Thành viên (role member) trên Supabase.'
          : 'Có nhiều tài khoản Thành viên; đặt biến VITE_MEMBER_EMAIL đúng email tài khoản dùng chung.',
      );
    }
    targetId = chosen.id;
  }

  // Lệnh 037: màn đăng nhập chỉ còn 1 nút, thử mật khẩu Thành viên trước.
  // Mật khẩu Admin mới mà trùng mật khẩu Thành viên thì Admin sẽ chỉ vào được
  // quyền Thành viên. Thử đăng nhập email Thành viên bằng mật khẩu mới: vào
  // được nghĩa là trùng, không đổi. (Cần biến VITE_MEMBER_EMAIL trên Vercel.)
  if (target === 'admin' && env.memberEmail && env.memberEmail.trim()) {
    const sameRes = await fetchFn(`${base}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ email: env.memberEmail.trim(), password: next }),
    });
    if (sameRes.ok) {
      const same = await readJson(sameRes);
      if (typeof same?.access_token === 'string') {
        try {
          await fetchFn(`${base}/auth/v1/logout?scope=local`, {
            method: 'POST',
            headers: { ...authHeaders, Authorization: `Bearer ${same.access_token}` },
          });
        } catch {
          /* bỏ qua: phiên kiểm tự hết hạn */
        }
      }
      return fail(400, 'Không đặt mật khẩu Admin trùng mật khẩu Thành viên.');
    }
    if (sameRes.status === 429) {
      return fail(429, 'Nhập sai nhiều lần. Đợi vài phút rồi thử lại.');
    }
  }

  // 4. Đổi mật khẩu bằng khóa service role.
  const putRes = await fetchFn(`${base}/auth/v1/admin/users/${encodeURIComponent(targetId)}`, {
    method: 'PUT',
    headers: { ...authHeaders, Authorization: `Bearer ${key}` },
    body: JSON.stringify({ password: next }),
  });
  if (!putRes.ok) {
    const err = await readJson(putRes);
    const msg = String(err?.msg || err?.message || err?.error_description || '');
    if (putRes.status === 422 || /password/i.test(msg)) {
      return fail(400, `Supabase không nhận mật khẩu này${msg ? `: ${msg}` : ''}. Thử mật khẩu dài hơn, có cả chữ và số.`);
    }
    return fail(502, 'Supabase chưa đổi được mật khẩu. Thử lại sau.');
  }
  return { status: 200, body: { ok: true, target } };
}
