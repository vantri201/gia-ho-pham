// Lệnh 021: email của 2 tài khoản đăng nhập do từng dòng họ tự đặt lúc cài,
// không viết cứng trong code. Đặt ở biến môi trường (Vercel + file .env):
//   VITE_ADMIN_EMAIL    email tài khoản Admin đã tạo trong Supabase Auth
//   VITE_MEMBER_EMAIL   email tài khoản Thành viên dùng chung
// Người dùng không phải gõ email: màn hình đăng nhập chỉ hỏi mật khẩu,
// app tự chọn email theo vai trò. Lưu ý biến VITE_ nằm trong mã chạy trên
// trình duyệt, ai mở trang cũng xem được; chỉ đặt email, không đặt mật khẩu.

const adminEmail = ((import.meta.env?.VITE_ADMIN_EMAIL as string | undefined) ?? '').trim();
const memberEmail = ((import.meta.env?.VITE_MEMBER_EMAIL as string | undefined) ?? '').trim();

export function loginEmailFor(asAdmin: boolean): string {
  return asAdmin ? adminEmail : memberEmail;
}

export function missingLoginEmailVar(asAdmin: boolean): string {
  return asAdmin ? 'VITE_ADMIN_EMAIL' : 'VITE_MEMBER_EMAIL';
}

// Lệnh 037: một nút ĐĂNG NHẬP. Thứ tự thử email: Thành viên trước (đa số
// người dùng là Thành viên, chỉ tốn 1 lần gọi), rồi Admin. asAdmin = true
// (bước cần đúng Admin) thì chỉ thử email Admin. Email trống bị bỏ qua,
// trùng nhau chỉ thử 1 lần. Hàm thuần để kiểm được ngoài trình duyệt.
export interface LoginAttempt {
  email: string;
  asAdmin: boolean;
}

export function loginAttemptsFor(
  asAdmin: boolean | undefined,
  emails: { admin: string; member: string } = { admin: adminEmail, member: memberEmail },
): LoginAttempt[] {
  const list: LoginAttempt[] = asAdmin
    ? [{ email: emails.admin, asAdmin: true }]
    : [
        { email: emails.member, asAdmin: false },
        { email: emails.admin, asAdmin: true },
      ];
  const seen = new Set<string>();
  return list.filter((a) => {
    const key = a.email.trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Tên biến email còn trống, để báo khi không đăng nhập được. */
export function missingLoginEmailVars(
  asAdmin: boolean | undefined,
  emails: { admin: string; member: string } = { admin: adminEmail, member: memberEmail },
): string[] {
  const out: string[] = [];
  if (!asAdmin && !emails.member.trim()) out.push('VITE_MEMBER_EMAIL');
  if (!emails.admin.trim()) out.push('VITE_ADMIN_EMAIL');
  return out;
}
