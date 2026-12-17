// Lệnh 024: luật mật khẩu mới dùng chung cho màn Đổi mật khẩu (trình duyệt).
// Máy chủ (api/_doiMatKhau.ts) kiểm lại đúng các luật này; test
// scripts/test-doi-mat-khau-024.ts so hai bên phải trả cùng kết quả.

export type DoiMatKhauTarget = 'admin' | 'member';

/** Admin giữ quyền sửa cả họ nên dài hơn; Thành viên dùng chung nên dễ nhớ. */
export const MIN_PASSWORD_LENGTH: Record<DoiMatKhauTarget, number> = { admin: 8, member: 6 };
/** Supabase Auth (bcrypt) chỉ dùng 72 byte đầu. */
export const MAX_PASSWORD_BYTES = 72;

export function passwordByteLength(pw: string): number {
  return new TextEncoder().encode(pw).length;
}

/**
 * Trả về câu lỗi tiếng Việt, hoặc '' nếu mật khẩu mới hợp lệ.
 * currentAdminPassword dùng để chặn: mật khẩu Admin mới trùng mật khẩu cũ,
 * và mật khẩu Thành viên trùng mật khẩu Admin (lộ quyền Admin cho cả họ).
 */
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
  if (passwordByteLength(newPassword) > MAX_PASSWORD_BYTES) {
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
