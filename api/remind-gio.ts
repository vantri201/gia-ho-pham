// Nhắc giỗ qua email (bản Nâng cấp) — Cron máy chủ gọi hằng ngày (xem cấu hình triển khai).
//
// Cách hoạt động:
// - Đọc app_settings trên Supabase: reminder_email + reminder_days_before
//   (Admin cài trong giao diện, mục Phê duyệt → Đổi mật khẩu hệ thống).
// - Tìm các ngày giỗ (ngay_gio_am, âm lịch) diễn ra đúng `reminder_days_before`
//   ngày nữa và gửi 1 email tổng hợp qua Resend.
// - Chưa cấu hình RESEND_API_KEY hoặc chưa có email nhận → trả 200 {skipped},
//   không lỗi; app vẫn nhắc giỗ trong giao diện.
//
// Biến môi trường cần trên máy chủ triển khai (Production):
//   RESEND_API_KEY        khóa Resend (bắt buộc để gửi email)
//   REMINDER_FROM_EMAIL   địa chỉ gửi đã xác thực trên Resend
//                         (mặc định onboarding@resend.dev — chỉ gửi được tới
//                         email chủ tài khoản Resend khi chưa xác thực domain)
//   SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY  biến SERVER (không tiền tố
//                         VITE_, chỉ đặt trên Vercel, không lộ ra trình duyệt;
//                         RLS chặn anon nên nhắc giỗ phải đọc bằng khóa này)
//   CRON_SECRET           (tùy chọn; máy chủ triển khai tự gửi kèm Authorization khi có)

import { upcomingAnniversaries } from './_lunar.js'; // lệnh 027: ESM trên Vercel cần đuôi .js

interface MemberRow {
  id: string;
  ho_ten: string;
  doi: number;
  ngay_gio_am: string;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

// Lệnh 027: Vercel chạy hàm theo tên phương thức (cron gọi GET); default export trả Response bị bỏ qua.
export async function GET(req: Request): Promise<Response> {
  // Cron máy chủ gửi Authorization: Bearer <CRON_SECRET> nếu đã đặt biến này.
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const auth = req.headers.get('authorization') || '';
    if (auth !== `Bearer ${cronSecret}`) {
      return json({ error: 'unauthorized' }, 401);
    }
  }

  const supabaseUrl = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const resendKey = process.env.RESEND_API_KEY || '';
  if (!supabaseUrl || !supabaseKey) {
    console.error('remind-gio: thiếu biến server SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY trên Vercel');
    return json(
      { error: 'Thiếu biến server SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY (chỉ đặt trên Vercel, không tiền tố VITE_)' },
      500,
    );
  }
  if (!resendKey) {
    return json({ skipped: 'chua-cau-hinh-resend' });
  }

  const headers = {
    apikey: supabaseKey,
    Authorization: `Bearer ${supabaseKey}`,
  };

  // Cài đặt nhắc giỗ (cột có thể chưa tồn tại nếu chưa chạy migration → bỏ qua êm).
  let reminderEmail = '';
  let daysBefore = 3;
  try {
    const res = await fetch(
      `${supabaseUrl}/rest/v1/app_settings?id=eq.default&select=reminder_email,reminder_days_before`,
      { headers },
    );
    if (!res.ok) return json({ skipped: 'chua-co-cot-nhac-gio', status: res.status });
    const rows = (await res.json()) as Array<{
      reminder_email?: string;
      reminder_days_before?: number;
    }>;
    reminderEmail = (rows[0]?.reminder_email || '').trim();
    const d = Number(rows[0]?.reminder_days_before);
    if (Number.isFinite(d)) daysBefore = Math.min(30, Math.max(0, Math.round(d)));
  } catch {
    return json({ skipped: 'khong-doc-duoc-cai-dat' });
  }
  if (!reminderEmail) {
    return json({ skipped: 'chua-co-email-nhan' });
  }

  // Danh sách người có ngày giỗ âm.
  let members: MemberRow[] = [];
  try {
    const res = await fetch(
      `${supabaseUrl}/rest/v1/members?select=id,ho_ten,doi,ngay_gio_am&ngay_gio_am=neq.&limit=5000`,
      { headers },
    );
    if (!res.ok) return json({ error: 'khong-doc-duoc-members', status: res.status }, 502);
    members = (await res.json()) as MemberRow[];
  } catch {
    return json({ error: 'khong-doc-duoc-members' }, 502);
  }

  // Hôm nay theo giờ Việt Nam (máy chủ máy chủ triển khai chạy UTC).
  const nowVn = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const todayVn = new Date(nowVn.getUTCFullYear(), nowVn.getUTCMonth(), nowVn.getUTCDate());
  const due = upcomingAnniversaries(members, daysBefore, todayVn).filter(
    (item) => item.daysLeft === daysBefore,
  );
  if (due.length === 0) {
    return json({ ok: true, sent: 0, daysBefore });
  }

  const lines = due.map((item) => {
    const solar = `${item.solarDate.getDate()}/${item.solarDate.getMonth() + 1}/${item.solarDate.getFullYear()}`;
    const when =
      item.daysLeft === 0 ? 'hôm nay' : item.daysLeft === 1 ? 'ngày mai' : `còn ${item.daysLeft} ngày`;
    return `- ${item.member.ho_ten} (Đời ${item.member.doi}): giỗ ${item.lunarText} Âm lịch, tức ${solar} Dương lịch (${when}).`;
  });
  const subject = `Nhắc giỗ dòng tộc: ${due.length} ngày giỗ sắp tới`;
  const text = [
    'Kính gửi trưởng họ,',
    '',
    'Gia phả dòng tộc xin nhắc các ngày giỗ sắp tới:',
    '',
    ...lines,
    '',
    'Xem chi tiết trên web gia phả: ',
  ].join('\n');

  const from = process.env.REMINDER_FROM_EMAIL || 'Gia phả dòng tộc <onboarding@resend.dev>';
  const sendRes = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${resendKey}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ from, to: [reminderEmail], subject, text }),
  });
  if (!sendRes.ok) {
    const detail = await sendRes.text().catch(() => '');
    return json({ error: 'gui-email-that-bai', status: sendRes.status, detail: detail.slice(0, 300) }, 502);
  }
  return json({ ok: true, sent: due.length, daysBefore, to: reminderEmail });
}
