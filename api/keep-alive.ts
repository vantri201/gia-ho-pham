// Giữ Supabase không bị tạm dừng (lệnh 021).
//
// Supabase gói Free tự tạm dừng project sau khoảng 7 ngày không có truy cập.
// Endpoint này được Cron máy chủ triển khai gọi mỗi ngày (xem vercel.json),
// chỉ đọc 1 dòng nhỏ trong bảng app_settings để database có hoạt động.
// Chạy độc lập với nhắc giỗ: không cần RESEND_API_KEY, không gửi email.
//
// Biến môi trường (Production):
//   SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY   nên đặt (biến server, không
//       tiền tố VITE_). Chưa đặt thì dùng VITE_SUPABASE_URL +
//       VITE_SUPABASE_ANON_KEY: RLS trả về rỗng nhưng truy vấn vẫn chạy trên
//       database, vẫn đủ để giữ project hoạt động.
//   CRON_SECRET   (tùy chọn; máy chủ triển khai tự gửi kèm Authorization khi có)

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

// Lệnh 027: Vercel chạy hàm theo tên phương thức (cron gọi GET); default export trả Response bị bỏ qua.
export async function GET(req: Request): Promise<Response> {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const auth = req.headers.get('authorization') || '';
    if (auth !== `Bearer ${cronSecret}`) {
      return json({ error: 'unauthorized' }, 401);
    }
  }

  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '')
    .trim()
    .replace(/\/$/, '');
  const supabaseKey = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();
  if (!supabaseUrl || !supabaseKey) {
    console.error('keep-alive: thiếu SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY (hoặc VITE_SUPABASE_URL/VITE_SUPABASE_ANON_KEY)');
    return json({ error: 'Thiếu biến môi trường Supabase trên máy chủ triển khai' }, 500);
  }

  const startedAt = new Date().toISOString();
  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/app_settings?select=id&limit=1`, {
      headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}` },
    });
    if (!res.ok) {
      console.error(`keep-alive: Supabase trả mã ${res.status}`);
      return json({ ok: false, status: res.status, at: startedAt }, 502);
    }
    await res.text();
    return json({ ok: true, status: res.status, at: startedAt });
  } catch (err: unknown) {
    console.error('keep-alive: không gọi được Supabase', err);
    return json({ ok: false, error: err instanceof Error ? err.message : 'lỗi không rõ', at: startedAt }, 502);
  }
}
