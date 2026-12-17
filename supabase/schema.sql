-- Gia phả dòng tộc — Supabase schema
-- Chạy 1 lần trong SQL Editor của project Supabase (Dashboard → SQL Editor → New query).
-- Các bảng mà app đọc/ghi (xem src/hooks/useGenealogyStore.ts):
--   members (23 cột CSV + version + updated_at)
--   pending_requests (đề xuất chờ duyệt)
--   app_settings (nhắc giỗ, 1 hàng id = 'default')
--   print_editions (lịch sử ấn bản in)
--   member_media / member_stories (bản Nâng cấp: ảnh, ghi âm, ký ức & lời kể)
--   member_changes (nhật ký sửa kể cả Admin, trigger ghi, app chỉ đọc)
--   exports (lịch sử xuất file, app chỉ đọc + thêm) + RPC save_members
--     (lưu members có khóa version, so sánh trước khi lưu)
--   member_confirmations (lượt xác nhận cả họ, app chỉ thêm + đọc)
--     + 3 cột xac_nhan trên members + RPC confirm_member (lệnh 016:
--     Thành viên/Admin bấm "Xác nhận" tích xanh ngay, xem cuối file)
--   + RPC set_child_mother (lệnh 021 lần 3: Thành viên gán mẹ cho con,
--     chỉ đổi id_me, ghi tên người xác nhận, xem cuối file)
--   + bucket Storage riêng tư gia-pha-media

-- 1. Bảng members
create table if not exists public.members (
  id text primary key,
  ho_ten text not null default '',
  vai_tro text not null default 'xuat_dinh',
  gioi_tinh text not null default 'Nam',
  doi integer not null default 1,
  id_bo text not null default '',
  id_chong text not null default '',
  thu_tu integer not null default 1,
  trang_thai text not null default 'con_song',
  nam_sinh text not null default '',
  ngay_mat text not null default '',
  ngay_gio_am text not null default '',
  thong_tin_chong text not null default '',
  nghe_nghiep text not null default '',
  noi_cong_tac text not null default '',
  hoc_vi text not null default '',
  hoc_ham text not null default '',
  giai_thuong text not null default '',
  so_dien_thoai text not null default '',
  dia_chi text not null default '',
  ghi_chu text not null default '',
  chua_xac_minh boolean not null default false,
  id_me text not null default '',
  -- Xác nhận cả họ (mục 4): chua/cho_duyet/da_xac_nhan/tranh_chap
  xac_nhan text not null default 'chua'
    check (xac_nhan in ('chua', 'cho_duyet', 'da_xac_nhan', 'tranh_chap')),
  xac_nhan_boi text not null default '',
  xac_nhan_luc timestamptz,
  -- Ngữ cảnh nhật ký sửa (app khai báo mỗi lần ghi, trigger chép sang member_changes)
  last_changed_by text not null default '',
  last_change_source text not null default '',
  last_change_note text not null default '',
  last_batch_id text not null default '',
  last_request_id text not null default '',
  version integer not null default 1,
  updated_at timestamptz not null default now()
);

-- Project cũ đã có members thì bổ sung cột mẹ + backfill (chạy lại vẫn an toàn,
-- không ghi đè id_me Admin đã gán): bố đúng 1 vợ -> mẹ là vợ đó; con nối theo
-- mẹ con_gai (id_bo trỏ về mẹ) -> id_me = mẹ; bố nhiều vợ để trống cho Admin chọn.
alter table public.members add column if not exists id_me text not null default '';
-- Project cũ: bổ sung 5 cột ngữ cảnh nhật ký sửa (last_change_note = người xác nhận):
alter table public.members add column if not exists last_changed_by text not null default '';
alter table public.members add column if not exists last_change_source text not null default '';
alter table public.members add column if not exists last_change_note text not null default '';
alter table public.members add column if not exists last_batch_id text not null default '';
alter table public.members add column if not exists last_request_id text not null default '';
update public.members child
set id_me = child.id_bo
from public.members parent
where child.id_me = ''
  and child.vai_tro <> 'vo_dau'
  and parent.id = child.id_bo
  and parent.vai_tro = 'con_gai';
update public.members child
set id_me = wife.id
from public.members father
join public.members wife
  on wife.vai_tro = 'vo_dau' and wife.id_chong = father.id
where child.id_me = ''
  and child.vai_tro <> 'vo_dau'
  and father.id = child.id_bo
  and father.vai_tro = 'xuat_dinh'
  and (select count(*) from public.members w
       where w.vai_tro = 'vo_dau' and w.id_chong = father.id) = 1;

-- 2. Bảng pending_requests (changes là JSON: { field: { old, new } })
create table if not exists public.pending_requests (
  req_id text primary key,
  ts bigint not null,
  target_id text not null default '',
  base_version integer not null default 1,
  type text not null default '',
  note text not null default '',
  by text not null default '',
  changes jsonb not null default '{}'::jsonb,
  status text not null default 'PENDING',
  created_at timestamptz not null default now()
);

-- 3. Bảng app_settings (chỉ nhắc giỗ; đăng nhập dùng Supabase Auth)
create table if not exists public.app_settings (
  id text primary key,
  reminder_email text not null default '',
  reminder_days_before integer not null default 3,
  updated_at timestamptz not null default now()
);
-- Project cũ đã có app_settings thì bổ sung 2 cột nhắc giỗ:
alter table public.app_settings add column if not exists reminder_email text not null default '';
alter table public.app_settings add column if not exists reminder_days_before integer not null default 3;
alter table public.app_settings add column if not exists ten_ho text not null default '';
alter table public.app_settings add column if not exists cau_doi_trai text not null default '';
alter table public.app_settings add column if not exists cau_doi_phai text not null default '';

-- 4. Bảng print_editions (nhóm B in ấn: mỗi lần tải ảnh in lưu 1 "ấn bản"
-- gồm ngày in + phạm vi + số người, để 5–10 năm sau in lại có đối chiếu)
create table if not exists public.print_editions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  scope_kind text not null default '',
  scope_label text not null default '',
  people_count integer not null default 0,
  file_name text not null default '',
  note text not null default ''
);

-- 5. Bảng member_media (bản Nâng cấp: ảnh đại diện / ảnh tư liệu / ghi âm)
create table if not exists public.member_media (
  id uuid primary key default gen_random_uuid(),
  member_id text not null,
  kind text not null default 'photo' check (kind in ('avatar', 'photo', 'audio')),
  url text not null default '',
  caption text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists member_media_member_idx on public.member_media (member_id, kind);

-- 6. Bảng member_stories (bản Nâng cấp: ký ức & lời kể kèm ghi âm)
create table if not exists public.member_stories (
  id uuid primary key default gen_random_uuid(),
  member_id text not null,
  title text not null default '',
  content text not null default '',
  audio_url text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists member_stories_member_idx on public.member_stories (member_id);

-- 6b. Nhật ký sửa member_changes + trigger (kể cả Admin sửa trực tiếp).
-- Nội dung giống hệt migration-2026-12-12-nhat-ky-sua.sql để cài mới có đủ;
-- project đang chạy chỉ cần chạy file migration đó.
-- 1. Bảng nhật ký sửa
create table if not exists public.member_changes (
  id uuid primary key default gen_random_uuid(),
  member_id text not null,
  field text not null,
  old_value text,
  new_value text,
  changed_by text not null default '',
  source text not null,
  request_id text,
  confirmed_by text not null default '',
  batch_id text,
  created_at timestamptz not null default now()
);

create index if not exists member_changes_member_created_idx
  on public.member_changes (member_id, created_at desc);
create index if not exists member_changes_created_idx
  on public.member_changes (created_at desc);

-- 2. Năm cột ngữ cảnh trên members (app khai báo mỗi lần ghi;
--    last_change_note mang "Người xác nhận / nguồn" = confirmed_by)
alter table public.members add column if not exists last_changed_by text not null default '';
alter table public.members add column if not exists last_change_source text not null default '';
alter table public.members add column if not exists last_change_note text not null default '';
alter table public.members add column if not exists last_batch_id text not null default '';
alter table public.members add column if not exists last_request_id text not null default '';

-- 3. Hàm trigger ghi nhật ký.
--    security definer: chạy bằng quyền chủ hàm (postgres) nên ghi được vào
--    member_changes dù anon/authenticated bị thu quyền ghi ở mục 4.
create or replace function public.log_member_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  ctx_changed_by text;
  ctx_source text;
  ctx_confirmed_by text;
  ctx_batch_id text;
  ctx_request_id text;
begin
  if tg_op = 'DELETE' then
    -- Xóa: ngữ cảnh lấy từ dòng cũ (app cập nhật 5 cột last_* ngay trước
    -- khi xóa để dòng cũ mang đúng ai/nguồn/xác nhận của lần xóa).
    insert into public.member_changes
      (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (
      old.id, '*', old.ho_ten, null,
      coalesce(old.last_changed_by, ''),
      coalesce(nullif(old.last_change_source, ''), 'delete'),
      nullif(old.last_request_id, ''),
      coalesce(old.last_change_note, ''),
      nullif(old.last_batch_id, '')
    );
    return old;
  end if;

  ctx_changed_by := coalesce(new.last_changed_by, '');
  ctx_confirmed_by := coalesce(new.last_change_note, '');
  ctx_batch_id := nullif(new.last_batch_id, '');
  ctx_request_id := nullif(new.last_request_id, '');

  if tg_op = 'INSERT' then
    ctx_source := coalesce(nullif(new.last_change_source, ''), 'create');
    insert into public.member_changes
      (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (
      new.id, '*', null, new.ho_ten,
      ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id
    );
    return new;
  end if;

  -- UPDATE: so từng cột trong 23 cột dữ liệu (bỏ qua version, updated_at
  -- và 5 cột ngữ cảnh last_*). Mỗi cột đổi ghi 1 dòng old/new dạng text;
  -- chua_xac_minh ghi '1' khi true, '' khi false (nhất quán với CSV).
  ctx_source := coalesce(nullif(new.last_change_source, ''), 'admin_direct');

  if old.id is distinct from new.id then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'id', old.id, new.id, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.ho_ten is distinct from new.ho_ten then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'ho_ten', old.ho_ten, new.ho_ten, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.vai_tro is distinct from new.vai_tro then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'vai_tro', old.vai_tro, new.vai_tro, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.gioi_tinh is distinct from new.gioi_tinh then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'gioi_tinh', old.gioi_tinh, new.gioi_tinh, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.doi is distinct from new.doi then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'doi', old.doi::text, new.doi::text, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.id_bo is distinct from new.id_bo then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'id_bo', old.id_bo, new.id_bo, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.id_chong is distinct from new.id_chong then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'id_chong', old.id_chong, new.id_chong, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.thu_tu is distinct from new.thu_tu then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'thu_tu', old.thu_tu::text, new.thu_tu::text, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.trang_thai is distinct from new.trang_thai then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'trang_thai', old.trang_thai, new.trang_thai, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.nam_sinh is distinct from new.nam_sinh then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'nam_sinh', old.nam_sinh, new.nam_sinh, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.ngay_mat is distinct from new.ngay_mat then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'ngay_mat', old.ngay_mat, new.ngay_mat, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.ngay_gio_am is distinct from new.ngay_gio_am then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'ngay_gio_am', old.ngay_gio_am, new.ngay_gio_am, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.thong_tin_chong is distinct from new.thong_tin_chong then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'thong_tin_chong', old.thong_tin_chong, new.thong_tin_chong, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.nghe_nghiep is distinct from new.nghe_nghiep then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'nghe_nghiep', old.nghe_nghiep, new.nghe_nghiep, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.noi_cong_tac is distinct from new.noi_cong_tac then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'noi_cong_tac', old.noi_cong_tac, new.noi_cong_tac, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.hoc_vi is distinct from new.hoc_vi then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'hoc_vi', old.hoc_vi, new.hoc_vi, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.hoc_ham is distinct from new.hoc_ham then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'hoc_ham', old.hoc_ham, new.hoc_ham, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.giai_thuong is distinct from new.giai_thuong then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'giai_thuong', old.giai_thuong, new.giai_thuong, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.so_dien_thoai is distinct from new.so_dien_thoai then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'so_dien_thoai', old.so_dien_thoai, new.so_dien_thoai, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.dia_chi is distinct from new.dia_chi then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'dia_chi', old.dia_chi, new.dia_chi, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.ghi_chu is distinct from new.ghi_chu then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'ghi_chu', old.ghi_chu, new.ghi_chu, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.chua_xac_minh is distinct from new.chua_xac_minh then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'chua_xac_minh',
      case when old.chua_xac_minh then '1' else '' end,
      case when new.chua_xac_minh then '1' else '' end,
      ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.id_me is distinct from new.id_me then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'id_me', old.id_me, new.id_me, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;

  return new;
end;
$$;

drop trigger if exists members_log_change on public.members;
create trigger members_log_change
  after insert or update or delete on public.members
  for each row execute function public.log_member_change();

-- 4. RLS member_changes: chỉ đọc. Thu quyền ghi của anon/authenticated/public
--    để không ai sửa/xóa được nhật ký qua API; trigger (security definer)
--    là đường ghi duy nhất.
alter table public.member_changes enable row level security;

revoke insert, update, delete on public.member_changes from anon, authenticated, public;
grant select on public.member_changes to authenticated;

drop policy if exists "member_changes read only" on public.member_changes;
create policy "member_changes read only" on public.member_changes
  for select to authenticated using (true);

-- 6c. So sánh trước khi lưu + khóa version + kiểm tra R1/R2/R3/R7 phía
-- máy chủ (RPC save_members, mục 2 + mục 3) và bảng
-- exports (lịch sử xuất file). Nội dung SQL giống hệt
-- migration-2026-12-12-so-sanh-khoa-version.sql để cài mới có đủ;
-- project đang chạy chỉ cần chạy file migration đó.
--   * save_members(rows): expected_version null -> INSERT người mới
--     (trùng id trả reason='exists'); có expected_version -> UPDATE chỉ
--     khi version còn khớp (lệch trả 'version_conflict' kèm
--     current_version, id không còn trả 'missing'); thành công trả
--     new_version. Trigger nhật ký ở 6b vẫn ghi như cũ.
-- Vai trò phiên đăng nhập (lệnh 004): lấy từ app_metadata.role
-- ('admin' | 'member') do người cài gán khi tạo tài khoản. Định nghĩa
-- ở đây, trước save_members, để hàm lưu kiểm tra Admin ngay trong SQL.
create or replace function public.current_role_name() returns text
language sql stable as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '')
$$;

-- RPC lưu members có khóa version.
--    security definer + search_path cố định: chạy bằng quyền chủ hàm nên
--    ghi được members bất kể policy RLS của người gọi; đầu thân hàm kiểm
--    tra current_role_name() = 'admin', không phải Admin thì báo lỗi
--    (lệnh 004). Chỉ authenticated được gọi (cấp quyền ngay dưới hàm).
create or replace function public.save_members(rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r jsonb;
  r_id text;
  r_expected_version integer;
  v_new_version integer;
  v_current_version integer;
  v_ord bigint;
  v_doi integer;
  v_vai_tro text;
  v_id_bo text;
  v_id_chong text;
  v_id_me text;
  v_note text;
  v_rule text;
  v_msg text;
  ref_vai_tro text;
  ref_doi integer;
  v_seen text[];
  v_cur text;
  v_next text;
  v_guard integer;
  results jsonb := '[]'::jsonb;
begin
  if public.current_role_name() <> 'admin' then
    raise exception 'Chi Admin duoc luu';
  end if;
  -- rows null / không phải mảng -> không có gì để lưu.
  if rows is null or jsonb_typeof(rows) <> 'array' then
    return results;
  end if;

  for r, v_ord in
    select elem.value, elem.ord
    from jsonb_array_elements(rows) with ordinality as elem(value, ord)
    order by elem.ord
  loop
    r_id := coalesce(r ->> 'id', '');
    r_expected_version := nullif(r ->> 'expected_version', '')::integer;
    v_new_version := null;
    v_current_version := null;

    -- Mục 3: kiểm tra R1/R2/R3/R7 phía máy chủ. Vi phạm -> không ghi
    -- dòng này, trả reason='data_rule' kèm rule + message. Admin bỏ qua
    -- có lý do: last_change_note chứa tiền tố "[Bỏ qua R3 <id>: ...]"
    -- (app ghi) thì cho qua đúng quy tắc đó, lý do nằm trong nhật ký.
    v_doi := coalesce(nullif(r ->> 'doi', '')::integer, 1);
    v_vai_tro := coalesce(r ->> 'vai_tro', 'xuat_dinh');
    v_id_bo := coalesce(r ->> 'id_bo', '');
    v_id_chong := coalesce(r ->> 'id_chong', '');
    v_id_me := coalesce(r ->> 'id_me', '');
    v_note := coalesce(r ->> 'last_change_note', '');
    v_rule := null;
    v_msg := null;

    -- R1: thiếu id / trùng id trong cùng đợt ghi.
    if r_id = '' then
      v_rule := 'R1'; v_msg := 'Thiếu id.';
    elsif v_id_bo = r_id and r_id <> '' then
      v_rule := 'R7'; v_msg := 'Tự làm bố/mẹ của chính mình (vòng lặp bố-con).';
    end if;

    -- R2/R3: chồng (vợ) hoặc bố (con). Tra người tham chiếu trong đợt
    -- ghi trước (nhập CSV thêm cả bố lẫn con), không có mới tra bảng.
    if v_rule is null and v_vai_tro = 'vo_dau' then
      if v_id_chong = '' then
        v_rule := 'R2'; v_msg := 'Vợ/con dâu chưa gắn id_chong.';
      else
        select e.value ->> 'vai_tro', nullif(e.value ->> 'doi', '')::integer
          into ref_vai_tro, ref_doi
          from jsonb_array_elements(rows) as e(value)
          where e.value ->> 'id' = v_id_chong limit 1;
        if not found then
          select vai_tro, doi into ref_vai_tro, ref_doi
            from public.members where id = v_id_chong;
        end if;
        if ref_vai_tro is null then
          v_rule := 'R2'; v_msg := 'id_chong "' || v_id_chong || '" không tồn tại.';
        elsif ref_vai_tro <> 'xuat_dinh' then
          v_rule := 'R2'; v_msg := 'Chồng "' || v_id_chong || '" không phải xuat_dinh.';
        elsif ref_doi <> v_doi then
          v_rule := 'R3'; v_msg := 'Đời vợ (' || v_doi || ') lệch đời chồng (' || ref_doi || ').';
        end if;
      end if;
    elsif v_rule is null and v_doi > 1 then
      if v_id_bo = '' then
        v_rule := 'R2'; v_msg := 'Đời ' || v_doi || ' chưa gắn id_bo.';
      else
        select e.value ->> 'vai_tro', nullif(e.value ->> 'doi', '')::integer
          into ref_vai_tro, ref_doi
          from jsonb_array_elements(rows) as e(value)
          where e.value ->> 'id' = v_id_bo limit 1;
        if not found then
          select vai_tro, doi into ref_vai_tro, ref_doi
            from public.members where id = v_id_bo;
        end if;
        if ref_vai_tro is null then
          v_rule := 'R2'; v_msg := 'id_bo "' || v_id_bo || '" không tồn tại.';
        elsif ref_vai_tro = 'vo_dau' then
          v_rule := 'R2'; v_msg := 'Bố "' || v_id_bo || '" là vo_dau, sai vai trò.';
        elsif ref_doi <> v_doi - 1 then
          -- bố con_gai = nối theo mẹ (HỢI-HOA): hợp lệ, vẫn kiểm đời.
          v_rule := 'R3';
          v_msg := 'Đời con (' || v_doi || ') khác đời bố/mẹ + 1 (' || (ref_doi + 1) || ').';
        end if;
      end if;
    end if;

    -- R2/R3: mẹ (id_me). Mẹ không phải vợ của bố chỉ cảnh báo phía app,
    -- máy chủ không chặn.
    if v_rule is null and v_id_me <> '' then
      if v_id_me = r_id then
        v_rule := 'R2'; v_msg := 'id_me trỏ về chính mình.';
      else
        select e.value ->> 'vai_tro', nullif(e.value ->> 'doi', '')::integer
          into ref_vai_tro, ref_doi
          from jsonb_array_elements(rows) as e(value)
          where e.value ->> 'id' = v_id_me limit 1;
        if not found then
          select vai_tro, doi into ref_vai_tro, ref_doi
            from public.members where id = v_id_me;
        end if;
        if ref_vai_tro is null then
          v_rule := 'R2'; v_msg := 'id_me "' || v_id_me || '" không tồn tại.';
        elsif ref_vai_tro = 'vo_dau' or (ref_vai_tro = 'con_gai' and v_id_bo = v_id_me) then
          if ref_doi <> v_doi - 1 then
            v_rule := 'R3';
            v_msg := 'Đời con (' || v_doi || ') khác đời mẹ + 1 (' || (ref_doi + 1) || ').';
          end if;
        else
          v_rule := 'R2';
          v_msg := 'Mẹ "' || v_id_me || '" phải là vo_dau hoặc mẹ con_gai nối theo mẹ.';
        end if;
      end if;
    end if;

    -- R7: vòng lặp bố-con (đi theo id_bo trong đợt ghi + bảng).
    if v_rule is null and v_id_bo <> '' then
      v_seen := array[r_id];
      v_cur := v_id_bo;
      v_guard := 0;
      while v_cur <> '' and v_guard < 200 loop
        v_guard := v_guard + 1;
        if v_cur = any(v_seen) then
          v_rule := 'R7';
          v_msg := 'Vòng lặp bố-con qua "' || v_cur || '".';
          exit;
        end if;
        v_seen := v_seen || v_cur;
        select coalesce(e.value ->> 'id_bo', '') into v_next
          from jsonb_array_elements(rows) as e(value)
          where e.value ->> 'id' = v_cur limit 1;
        if not found then
          select coalesce(id_bo, '') into v_next
            from public.members where id = v_cur;
        end if;
        v_cur := coalesce(v_next, '');
        v_next := null;
      end loop;
    end if;

    if v_rule is not null
       and v_note not like '%[Bỏ qua ' || v_rule || ' %' then
      results := results || jsonb_build_object(
        'id', r_id, 'ok', false, 'reason', 'data_rule',
        'rule', v_rule, 'message', v_msg);
      continue;
    end if;

    if r_expected_version is null then
      -- Người mới: trùng id thì ON CONFLICT bỏ qua, không ghi đè.
      insert into public.members (
        id, ho_ten, vai_tro, gioi_tinh, doi, id_bo, id_chong, thu_tu,
        trang_thai, nam_sinh, ngay_mat, ngay_gio_am, thong_tin_chong,
        nghe_nghiep, noi_cong_tac, hoc_vi, hoc_ham, giai_thuong,
        so_dien_thoai, dia_chi, ghi_chu, chua_xac_minh, id_me,
        last_changed_by, last_change_source, last_change_note,
        last_batch_id, last_request_id,
        version, updated_at
      ) values (
        r_id,
        coalesce(r ->> 'ho_ten', ''),
        coalesce(r ->> 'vai_tro', 'xuat_dinh'),
        coalesce(r ->> 'gioi_tinh', 'Nam'),
        coalesce(nullif(r ->> 'doi', '')::integer, 1),
        coalesce(r ->> 'id_bo', ''),
        coalesce(r ->> 'id_chong', ''),
        coalesce(nullif(r ->> 'thu_tu', '')::integer, 1),
        coalesce(r ->> 'trang_thai', 'con_song'),
        coalesce(r ->> 'nam_sinh', ''),
        coalesce(r ->> 'ngay_mat', ''),
        coalesce(r ->> 'ngay_gio_am', ''),
        coalesce(r ->> 'thong_tin_chong', ''),
        coalesce(r ->> 'nghe_nghiep', ''),
        coalesce(r ->> 'noi_cong_tac', ''),
        coalesce(r ->> 'hoc_vi', ''),
        coalesce(r ->> 'hoc_ham', ''),
        coalesce(r ->> 'giai_thuong', ''),
        coalesce(r ->> 'so_dien_thoai', ''),
        coalesce(r ->> 'dia_chi', ''),
        coalesce(r ->> 'ghi_chu', ''),
        coalesce(lower(r ->> 'chua_xac_minh') in ('true', 't', '1', 'yes'), false),
        coalesce(r ->> 'id_me', ''),
        coalesce(r ->> 'last_changed_by', ''),
        coalesce(r ->> 'last_change_source', ''),
        coalesce(r ->> 'last_change_note', ''),
        coalesce(r ->> 'last_batch_id', ''),
        coalesce(r ->> 'last_request_id', ''),
        1, now()
      )
      on conflict (id) do nothing
      returning version into v_new_version;

      if v_new_version is not null then
        results := results || jsonb_build_object(
          'id', r_id, 'ok', true, 'new_version', v_new_version);
      else
        results := results || jsonb_build_object(
          'id', r_id, 'ok', false, 'reason', 'exists');
      end if;
    else
      -- Người đã có: chỉ cập nhật khi version còn khớp bản app đã đọc.
      update public.members set
        id = r_id,
        ho_ten = coalesce(r ->> 'ho_ten', ''),
        vai_tro = coalesce(r ->> 'vai_tro', 'xuat_dinh'),
        gioi_tinh = coalesce(r ->> 'gioi_tinh', 'Nam'),
        doi = coalesce(nullif(r ->> 'doi', '')::integer, 1),
        id_bo = coalesce(r ->> 'id_bo', ''),
        id_chong = coalesce(r ->> 'id_chong', ''),
        thu_tu = coalesce(nullif(r ->> 'thu_tu', '')::integer, 1),
        trang_thai = coalesce(r ->> 'trang_thai', 'con_song'),
        nam_sinh = coalesce(r ->> 'nam_sinh', ''),
        ngay_mat = coalesce(r ->> 'ngay_mat', ''),
        ngay_gio_am = coalesce(r ->> 'ngay_gio_am', ''),
        thong_tin_chong = coalesce(r ->> 'thong_tin_chong', ''),
        nghe_nghiep = coalesce(r ->> 'nghe_nghiep', ''),
        noi_cong_tac = coalesce(r ->> 'noi_cong_tac', ''),
        hoc_vi = coalesce(r ->> 'hoc_vi', ''),
        hoc_ham = coalesce(r ->> 'hoc_ham', ''),
        giai_thuong = coalesce(r ->> 'giai_thuong', ''),
        so_dien_thoai = coalesce(r ->> 'so_dien_thoai', ''),
        dia_chi = coalesce(r ->> 'dia_chi', ''),
        ghi_chu = coalesce(r ->> 'ghi_chu', ''),
        chua_xac_minh = coalesce(lower(r ->> 'chua_xac_minh') in ('true', 't', '1', 'yes'), false),
        id_me = coalesce(r ->> 'id_me', ''),
        last_changed_by = coalesce(r ->> 'last_changed_by', ''),
        last_change_source = coalesce(r ->> 'last_change_source', ''),
        last_change_note = coalesce(r ->> 'last_change_note', ''),
        last_batch_id = coalesce(r ->> 'last_batch_id', ''),
        last_request_id = coalesce(r ->> 'last_request_id', ''),
        version = version + 1,
        updated_at = now()
      where id = r_id and version = r_expected_version
      returning version into v_new_version;

      if v_new_version is not null then
        results := results || jsonb_build_object(
          'id', r_id, 'ok', true, 'new_version', v_new_version);
      else
        select version into v_current_version
        from public.members where id = r_id;
        if v_current_version is not null then
          results := results || jsonb_build_object(
            'id', r_id, 'ok', false, 'reason', 'version_conflict',
            'current_version', v_current_version);
        else
          results := results || jsonb_build_object(
            'id', r_id, 'ok', false, 'reason', 'missing');
        end if;
      end if;
    end if;
  end loop;

  return results;
end;
$$;

-- Quyền gọi RPC: thu quyền mặc định của public, chỉ authenticated
--     được gọi (thân hàm còn kiểm tra Admin).
revoke all on function public.save_members(jsonb) from public;
grant execute on function public.save_members(jsonb) to authenticated;

-- Bảng exports: mỗi lần xuất file ghi 1 dòng để đối chiếu về sau
--    (file gì, bao nhiêu người, kèm bao nhiêu dòng nhật ký, ai xuất).
create table if not exists public.exports (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  file_name text not null default '',
  people_count integer not null default 0,
  changes_count integer not null default 0,
  exported_by text not null default ''
);

create index if not exists exports_created_idx
  on public.exports (created_at desc);

-- RLS exports: anon/authenticated chỉ SELECT + INSERT (giống
--    member_changes ở trên: thu quyền sửa/xóa để lịch sử xuất file
--    không bị sửa/xóa qua API).
alter table public.exports enable row level security;

revoke update, delete on public.exports from anon, authenticated, public;
grant select, insert on public.exports to authenticated;

drop policy if exists "exports read" on public.exports;
create policy "exports read" on public.exports
  for select to authenticated using (true);

drop policy if exists "exports insert" on public.exports;
create policy "exports insert" on public.exports
  for insert to authenticated with check (true);

-- RLS bật mọi bảng; policy phân quyền ở phần BẢO MẬT MẶC ĐỊNH cuối file.
-- JS public của web; mật khẩu app chỉ là cổng xem/sửa trên giao diện.)
alter table public.members enable row level security;
alter table public.pending_requests enable row level security;
alter table public.app_settings enable row level security;
alter table public.print_editions enable row level security;
alter table public.member_media enable row level security;
alter table public.member_stories enable row level security;

drop policy if exists "anon full access members" on public.members;
create policy "anon full access members" on public.members
  for all to authenticated using (true) with check (true);

drop policy if exists "anon full access pending_requests" on public.pending_requests;
create policy "anon full access pending_requests" on public.pending_requests
  for all to authenticated using (true) with check (true);

drop policy if exists "anon full access app_settings" on public.app_settings;
create policy "anon full access app_settings" on public.app_settings
  for all to authenticated using (true) with check (true);

drop policy if exists "anon full access print_editions" on public.print_editions;
create policy "anon full access print_editions" on public.print_editions
  for all to authenticated using (true) with check (true);

drop policy if exists "anon full access member_media" on public.member_media;
create policy "anon full access member_media" on public.member_media
  for all to authenticated using (true) with check (true);

drop policy if exists "anon full access member_stories" on public.member_stories;
create policy "anon full access member_stories" on public.member_stories
  for all to authenticated using (true) with check (true);

-- Realtime: các máy đang mở web tự cập nhật khi có người sửa/duyệt.
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'members') then
    alter publication supabase_realtime add table public.members;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'pending_requests') then
    alter publication supabase_realtime add table public.pending_requests;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'app_settings') then
    alter publication supabase_realtime add table public.app_settings;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'print_editions') then
    alter publication supabase_realtime add table public.print_editions;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'member_media') then
    alter publication supabase_realtime add table public.member_media;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'member_stories') then
    alter publication supabase_realtime add table public.member_stories;
  end if;
end $$;

-- 7. Bucket Storage công khai chứa file ảnh/ghi âm (bản Nâng cấp).
insert into storage.buckets (id, name, public)
values ('gia-pha-media', 'gia-pha-media', false)
on conflict (id) do update set public = false;

drop policy if exists "gia-pha-media public read" on storage.objects;
create policy "gia-pha-media public read" on storage.objects
  for select to public using (bucket_id = 'gia-pha-media');

drop policy if exists "gia-pha-media anon insert" on storage.objects;
create policy "gia-pha-media anon insert" on storage.objects
  for insert to authenticated with check (bucket_id = 'gia-pha-media');

drop policy if exists "gia-pha-media anon update" on storage.objects;
create policy "gia-pha-media anon update" on storage.objects
  for update to authenticated using (bucket_id = 'gia-pha-media') with check (bucket_id = 'gia-pha-media');

drop policy if exists "gia-pha-media anon delete" on storage.objects;
create policy "gia-pha-media anon delete" on storage.objects
  for delete to authenticated using (bucket_id = 'gia-pha-media');


-- 6d. Xác nhận cả họ (mục 4) + lý do xuất bản cuối. Nội dung SQL giống
-- hệt migration-2026-12-12-xac-nhan.sql để cài mới có đủ (tạo lại hàm
-- trigger nhật ký ở 6b và RPC save_members ở 6c kèm 3 cột xac_nhan);
-- project đang chạy chỉ cần chạy file migration đó sau mục 2+3.

-- 1. Ba cột xác nhận cả họ trên members.
alter table public.members add column if not exists xac_nhan text not null default 'chua'
  check (xac_nhan in ('chua', 'cho_duyet', 'da_xac_nhan', 'tranh_chap'));
alter table public.members add column if not exists xac_nhan_boi text not null default '';
alter table public.members add column if not exists xac_nhan_luc timestamptz;

-- 2. Bảng lượt xác nhận "Đúng/Sai" (tên + quan hệ tự khai).
create table if not exists public.member_confirmations (
  id uuid primary key default gen_random_uuid(),
  member_id text not null,
  by_name text not null,
  relation text not null default '',
  verdict text not null check (verdict in ('dung', 'sai')),
  note text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists member_confirmations_member_idx
  on public.member_confirmations (member_id, created_at);

-- 3. RLS member_confirmations: anon/authenticated chỉ INSERT + SELECT.
alter table public.member_confirmations enable row level security;

revoke update, delete on public.member_confirmations from anon, authenticated, public;
grant select, insert on public.member_confirmations to authenticated;

drop policy if exists "member_confirmations read" on public.member_confirmations;
create policy "member_confirmations read" on public.member_confirmations
  for select to authenticated using (true);

drop policy if exists "member_confirmations insert" on public.member_confirmations;
create policy "member_confirmations insert" on public.member_confirmations
  for insert to authenticated with check (true);

-- 4. Trigger nhật ký mục 1, tạo lại nguyên trạng + 3 cột xac_nhan +
--    dòng lý do xuất bản cuối.
create or replace function public.log_member_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  ctx_changed_by text;
  ctx_source text;
  ctx_confirmed_by text;
  ctx_batch_id text;
  ctx_request_id text;
begin
  if tg_op = 'DELETE' then
    -- Xóa: ngữ cảnh lấy từ dòng cũ (app cập nhật 5 cột last_* ngay trước
    -- khi xóa để dòng cũ mang đúng ai/nguồn/xác nhận của lần xóa).
    insert into public.member_changes
      (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (
      old.id, '*', old.ho_ten, null,
      coalesce(old.last_changed_by, ''),
      coalesce(nullif(old.last_change_source, ''), 'delete'),
      nullif(old.last_request_id, ''),
      coalesce(old.last_change_note, ''),
      nullif(old.last_batch_id, '')
    );
    return old;
  end if;

  ctx_changed_by := coalesce(new.last_changed_by, '');
  ctx_confirmed_by := coalesce(new.last_change_note, '');
  ctx_batch_id := nullif(new.last_batch_id, '');
  ctx_request_id := nullif(new.last_request_id, '');

  if tg_op = 'INSERT' then
    ctx_source := coalesce(nullif(new.last_change_source, ''), 'create');
    insert into public.member_changes
      (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (
      new.id, '*', null, new.ho_ten,
      ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id
    );
    return new;
  end if;

  -- UPDATE: so từng cột trong 23 cột dữ liệu (bỏ qua version, updated_at
  -- và 5 cột ngữ cảnh last_*). Mỗi cột đổi ghi 1 dòng old/new dạng text;
  -- chua_xac_minh ghi '1' khi true, '' khi false (nhất quán với CSV).
  ctx_source := coalesce(nullif(new.last_change_source, ''), 'admin_direct');

  if old.id is distinct from new.id then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'id', old.id, new.id, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.ho_ten is distinct from new.ho_ten then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'ho_ten', old.ho_ten, new.ho_ten, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.vai_tro is distinct from new.vai_tro then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'vai_tro', old.vai_tro, new.vai_tro, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.gioi_tinh is distinct from new.gioi_tinh then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'gioi_tinh', old.gioi_tinh, new.gioi_tinh, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.doi is distinct from new.doi then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'doi', old.doi::text, new.doi::text, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.id_bo is distinct from new.id_bo then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'id_bo', old.id_bo, new.id_bo, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.id_chong is distinct from new.id_chong then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'id_chong', old.id_chong, new.id_chong, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.thu_tu is distinct from new.thu_tu then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'thu_tu', old.thu_tu::text, new.thu_tu::text, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.trang_thai is distinct from new.trang_thai then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'trang_thai', old.trang_thai, new.trang_thai, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.nam_sinh is distinct from new.nam_sinh then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'nam_sinh', old.nam_sinh, new.nam_sinh, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.ngay_mat is distinct from new.ngay_mat then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'ngay_mat', old.ngay_mat, new.ngay_mat, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.ngay_gio_am is distinct from new.ngay_gio_am then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'ngay_gio_am', old.ngay_gio_am, new.ngay_gio_am, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.thong_tin_chong is distinct from new.thong_tin_chong then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'thong_tin_chong', old.thong_tin_chong, new.thong_tin_chong, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.nghe_nghiep is distinct from new.nghe_nghiep then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'nghe_nghiep', old.nghe_nghiep, new.nghe_nghiep, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.noi_cong_tac is distinct from new.noi_cong_tac then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'noi_cong_tac', old.noi_cong_tac, new.noi_cong_tac, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.hoc_vi is distinct from new.hoc_vi then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'hoc_vi', old.hoc_vi, new.hoc_vi, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.hoc_ham is distinct from new.hoc_ham then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'hoc_ham', old.hoc_ham, new.hoc_ham, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.giai_thuong is distinct from new.giai_thuong then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'giai_thuong', old.giai_thuong, new.giai_thuong, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.so_dien_thoai is distinct from new.so_dien_thoai then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'so_dien_thoai', old.so_dien_thoai, new.so_dien_thoai, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.dia_chi is distinct from new.dia_chi then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'dia_chi', old.dia_chi, new.dia_chi, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.ghi_chu is distinct from new.ghi_chu then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'ghi_chu', old.ghi_chu, new.ghi_chu, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.chua_xac_minh is distinct from new.chua_xac_minh then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'chua_xac_minh',
      case when old.chua_xac_minh then '1' else '' end,
      case when new.chua_xac_minh then '1' else '' end,
      ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.id_me is distinct from new.id_me then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'id_me', old.id_me, new.id_me, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;

  -- Mục 4: theo dõi thêm 3 cột xác nhận cả họ.
  if old.xac_nhan is distinct from new.xac_nhan then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'xac_nhan', old.xac_nhan, new.xac_nhan, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.xac_nhan_boi is distinct from new.xac_nhan_boi then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'xac_nhan_boi', old.xac_nhan_boi, new.xac_nhan_boi, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.xac_nhan_luc is distinct from new.xac_nhan_luc then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'xac_nhan_luc', old.xac_nhan_luc::text, new.xac_nhan_luc::text, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;

  -- Mục 4 xuất bản cuối: Admin ghi lý do cho người chưa xác nhận bằng
  -- cách cập nhật riêng 5 cột ngữ cảnh (source='xac_nhan', ghi chú bắt
  -- đầu '[Xuất bản cuối]', batch mới). Không cột dữ liệu nào đổi nên
  -- ghi 1 dòng nhật ký field='xac_nhan' (old = new = trạng thái hiện
  -- tại) để lý do nằm trong member_changes kèm người xuất/thời gian.
  if ctx_source = 'xac_nhan'
     and ctx_confirmed_by like '[Xuất bản cuối]%'
     and old.last_batch_id is distinct from new.last_batch_id then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'xac_nhan', old.xac_nhan, new.xac_nhan, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;

  return new;
end;
$$;

drop trigger if exists members_log_change on public.members;
create trigger members_log_change
  after insert or update or delete on public.members
  for each row execute function public.log_member_change();

-- 5. RPC save_members mục 2+3, tạo lại nguyên trạng + 3 cột xac_nhan.
create or replace function public.save_members(rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r jsonb;
  r_id text;
  r_expected_version integer;
  v_new_version integer;
  v_current_version integer;
  v_ord bigint;
  v_doi integer;
  v_vai_tro text;
  v_id_bo text;
  v_id_chong text;
  v_id_me text;
  v_note text;
  v_rule text;
  v_msg text;
  ref_vai_tro text;
  ref_doi integer;
  v_seen text[];
  v_cur text;
  v_next text;
  v_guard integer;
  results jsonb := '[]'::jsonb;
begin
  if public.current_role_name() <> 'admin' then
    raise exception 'Chi Admin duoc luu';
  end if;
  -- rows null / không phải mảng -> không có gì để lưu.
  if rows is null or jsonb_typeof(rows) <> 'array' then
    return results;
  end if;

  for r, v_ord in
    select elem.value, elem.ord
    from jsonb_array_elements(rows) with ordinality as elem(value, ord)
    order by elem.ord
  loop
    r_id := coalesce(r ->> 'id', '');
    r_expected_version := nullif(r ->> 'expected_version', '')::integer;
    v_new_version := null;
    v_current_version := null;

    -- Mục 3: kiểm tra R1/R2/R3/R7 phía máy chủ. Vi phạm -> không ghi
    -- dòng này, trả reason='data_rule' kèm rule + message. Admin bỏ qua
    -- có lý do: last_change_note chứa tiền tố "[Bỏ qua R3 <id>: ...]"
    -- (app ghi) thì cho qua đúng quy tắc đó, lý do nằm trong nhật ký.
    v_doi := coalesce(nullif(r ->> 'doi', '')::integer, 1);
    v_vai_tro := coalesce(r ->> 'vai_tro', 'xuat_dinh');
    v_id_bo := coalesce(r ->> 'id_bo', '');
    v_id_chong := coalesce(r ->> 'id_chong', '');
    v_id_me := coalesce(r ->> 'id_me', '');
    v_note := coalesce(r ->> 'last_change_note', '');
    v_rule := null;
    v_msg := null;

    -- R1: thiếu id / trùng id trong cùng đợt ghi.
    if r_id = '' then
      v_rule := 'R1'; v_msg := 'Thiếu id.';
    elsif v_id_bo = r_id and r_id <> '' then
      v_rule := 'R7'; v_msg := 'Tự làm bố/mẹ của chính mình (vòng lặp bố-con).';
    end if;

    -- R2/R3: chồng (vợ) hoặc bố (con). Tra người tham chiếu trong đợt
    -- ghi trước (nhập CSV thêm cả bố lẫn con), không có mới tra bảng.
    if v_rule is null and v_vai_tro = 'vo_dau' then
      if v_id_chong = '' then
        v_rule := 'R2'; v_msg := 'Vợ/con dâu chưa gắn id_chong.';
      else
        select e.value ->> 'vai_tro', nullif(e.value ->> 'doi', '')::integer
          into ref_vai_tro, ref_doi
          from jsonb_array_elements(rows) as e(value)
          where e.value ->> 'id' = v_id_chong limit 1;
        if not found then
          select vai_tro, doi into ref_vai_tro, ref_doi
            from public.members where id = v_id_chong;
        end if;
        if ref_vai_tro is null then
          v_rule := 'R2'; v_msg := 'id_chong "' || v_id_chong || '" không tồn tại.';
        elsif ref_vai_tro <> 'xuat_dinh' then
          v_rule := 'R2'; v_msg := 'Chồng "' || v_id_chong || '" không phải xuat_dinh.';
        elsif ref_doi <> v_doi then
          v_rule := 'R3'; v_msg := 'Đời vợ (' || v_doi || ') lệch đời chồng (' || ref_doi || ').';
        end if;
      end if;
    elsif v_rule is null and v_doi > 1 then
      if v_id_bo = '' then
        v_rule := 'R2'; v_msg := 'Đời ' || v_doi || ' chưa gắn id_bo.';
      else
        select e.value ->> 'vai_tro', nullif(e.value ->> 'doi', '')::integer
          into ref_vai_tro, ref_doi
          from jsonb_array_elements(rows) as e(value)
          where e.value ->> 'id' = v_id_bo limit 1;
        if not found then
          select vai_tro, doi into ref_vai_tro, ref_doi
            from public.members where id = v_id_bo;
        end if;
        if ref_vai_tro is null then
          v_rule := 'R2'; v_msg := 'id_bo "' || v_id_bo || '" không tồn tại.';
        elsif ref_vai_tro = 'vo_dau' then
          v_rule := 'R2'; v_msg := 'Bố "' || v_id_bo || '" là vo_dau, sai vai trò.';
        elsif ref_doi <> v_doi - 1 then
          -- bố con_gai = nối theo mẹ (HỢI-HOA): hợp lệ, vẫn kiểm đời.
          v_rule := 'R3';
          v_msg := 'Đời con (' || v_doi || ') khác đời bố/mẹ + 1 (' || (ref_doi + 1) || ').';
        end if;
      end if;
    end if;

    -- R2/R3: mẹ (id_me). Mẹ không phải vợ của bố chỉ cảnh báo phía app,
    -- máy chủ không chặn.
    if v_rule is null and v_id_me <> '' then
      if v_id_me = r_id then
        v_rule := 'R2'; v_msg := 'id_me trỏ về chính mình.';
      else
        select e.value ->> 'vai_tro', nullif(e.value ->> 'doi', '')::integer
          into ref_vai_tro, ref_doi
          from jsonb_array_elements(rows) as e(value)
          where e.value ->> 'id' = v_id_me limit 1;
        if not found then
          select vai_tro, doi into ref_vai_tro, ref_doi
            from public.members where id = v_id_me;
        end if;
        if ref_vai_tro is null then
          v_rule := 'R2'; v_msg := 'id_me "' || v_id_me || '" không tồn tại.';
        elsif ref_vai_tro = 'vo_dau' or (ref_vai_tro = 'con_gai' and v_id_bo = v_id_me) then
          if ref_doi <> v_doi - 1 then
            v_rule := 'R3';
            v_msg := 'Đời con (' || v_doi || ') khác đời mẹ + 1 (' || (ref_doi + 1) || ').';
          end if;
        else
          v_rule := 'R2';
          v_msg := 'Mẹ "' || v_id_me || '" phải là vo_dau hoặc mẹ con_gai nối theo mẹ.';
        end if;
      end if;
    end if;

    -- R7: vòng lặp bố-con (đi theo id_bo trong đợt ghi + bảng).
    if v_rule is null and v_id_bo <> '' then
      v_seen := array[r_id];
      v_cur := v_id_bo;
      v_guard := 0;
      while v_cur <> '' and v_guard < 200 loop
        v_guard := v_guard + 1;
        if v_cur = any(v_seen) then
          v_rule := 'R7';
          v_msg := 'Vòng lặp bố-con qua "' || v_cur || '".';
          exit;
        end if;
        v_seen := v_seen || v_cur;
        select coalesce(e.value ->> 'id_bo', '') into v_next
          from jsonb_array_elements(rows) as e(value)
          where e.value ->> 'id' = v_cur limit 1;
        if not found then
          select coalesce(id_bo, '') into v_next
            from public.members where id = v_cur;
        end if;
        v_cur := coalesce(v_next, '');
        v_next := null;
      end loop;
    end if;

    if v_rule is not null
       and v_note not like '%[Bỏ qua ' || v_rule || ' %' then
      results := results || jsonb_build_object(
        'id', r_id, 'ok', false, 'reason', 'data_rule',
        'rule', v_rule, 'message', v_msg);
      continue;
    end if;

    if r_expected_version is null then
      -- Người mới: trùng id thì ON CONFLICT bỏ qua, không ghi đè.
      insert into public.members (
        id, ho_ten, vai_tro, gioi_tinh, doi, id_bo, id_chong, thu_tu,
        trang_thai, nam_sinh, ngay_mat, ngay_gio_am, thong_tin_chong,
        nghe_nghiep, noi_cong_tac, hoc_vi, hoc_ham, giai_thuong,
        so_dien_thoai, dia_chi, ghi_chu, chua_xac_minh, id_me,
        xac_nhan, xac_nhan_boi, xac_nhan_luc,
        last_changed_by, last_change_source, last_change_note,
        last_batch_id, last_request_id,
        version, updated_at
      ) values (
        r_id,
        coalesce(r ->> 'ho_ten', ''),
        coalesce(r ->> 'vai_tro', 'xuat_dinh'),
        coalesce(r ->> 'gioi_tinh', 'Nam'),
        coalesce(nullif(r ->> 'doi', '')::integer, 1),
        coalesce(r ->> 'id_bo', ''),
        coalesce(r ->> 'id_chong', ''),
        coalesce(nullif(r ->> 'thu_tu', '')::integer, 1),
        coalesce(r ->> 'trang_thai', 'con_song'),
        coalesce(r ->> 'nam_sinh', ''),
        coalesce(r ->> 'ngay_mat', ''),
        coalesce(r ->> 'ngay_gio_am', ''),
        coalesce(r ->> 'thong_tin_chong', ''),
        coalesce(r ->> 'nghe_nghiep', ''),
        coalesce(r ->> 'noi_cong_tac', ''),
        coalesce(r ->> 'hoc_vi', ''),
        coalesce(r ->> 'hoc_ham', ''),
        coalesce(r ->> 'giai_thuong', ''),
        coalesce(r ->> 'so_dien_thoai', ''),
        coalesce(r ->> 'dia_chi', ''),
        coalesce(r ->> 'ghi_chu', ''),
        coalesce(lower(r ->> 'chua_xac_minh') in ('true', 't', '1', 'yes'), false),
        coalesce(r ->> 'id_me', ''),
        case when coalesce(r ->> 'xac_nhan', 'chua') in ('chua', 'cho_duyet', 'da_xac_nhan', 'tranh_chap')
             then r ->> 'xac_nhan' else 'chua' end,
        coalesce(r ->> 'xac_nhan_boi', ''),
        nullif(r ->> 'xac_nhan_luc', '')::timestamptz,
        coalesce(r ->> 'last_changed_by', ''),
        coalesce(r ->> 'last_change_source', ''),
        coalesce(r ->> 'last_change_note', ''),
        coalesce(r ->> 'last_batch_id', ''),
        coalesce(r ->> 'last_request_id', ''),
        1, now()
      )
      on conflict (id) do nothing
      returning version into v_new_version;

      if v_new_version is not null then
        results := results || jsonb_build_object(
          'id', r_id, 'ok', true, 'new_version', v_new_version);
      else
        results := results || jsonb_build_object(
          'id', r_id, 'ok', false, 'reason', 'exists');
      end if;
    else
      -- Người đã có: chỉ cập nhật khi version còn khớp bản app đã đọc.
      update public.members set
        id = r_id,
        ho_ten = coalesce(r ->> 'ho_ten', ''),
        vai_tro = coalesce(r ->> 'vai_tro', 'xuat_dinh'),
        gioi_tinh = coalesce(r ->> 'gioi_tinh', 'Nam'),
        doi = coalesce(nullif(r ->> 'doi', '')::integer, 1),
        id_bo = coalesce(r ->> 'id_bo', ''),
        id_chong = coalesce(r ->> 'id_chong', ''),
        thu_tu = coalesce(nullif(r ->> 'thu_tu', '')::integer, 1),
        trang_thai = coalesce(r ->> 'trang_thai', 'con_song'),
        nam_sinh = coalesce(r ->> 'nam_sinh', ''),
        ngay_mat = coalesce(r ->> 'ngay_mat', ''),
        ngay_gio_am = coalesce(r ->> 'ngay_gio_am', ''),
        thong_tin_chong = coalesce(r ->> 'thong_tin_chong', ''),
        nghe_nghiep = coalesce(r ->> 'nghe_nghiep', ''),
        noi_cong_tac = coalesce(r ->> 'noi_cong_tac', ''),
        hoc_vi = coalesce(r ->> 'hoc_vi', ''),
        hoc_ham = coalesce(r ->> 'hoc_ham', ''),
        giai_thuong = coalesce(r ->> 'giai_thuong', ''),
        so_dien_thoai = coalesce(r ->> 'so_dien_thoai', ''),
        dia_chi = coalesce(r ->> 'dia_chi', ''),
        ghi_chu = coalesce(r ->> 'ghi_chu', ''),
        chua_xac_minh = coalesce(lower(r ->> 'chua_xac_minh') in ('true', 't', '1', 'yes'), false),
        id_me = coalesce(r ->> 'id_me', ''),
        -- Mục 4: giữ trạng thái xác nhận app gửi kèm; app cũ không gửi
        -- 3 cột này thì giữ nguyên giá trị đang có (không xóa xác nhận).
        xac_nhan = case
          when r ? 'xac_nhan' and coalesce(r ->> 'xac_nhan', 'chua') in ('chua', 'cho_duyet', 'da_xac_nhan', 'tranh_chap')
            then r ->> 'xac_nhan'
          when r ? 'xac_nhan' then 'chua'
          else xac_nhan end,
        xac_nhan_boi = case when r ? 'xac_nhan_boi' then coalesce(r ->> 'xac_nhan_boi', '') else xac_nhan_boi end,
        xac_nhan_luc = case when r ? 'xac_nhan_luc' then nullif(r ->> 'xac_nhan_luc', '')::timestamptz else xac_nhan_luc end,
        last_changed_by = coalesce(r ->> 'last_changed_by', ''),
        last_change_source = coalesce(r ->> 'last_change_source', ''),
        last_change_note = coalesce(r ->> 'last_change_note', ''),
        last_batch_id = coalesce(r ->> 'last_batch_id', ''),
        last_request_id = coalesce(r ->> 'last_request_id', ''),
        version = version + 1,
        updated_at = now()
      where id = r_id and version = r_expected_version
      returning version into v_new_version;

      if v_new_version is not null then
        results := results || jsonb_build_object(
          'id', r_id, 'ok', true, 'new_version', v_new_version);
      else
        select version into v_current_version
        from public.members where id = r_id;
        if v_current_version is not null then
          results := results || jsonb_build_object(
            'id', r_id, 'ok', false, 'reason', 'version_conflict',
            'current_version', v_current_version);
        else
          results := results || jsonb_build_object(
            'id', r_id, 'ok', false, 'reason', 'missing');
        end if;
      end if;
    end if;
  end loop;

  return results;
end;
$$;

-- 1b. Quyền gọi RPC: thu quyền mặc định của public, chỉ authenticated
--     được gọi (thân hàm còn kiểm tra Admin).
revoke all on function public.save_members(jsonb) from public;
grant execute on function public.save_members(jsonb) to authenticated;

-- 6. Bảng exports (mục 2) + cột note cho lý do xuất bản cuối.
create table if not exists public.exports (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  file_name text not null default '',
  people_count integer not null default 0,
  changes_count integer not null default 0,
  exported_by text not null default ''
);
alter table public.exports add column if not exists note text not null default '';

create index if not exists exports_created_idx
  on public.exports (created_at desc);

alter table public.exports enable row level security;

revoke update, delete on public.exports from anon, authenticated, public;
grant select, insert on public.exports to authenticated;

drop policy if exists "exports read" on public.exports;
create policy "exports read" on public.exports
  for select to authenticated using (true);

drop policy if exists "exports insert" on public.exports;
create policy "exports insert" on public.exports
  for insert to authenticated with check (true);

-- 7. Realtime: lượt xác nhận mới tự hiện trên các máy đang mở trang.
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'member_confirmations') then
    alter publication supabase_realtime add table public.member_confirmations;
  end if;
end $$;

-- =====================================================================
-- BẢO MẬT MẶC ĐỊNH (lệnh 004): Auth + RLS. Phần này chạy CUỐI và ghi đè
-- mọi policy anon ở các mục trên. Chưa đăng nhập (anon): không đọc,
-- không ghi bảng nào, không gọi RPC. Vai trò lấy từ app_metadata.role
-- ('admin' | 'member') do người cài gán khi tạo tài khoản (xem README).
-- =====================================================================
create or replace function public.current_role_name() returns text
language sql stable as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '')
$$;

-- Không lưu mật khẩu dạng chữ trong app_settings nữa.
alter table public.app_settings drop column if exists member;
alter table public.app_settings drop column if exists admin;

-- Gỡ mọi policy cũ cho anon/public trên các bảng ứng dụng.
do $$
declare r record;
begin
  for r in
    select policyname, tablename from pg_policies
    where schemaname = 'public'
      and tablename in ('members','pending_requests','app_settings','print_editions',
                        'member_media','member_stories','member_changes','exports',
                        'member_confirmations')
  loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from anon, public;
grant execute on function public.current_role_name() to authenticated;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke execute on functions from anon, public;
grant select, insert, update, delete on all tables in schema public to authenticated;

alter table public.members enable row level security;
create policy members_read on public.members for select to authenticated
  using (public.current_role_name() in ('admin','member'));
create policy members_admin_write on public.members for all to authenticated
  using (public.current_role_name() = 'admin')
  with check (public.current_role_name() = 'admin');

alter table public.pending_requests enable row level security;
create policy pr_insert on public.pending_requests for insert to authenticated
  with check (public.current_role_name() in ('admin','member'));
create policy pr_admin on public.pending_requests for all to authenticated
  using (public.current_role_name() = 'admin')
  with check (public.current_role_name() = 'admin');

alter table public.member_confirmations enable row level security;
create policy mc_insert on public.member_confirmations for insert to authenticated
  with check (public.current_role_name() in ('admin','member'));
create policy mc_read on public.member_confirmations for select to authenticated
  using (public.current_role_name() in ('admin','member'));
create policy mc_admin on public.member_confirmations for all to authenticated
  using (public.current_role_name() = 'admin')
  with check (public.current_role_name() = 'admin');

alter table public.member_changes enable row level security;
create policy mch_read on public.member_changes for select to authenticated
  using (public.current_role_name() in ('admin','member'));

alter table public.member_media enable row level security;
create policy mm_read on public.member_media for select to authenticated
  using (public.current_role_name() in ('admin','member'));
create policy mm_admin on public.member_media for all to authenticated
  using (public.current_role_name() = 'admin')
  with check (public.current_role_name() = 'admin');

alter table public.member_stories enable row level security;
create policy ms_read on public.member_stories for select to authenticated
  using (public.current_role_name() in ('admin','member'));
create policy ms_admin on public.member_stories for all to authenticated
  using (public.current_role_name() = 'admin')
  with check (public.current_role_name() = 'admin');

alter table public.print_editions enable row level security;
create policy pe_read on public.print_editions for select to authenticated
  using (public.current_role_name() in ('admin','member'));
create policy pe_admin on public.print_editions for all to authenticated
  using (public.current_role_name() = 'admin')
  with check (public.current_role_name() = 'admin');

alter table public.app_settings enable row level security;
create policy settings_admin on public.app_settings for all to authenticated
  using (public.current_role_name() = 'admin')
  with check (public.current_role_name() = 'admin');

alter table public.exports enable row level security;
create policy exports_admin on public.exports for all to authenticated
  using (public.current_role_name() = 'admin')
  with check (public.current_role_name() = 'admin');

-- RPC lưu members: chỉ Admin (đã kiểm tra vai trò đầu thân hàm).
revoke execute on function public.save_members(jsonb) from anon, public;
grant execute on function public.save_members(jsonb) to authenticated;

-- Đổi ảnh đại diện: Thành viên/Admin, bắt buộc tên người tải, chỉ đổi
-- ảnh đại diện trong member_media, ghi lịch sử kèm vai trò phiên.
create or replace function public.set_member_avatar(p_member_id text, p_avatar_url text, p_ten_nguoi_tai text)
returns void language plpgsql security definer set search_path = public as $$
declare v_old text;
begin
  if public.current_role_name() not in ('admin','member') then
    raise exception 'Chua dang nhap';
  end if;
  if coalesce(trim(p_ten_nguoi_tai),'') = '' then
    raise exception 'Phai dien ten nguoi tai anh';
  end if;
  if coalesce(trim(p_avatar_url),'') = '' then
    raise exception 'Anh dai dien khong duoc de trong';
  end if;
  if not exists (select 1 from public.members where id = p_member_id) then
    raise exception 'Khong co nguoi nay';
  end if;
  select url into v_old from public.member_media
   where member_media.member_id = p_member_id and kind = 'avatar'
   order by created_at desc limit 1;
  delete from public.member_media
   where member_media.member_id = p_member_id and kind = 'avatar';
  insert into public.member_media(member_id, kind, url, caption)
  values (p_member_id, 'avatar', p_avatar_url, '');
  insert into public.member_changes(member_id, field, old_value, new_value, changed_by, source)
  values (p_member_id, 'avatar_url', v_old, p_avatar_url,
          p_ten_nguoi_tai, 'avatar-' || public.current_role_name());
end $$;
revoke execute on function public.set_member_avatar(text,text,text) from anon, public;
grant execute on function public.set_member_avatar(text,text,text) to authenticated;

-- Storage: bucket riêng tư; anon không có quyền. Thành viên đọc và chỉ
-- tải file mới vào avatars/; Admin toàn quyền.
update storage.buckets set public = false where id = 'gia-pha-media';
do $$
declare r record;
begin
  for r in select policyname from pg_policies
           where schemaname = 'storage' and tablename = 'objects'
             and policyname like 'gia-pha-media%'
  loop
    execute format('drop policy if exists %I on storage.objects', r.policyname);
  end loop;
end $$;
create policy "gia-pha-media read" on storage.objects
  for select to authenticated
  using (bucket_id = 'gia-pha-media'
         and public.current_role_name() in ('admin','member'));
create policy "gia-pha-media member avatar insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'gia-pha-media'
              and public.current_role_name() in ('admin','member')
              and (storage.foldername(name))[1] = 'avatars');
create policy "gia-pha-media admin write" on storage.objects
  for all to authenticated
  using (bucket_id = 'gia-pha-media' and public.current_role_name() = 'admin')
  with check (bucket_id = 'gia-pha-media' and public.current_role_name() = 'admin');

-- =====================================================================
-- Lệnh 016 (14/12/2026): nút "Xác nhận" cho Thành viên.
-- Không cần cột/bảng mới: dùng 3 cột xac_nhan/xac_nhan_boi/xac_nhan_luc
-- trên members + bảng member_confirmations + trigger log_member_change
-- đã có ở trên. Thành viên gõ tên, bấm "Xác nhận" ở cuối hồ sơ (hoặc
-- trang /xac-nhan/<chi>) là tích xanh ngay, không qua luồng cũ 2 người
-- "Đúng" / Admin duyệt (đã bỏ khỏi giao diện; trạng thái cũ
-- cho_duyet/tranh_chap chỉ còn đọc, xếp vào "Chưa xác nhận").
-- Admin gỡ xác nhận được; sửa thông tin người đã xác nhận thì app tự bỏ
-- tích ("Bỏ tích xanh – đã sửa sau xác nhận").
--
-- Vì RLS 004 chỉ cho Admin ghi trực tiếp bảng members, Thành viên xác
-- nhận qua RPC confirm_member dưới đây (security definer): chỉ vai trò
-- member/admin (app_metadata.role), chỉ đổi 3 cột xac_nhan (+ version,
-- updated_at và 5 cột ngữ cảnh nhật ký last_*), khóa theo version,
-- gỡ về 'chua' chỉ Admin, chuỗi xac_nhan_boi phải đúng tiền tố theo
-- vai trò để không giả danh Admin. App gọi RPC trước, chưa có RPC
-- (schema cũ) thì fallback UPDATE trực tiếp (Admin vẫn ghi được).
-- =====================================================================
create or replace function public.confirm_member(
  p_id text,
  p_xac_nhan text,
  p_boi text,
  p_version integer,
  p_changed_by text,
  p_confirmed_by text
)
returns table (version integer, xac_nhan_luc timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := public.current_role_name();
  v_version integer;
  v_luc timestamptz;
begin
  if v_role not in ('admin', 'member') then
    raise exception 'Chua dang nhap';
  end if;
  if p_xac_nhan not in ('da_xac_nhan', 'chua') then
    raise exception 'Trang thai xac nhan khong hop le';
  end if;
  if p_xac_nhan = 'chua' and v_role <> 'admin' then
    raise exception 'Chi Admin duoc go xac nhan';
  end if;
  if coalesce(trim(p_boi), '') = '' then
    raise exception 'Thieu ten nguoi xac nhan';
  end if;
  if p_xac_nhan = 'da_xac_nhan' and v_role = 'member'
     and trim(p_boi) not like 'Thành viên xác nhận – %' then
    raise exception 'Chuoi nguoi xac nhan khong dung vai tro Thanh vien';
  end if;
  if p_xac_nhan = 'da_xac_nhan' and v_role = 'admin'
     and trim(p_boi) not like 'Admin xác nhận – %' then
    raise exception 'Chuoi nguoi xac nhan khong dung vai tro Admin';
  end if;
  if p_xac_nhan = 'chua'
     and trim(p_boi) not like 'Admin gỡ xác nhận – %' then
    raise exception 'Chuoi nguoi go xac nhan khong hop le';
  end if;

  update public.members
     set xac_nhan = p_xac_nhan,
         xac_nhan_boi = trim(p_boi),
         xac_nhan_luc = now(),
         version = coalesce(members.version, 1) + 1,
         updated_at = now(),
         last_changed_by = coalesce(p_changed_by, ''),
         last_change_source = 'xac_nhan',
         last_change_note = coalesce(nullif(p_confirmed_by, ''), trim(p_boi)),
         last_batch_id = '',
         last_request_id = ''
   where members.id = p_id
     and coalesce(members.version, 1) = coalesce(p_version, 1)
  returning members.version, members.xac_nhan_luc into v_version, v_luc;

  -- Không trả hàng: lệch version (dữ liệu vừa đổi) hoặc không có người
  -- này — app đọc lại bản mới rồi thử lại một lần.
  if v_version is null then
    return;
  end if;
  version := v_version;
  xac_nhan_luc := v_luc;
  return next;
end;
$$;
revoke execute on function public.confirm_member(text, text, text, integer, text, text) from anon, public;
grant execute on function public.confirm_member(text, text, text, integer, text, text) to authenticated;

-- =====================================================================
-- Lệnh 021 lần 3 (15/12/2026): Thành viên gán mẹ cho con.
-- Hồ sơ một người vợ có danh sách con của chồng; Thành viên tích chọn con
-- của mẹ này, gõ họ tên rồi bấm "Xác nhận thông tin gán con — áp dụng
-- ngay". RLS chỉ cho Admin ghi bảng members và save_members chỉ nhận
-- Admin, nên Thành viên ghi qua RPC set_child_mother dưới đây (security
-- definer). Hàm chỉ đổi cột id_me (+ version, updated_at, 5 cột ngữ cảnh
-- nhật ký last_*, và bỏ tích xanh nếu người con đang "đã xác nhận", giống
-- luật "sửa sau xác nhận" của app), và chỉ khi:
--   * người gọi là member/admin (app_metadata.role), có gõ họ tên;
--   * p_mother_id là vợ (vai_tro 'vo_dau') có chồng;
--   * mỗi người con có id_bo đúng là chồng của mẹ này;
--   * gỡ mẹ chỉ khi người con đang được gán đúng mẹ này;
--   * version từng người khớp bản app đã đọc (lệch thì không ghi gì).
-- Tất cả trong một giao dịch: một dòng sai thì không dòng nào được ghi.
-- Trigger log_member_change ghi nhật ký id_me kèm tên người xác nhận.
-- =====================================================================
create or replace function public.set_child_mother(
  p_mother_id text,
  p_changes jsonb,
  p_ten text,
  p_note text,
  p_batch_id text
)
returns table (id text, version integer, id_me text, xac_nhan text,
               xac_nhan_boi text, xac_nhan_luc timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text := public.current_role_name();
  v_ten text := regexp_replace(trim(coalesce(p_ten, '')), '\s+', ' ', 'g');
  v_note text := left(trim(coalesce(p_note, '')), 1000);
  v_source text;
  v_mother public.members%rowtype;
  v_child public.members%rowtype;
  v_item jsonb;
  v_child_id text;
  v_assign boolean;
  v_version integer;
  v_new_me text;
  v_untick boolean;
  v_now timestamptz := now();
begin
  if v_role not in ('admin', 'member') then
    raise exception 'Chua dang nhap';
  end if;
  if v_ten = '' then
    raise exception 'Thieu ten nguoi xac nhan';
  end if;
  if length(v_ten) > 120 then
    raise exception 'Ten nguoi xac nhan qua dai';
  end if;
  if jsonb_typeof(p_changes) <> 'array' or jsonb_array_length(p_changes) = 0 then
    raise exception 'Khong co thay doi gan con';
  end if;
  if jsonb_array_length(p_changes) > 60 then
    raise exception 'Qua nhieu thay doi trong mot lan';
  end if;
  if (select count(distinct e ->> 'id') from jsonb_array_elements(p_changes) e)
     <> jsonb_array_length(p_changes) then
    raise exception 'Mot nguoi con bi lap lai';
  end if;

  select * into v_mother from public.members m where m.id = p_mother_id;
  if not found then
    raise exception 'Khong co nguoi me nay';
  end if;
  if v_mother.vai_tro <> 'vo_dau' or coalesce(v_mother.id_chong, '') = '' then
    raise exception 'Nguoi nay khong phai vo co chong trong gia pha';
  end if;

  v_source := case when v_role = 'admin' then 'admin_direct' else 'member_confirm' end;
  if v_note = '' then
    v_note := 'Gán mẹ ' || v_mother.ho_ten || ' — người xác nhận: ' || v_ten;
  end if;

  for v_item in select value from jsonb_array_elements(p_changes) loop
    v_child_id := v_item ->> 'id';
    if jsonb_typeof(v_item -> 'assign') <> 'boolean' then
      raise exception 'Thieu lua chon gan/go cho %', coalesce(v_child_id, '?');
    end if;
    v_assign := (v_item ->> 'assign')::boolean;
    v_version := coalesce((v_item ->> 'version')::integer, 1);

    select * into v_child from public.members m where m.id = v_child_id for update;
    if not found then
      raise exception 'Khong co nguoi con %', coalesce(v_child_id, '?');
    end if;
    if coalesce(v_child.id_bo, '') <> v_mother.id_chong then
      raise exception '% khong phai con cua chong nguoi me nay', v_child.ho_ten;
    end if;
    if coalesce(v_child.version, 1) <> v_version then
      raise exception 'Du lieu vua doi tren may khac (%)', v_child.ho_ten;
    end if;
    if v_assign then
      v_new_me := v_mother.id;
    else
      if v_child.id_me <> v_mother.id then
        raise exception '% khong dang gan me nay nen khong go duoc', v_child.ho_ten;
      end if;
      v_new_me := '';
    end if;
    if v_child.id_me = v_new_me then
      continue;
    end if;
    v_untick := v_child.xac_nhan = 'da_xac_nhan';

    update public.members c
       set id_me = v_new_me,
           xac_nhan = case when v_untick then 'chua' else c.xac_nhan end,
           xac_nhan_boi = case when v_untick
                               then 'Bỏ tích xanh – đã sửa sau xác nhận'
                               else c.xac_nhan_boi end,
           xac_nhan_luc = case when v_untick then v_now else c.xac_nhan_luc end,
           version = coalesce(c.version, 1) + 1,
           updated_at = v_now,
           last_changed_by = v_ten,
           last_change_source = v_source,
           last_change_note = case when v_untick
                                   then v_note || ' — Bỏ tích xanh: đã sửa sau xác nhận'
                                   else v_note end,
           last_batch_id = left(coalesce(p_batch_id, ''), 80),
           last_request_id = ''
     where c.id = v_child.id;

    id := v_child.id;
    select c.version, c.id_me, c.xac_nhan, c.xac_nhan_boi, c.xac_nhan_luc
      into version, id_me, xac_nhan, xac_nhan_boi, xac_nhan_luc
      from public.members c where c.id = v_child.id;
    return next;
  end loop;
end;
$$;
revoke execute on function public.set_child_mother(text, jsonb, text, text, text) from anon, public;
grant execute on function public.set_child_mother(text, jsonb, text, text, text) to authenticated;

-- =====================================================================
-- Lệnh 013 bản 2 (15/12/2026): cải tiến nhập liệu + mộ phần.
-- Chạy được nhiều lần. Chạy TRƯỚC khi deploy app 013.
-- 1. members: thêm biet_danh, noi_an_tang, link_ban_do.
-- 2. member_media: thêm loại 'mo' (ảnh vị trí mộ, tối đa 3 ảnh/người).
-- 3. Trigger nhật ký: ghi thêm 3 cột mới.
-- 4. save_members: ghi 3 cột mới; app cũ không gửi thì giữ nguyên.
-- 5. RPC add_grave_photo: Thành viên/Admin thêm ảnh mộ, bắt buộc tên
--    người tải, tối đa 3 ảnh, ghi lịch sử. Gỡ ảnh: chỉ Admin.
-- 6. Storage: Thành viên được tải file mới vào thư mục mo/.
-- Không đổi/xóa dữ liệu cũ. Không đụng bảng pending_requests.
-- =====================================================================

-- 1. Cột mới
alter table public.members add column if not exists biet_danh text not null default '';
alter table public.members add column if not exists noi_an_tang text not null default '';
alter table public.members add column if not exists link_ban_do text not null default '';

-- 2. Loại media 'mo'
do $$
declare r record;
begin
  for r in select conname from pg_constraint
           where conrelid = 'public.member_media'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) ilike '%kind%'
  loop
    execute format('alter table public.member_media drop constraint %I', r.conname);
  end loop;
end $$;
alter table public.member_media
  add constraint member_media_kind_check check (kind in ('avatar', 'photo', 'audio', 'mo'));

-- 3. Trigger nhật ký (tạo lại nguyên trạng + 3 cột mới)
create or replace function public.log_member_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  ctx_changed_by text;
  ctx_source text;
  ctx_confirmed_by text;
  ctx_batch_id text;
  ctx_request_id text;
begin
  if tg_op = 'DELETE' then
    -- Xóa: ngữ cảnh lấy từ dòng cũ (app cập nhật 5 cột last_* ngay trước
    -- khi xóa để dòng cũ mang đúng ai/nguồn/xác nhận của lần xóa).
    insert into public.member_changes
      (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (
      old.id, '*', old.ho_ten, null,
      coalesce(old.last_changed_by, ''),
      coalesce(nullif(old.last_change_source, ''), 'delete'),
      nullif(old.last_request_id, ''),
      coalesce(old.last_change_note, ''),
      nullif(old.last_batch_id, '')
    );
    return old;
  end if;

  ctx_changed_by := coalesce(new.last_changed_by, '');
  ctx_confirmed_by := coalesce(new.last_change_note, '');
  ctx_batch_id := nullif(new.last_batch_id, '');
  ctx_request_id := nullif(new.last_request_id, '');

  if tg_op = 'INSERT' then
    ctx_source := coalesce(nullif(new.last_change_source, ''), 'create');
    insert into public.member_changes
      (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (
      new.id, '*', null, new.ho_ten,
      ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id
    );
    return new;
  end if;

  -- UPDATE: so từng cột trong 23 cột dữ liệu (bỏ qua version, updated_at
  -- và 5 cột ngữ cảnh last_*). Mỗi cột đổi ghi 1 dòng old/new dạng text;
  -- chua_xac_minh ghi '1' khi true, '' khi false (nhất quán với CSV).
  ctx_source := coalesce(nullif(new.last_change_source, ''), 'admin_direct');

  if old.id is distinct from new.id then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'id', old.id, new.id, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.ho_ten is distinct from new.ho_ten then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'ho_ten', old.ho_ten, new.ho_ten, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.vai_tro is distinct from new.vai_tro then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'vai_tro', old.vai_tro, new.vai_tro, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.gioi_tinh is distinct from new.gioi_tinh then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'gioi_tinh', old.gioi_tinh, new.gioi_tinh, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.doi is distinct from new.doi then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'doi', old.doi::text, new.doi::text, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.id_bo is distinct from new.id_bo then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'id_bo', old.id_bo, new.id_bo, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.id_chong is distinct from new.id_chong then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'id_chong', old.id_chong, new.id_chong, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.thu_tu is distinct from new.thu_tu then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'thu_tu', old.thu_tu::text, new.thu_tu::text, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.trang_thai is distinct from new.trang_thai then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'trang_thai', old.trang_thai, new.trang_thai, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.nam_sinh is distinct from new.nam_sinh then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'nam_sinh', old.nam_sinh, new.nam_sinh, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.ngay_mat is distinct from new.ngay_mat then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'ngay_mat', old.ngay_mat, new.ngay_mat, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.ngay_gio_am is distinct from new.ngay_gio_am then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'ngay_gio_am', old.ngay_gio_am, new.ngay_gio_am, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.thong_tin_chong is distinct from new.thong_tin_chong then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'thong_tin_chong', old.thong_tin_chong, new.thong_tin_chong, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.nghe_nghiep is distinct from new.nghe_nghiep then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'nghe_nghiep', old.nghe_nghiep, new.nghe_nghiep, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.noi_cong_tac is distinct from new.noi_cong_tac then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'noi_cong_tac', old.noi_cong_tac, new.noi_cong_tac, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.hoc_vi is distinct from new.hoc_vi then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'hoc_vi', old.hoc_vi, new.hoc_vi, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.hoc_ham is distinct from new.hoc_ham then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'hoc_ham', old.hoc_ham, new.hoc_ham, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.giai_thuong is distinct from new.giai_thuong then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'giai_thuong', old.giai_thuong, new.giai_thuong, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.so_dien_thoai is distinct from new.so_dien_thoai then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'so_dien_thoai', old.so_dien_thoai, new.so_dien_thoai, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.dia_chi is distinct from new.dia_chi then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'dia_chi', old.dia_chi, new.dia_chi, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.ghi_chu is distinct from new.ghi_chu then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'ghi_chu', old.ghi_chu, new.ghi_chu, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.chua_xac_minh is distinct from new.chua_xac_minh then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'chua_xac_minh',
      case when old.chua_xac_minh then '1' else '' end,
      case when new.chua_xac_minh then '1' else '' end,
      ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.id_me is distinct from new.id_me then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'id_me', old.id_me, new.id_me, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;

  -- Lệnh 013: biệt danh, nơi an táng, link bản đồ mộ.
  if old.biet_danh is distinct from new.biet_danh then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'biet_danh', old.biet_danh, new.biet_danh, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.noi_an_tang is distinct from new.noi_an_tang then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'noi_an_tang', old.noi_an_tang, new.noi_an_tang, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.link_ban_do is distinct from new.link_ban_do then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'link_ban_do', old.link_ban_do, new.link_ban_do, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;

  -- Mục 4: theo dõi thêm 3 cột xác nhận cả họ.
  if old.xac_nhan is distinct from new.xac_nhan then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'xac_nhan', old.xac_nhan, new.xac_nhan, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.xac_nhan_boi is distinct from new.xac_nhan_boi then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'xac_nhan_boi', old.xac_nhan_boi, new.xac_nhan_boi, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;
  if old.xac_nhan_luc is distinct from new.xac_nhan_luc then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'xac_nhan_luc', old.xac_nhan_luc::text, new.xac_nhan_luc::text, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;

  -- Mục 4 xuất bản cuối: Admin ghi lý do cho người chưa xác nhận bằng
  -- cách cập nhật riêng 5 cột ngữ cảnh (source='xac_nhan', ghi chú bắt
  -- đầu '[Xuất bản cuối]', batch mới). Không cột dữ liệu nào đổi nên
  -- ghi 1 dòng nhật ký field='xac_nhan' (old = new = trạng thái hiện
  -- tại) để lý do nằm trong member_changes kèm người xuất/thời gian.
  if ctx_source = 'xac_nhan'
     and ctx_confirmed_by like '[Xuất bản cuối]%'
     and old.last_batch_id is distinct from new.last_batch_id then
    insert into public.member_changes (member_id, field, old_value, new_value, changed_by, source, request_id, confirmed_by, batch_id)
    values (new.id, 'xac_nhan', old.xac_nhan, new.xac_nhan, ctx_changed_by, ctx_source, ctx_request_id, ctx_confirmed_by, ctx_batch_id);
  end if;

  return new;
end;
$$;

drop trigger if exists members_log_change on public.members;
create trigger members_log_change
  after insert or update or delete on public.members
  for each row execute function public.log_member_change();

-- 4. RPC save_members (tạo lại nguyên trạng + 3 cột mới)
create or replace function public.save_members(rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r jsonb;
  r_id text;
  r_expected_version integer;
  v_new_version integer;
  v_current_version integer;
  v_ord bigint;
  v_doi integer;
  v_vai_tro text;
  v_id_bo text;
  v_id_chong text;
  v_id_me text;
  v_note text;
  v_rule text;
  v_msg text;
  ref_vai_tro text;
  ref_doi integer;
  v_seen text[];
  v_cur text;
  v_next text;
  v_guard integer;
  results jsonb := '[]'::jsonb;
begin
  if public.current_role_name() <> 'admin' then
    raise exception 'Chi Admin duoc luu';
  end if;
  -- rows null / không phải mảng -> không có gì để lưu.
  if rows is null or jsonb_typeof(rows) <> 'array' then
    return results;
  end if;

  for r, v_ord in
    select elem.value, elem.ord
    from jsonb_array_elements(rows) with ordinality as elem(value, ord)
    order by elem.ord
  loop
    r_id := coalesce(r ->> 'id', '');
    r_expected_version := nullif(r ->> 'expected_version', '')::integer;
    v_new_version := null;
    v_current_version := null;

    -- Mục 3: kiểm tra R1/R2/R3/R7 phía máy chủ. Vi phạm -> không ghi
    -- dòng này, trả reason='data_rule' kèm rule + message. Admin bỏ qua
    -- có lý do: last_change_note chứa tiền tố "[Bỏ qua R3 <id>: ...]"
    -- (app ghi) thì cho qua đúng quy tắc đó, lý do nằm trong nhật ký.
    v_doi := coalesce(nullif(r ->> 'doi', '')::integer, 1);
    v_vai_tro := coalesce(r ->> 'vai_tro', 'xuat_dinh');
    v_id_bo := coalesce(r ->> 'id_bo', '');
    v_id_chong := coalesce(r ->> 'id_chong', '');
    v_id_me := coalesce(r ->> 'id_me', '');
    v_note := coalesce(r ->> 'last_change_note', '');
    v_rule := null;
    v_msg := null;

    -- R1: thiếu id / trùng id trong cùng đợt ghi.
    if r_id = '' then
      v_rule := 'R1'; v_msg := 'Thiếu id.';
    elsif v_id_bo = r_id and r_id <> '' then
      v_rule := 'R7'; v_msg := 'Tự làm bố/mẹ của chính mình (vòng lặp bố-con).';
    end if;

    -- R2/R3: chồng (vợ) hoặc bố (con). Tra người tham chiếu trong đợt
    -- ghi trước (nhập CSV thêm cả bố lẫn con), không có mới tra bảng.
    if v_rule is null and v_vai_tro = 'vo_dau' then
      if v_id_chong = '' then
        v_rule := 'R2'; v_msg := 'Vợ/con dâu chưa gắn id_chong.';
      else
        select e.value ->> 'vai_tro', nullif(e.value ->> 'doi', '')::integer
          into ref_vai_tro, ref_doi
          from jsonb_array_elements(rows) as e(value)
          where e.value ->> 'id' = v_id_chong limit 1;
        if not found then
          select vai_tro, doi into ref_vai_tro, ref_doi
            from public.members where id = v_id_chong;
        end if;
        if ref_vai_tro is null then
          v_rule := 'R2'; v_msg := 'id_chong "' || v_id_chong || '" không tồn tại.';
        elsif ref_vai_tro <> 'xuat_dinh' then
          v_rule := 'R2'; v_msg := 'Chồng "' || v_id_chong || '" không phải xuat_dinh.';
        elsif ref_doi <> v_doi then
          v_rule := 'R3'; v_msg := 'Đời vợ (' || v_doi || ') lệch đời chồng (' || ref_doi || ').';
        end if;
      end if;
    elsif v_rule is null and v_doi > 1 then
      if v_id_bo = '' then
        v_rule := 'R2'; v_msg := 'Đời ' || v_doi || ' chưa gắn id_bo.';
      else
        select e.value ->> 'vai_tro', nullif(e.value ->> 'doi', '')::integer
          into ref_vai_tro, ref_doi
          from jsonb_array_elements(rows) as e(value)
          where e.value ->> 'id' = v_id_bo limit 1;
        if not found then
          select vai_tro, doi into ref_vai_tro, ref_doi
            from public.members where id = v_id_bo;
        end if;
        if ref_vai_tro is null then
          v_rule := 'R2'; v_msg := 'id_bo "' || v_id_bo || '" không tồn tại.';
        elsif ref_vai_tro = 'vo_dau' then
          v_rule := 'R2'; v_msg := 'Bố "' || v_id_bo || '" là vo_dau, sai vai trò.';
        elsif ref_doi <> v_doi - 1 then
          -- bố con_gai = nối theo mẹ (HỢI-HOA): hợp lệ, vẫn kiểm đời.
          v_rule := 'R3';
          v_msg := 'Đời con (' || v_doi || ') khác đời bố/mẹ + 1 (' || (ref_doi + 1) || ').';
        end if;
      end if;
    end if;

    -- R2/R3: mẹ (id_me). Mẹ không phải vợ của bố chỉ cảnh báo phía app,
    -- máy chủ không chặn.
    if v_rule is null and v_id_me <> '' then
      if v_id_me = r_id then
        v_rule := 'R2'; v_msg := 'id_me trỏ về chính mình.';
      else
        select e.value ->> 'vai_tro', nullif(e.value ->> 'doi', '')::integer
          into ref_vai_tro, ref_doi
          from jsonb_array_elements(rows) as e(value)
          where e.value ->> 'id' = v_id_me limit 1;
        if not found then
          select vai_tro, doi into ref_vai_tro, ref_doi
            from public.members where id = v_id_me;
        end if;
        if ref_vai_tro is null then
          v_rule := 'R2'; v_msg := 'id_me "' || v_id_me || '" không tồn tại.';
        elsif ref_vai_tro = 'vo_dau' or (ref_vai_tro = 'con_gai' and v_id_bo = v_id_me) then
          if ref_doi <> v_doi - 1 then
            v_rule := 'R3';
            v_msg := 'Đời con (' || v_doi || ') khác đời mẹ + 1 (' || (ref_doi + 1) || ').';
          end if;
        else
          v_rule := 'R2';
          v_msg := 'Mẹ "' || v_id_me || '" phải là vo_dau hoặc mẹ con_gai nối theo mẹ.';
        end if;
      end if;
    end if;

    -- R7: vòng lặp bố-con (đi theo id_bo trong đợt ghi + bảng).
    if v_rule is null and v_id_bo <> '' then
      v_seen := array[r_id];
      v_cur := v_id_bo;
      v_guard := 0;
      while v_cur <> '' and v_guard < 200 loop
        v_guard := v_guard + 1;
        if v_cur = any(v_seen) then
          v_rule := 'R7';
          v_msg := 'Vòng lặp bố-con qua "' || v_cur || '".';
          exit;
        end if;
        v_seen := v_seen || v_cur;
        select coalesce(e.value ->> 'id_bo', '') into v_next
          from jsonb_array_elements(rows) as e(value)
          where e.value ->> 'id' = v_cur limit 1;
        if not found then
          select coalesce(id_bo, '') into v_next
            from public.members where id = v_cur;
        end if;
        v_cur := coalesce(v_next, '');
        v_next := null;
      end loop;
    end if;

    if v_rule is not null
       and v_note not like '%[Bỏ qua ' || v_rule || ' %' then
      results := results || jsonb_build_object(
        'id', r_id, 'ok', false, 'reason', 'data_rule',
        'rule', v_rule, 'message', v_msg);
      continue;
    end if;

    if r_expected_version is null then
      -- Người mới: trùng id thì ON CONFLICT bỏ qua, không ghi đè.
      insert into public.members (
        id, ho_ten, vai_tro, gioi_tinh, doi, id_bo, id_chong, thu_tu,
        trang_thai, nam_sinh, ngay_mat, ngay_gio_am, thong_tin_chong,
        nghe_nghiep, noi_cong_tac, hoc_vi, hoc_ham, giai_thuong,
        so_dien_thoai, dia_chi, ghi_chu, chua_xac_minh, id_me,
        biet_danh, noi_an_tang, link_ban_do,
        xac_nhan, xac_nhan_boi, xac_nhan_luc,
        last_changed_by, last_change_source, last_change_note,
        last_batch_id, last_request_id,
        version, updated_at
      ) values (
        r_id,
        coalesce(r ->> 'ho_ten', ''),
        coalesce(r ->> 'vai_tro', 'xuat_dinh'),
        coalesce(r ->> 'gioi_tinh', 'Nam'),
        coalesce(nullif(r ->> 'doi', '')::integer, 1),
        coalesce(r ->> 'id_bo', ''),
        coalesce(r ->> 'id_chong', ''),
        coalesce(nullif(r ->> 'thu_tu', '')::integer, 1),
        coalesce(r ->> 'trang_thai', 'con_song'),
        coalesce(r ->> 'nam_sinh', ''),
        coalesce(r ->> 'ngay_mat', ''),
        coalesce(r ->> 'ngay_gio_am', ''),
        coalesce(r ->> 'thong_tin_chong', ''),
        coalesce(r ->> 'nghe_nghiep', ''),
        coalesce(r ->> 'noi_cong_tac', ''),
        coalesce(r ->> 'hoc_vi', ''),
        coalesce(r ->> 'hoc_ham', ''),
        coalesce(r ->> 'giai_thuong', ''),
        coalesce(r ->> 'so_dien_thoai', ''),
        coalesce(r ->> 'dia_chi', ''),
        coalesce(r ->> 'ghi_chu', ''),
        coalesce(lower(r ->> 'chua_xac_minh') in ('true', 't', '1', 'yes'), false),
        coalesce(r ->> 'id_me', ''),
        left(coalesce(r ->> 'biet_danh', ''), 200),
        left(coalesce(r ->> 'noi_an_tang', ''), 500),
        case when coalesce(r ->> 'link_ban_do', '') ~* '^https://[^[:space:]]+$'
             then left(r ->> 'link_ban_do', 1000) else '' end,
        case when coalesce(r ->> 'xac_nhan', 'chua') in ('chua', 'cho_duyet', 'da_xac_nhan', 'tranh_chap')
             then r ->> 'xac_nhan' else 'chua' end,
        coalesce(r ->> 'xac_nhan_boi', ''),
        nullif(r ->> 'xac_nhan_luc', '')::timestamptz,
        coalesce(r ->> 'last_changed_by', ''),
        coalesce(r ->> 'last_change_source', ''),
        coalesce(r ->> 'last_change_note', ''),
        coalesce(r ->> 'last_batch_id', ''),
        coalesce(r ->> 'last_request_id', ''),
        1, now()
      )
      on conflict (id) do nothing
      returning version into v_new_version;

      if v_new_version is not null then
        results := results || jsonb_build_object(
          'id', r_id, 'ok', true, 'new_version', v_new_version);
      else
        results := results || jsonb_build_object(
          'id', r_id, 'ok', false, 'reason', 'exists');
      end if;
    else
      -- Người đã có: chỉ cập nhật khi version còn khớp bản app đã đọc.
      update public.members set
        id = r_id,
        ho_ten = coalesce(r ->> 'ho_ten', ''),
        vai_tro = coalesce(r ->> 'vai_tro', 'xuat_dinh'),
        gioi_tinh = coalesce(r ->> 'gioi_tinh', 'Nam'),
        doi = coalesce(nullif(r ->> 'doi', '')::integer, 1),
        id_bo = coalesce(r ->> 'id_bo', ''),
        id_chong = coalesce(r ->> 'id_chong', ''),
        thu_tu = coalesce(nullif(r ->> 'thu_tu', '')::integer, 1),
        trang_thai = coalesce(r ->> 'trang_thai', 'con_song'),
        nam_sinh = coalesce(r ->> 'nam_sinh', ''),
        ngay_mat = coalesce(r ->> 'ngay_mat', ''),
        ngay_gio_am = coalesce(r ->> 'ngay_gio_am', ''),
        thong_tin_chong = coalesce(r ->> 'thong_tin_chong', ''),
        nghe_nghiep = coalesce(r ->> 'nghe_nghiep', ''),
        noi_cong_tac = coalesce(r ->> 'noi_cong_tac', ''),
        hoc_vi = coalesce(r ->> 'hoc_vi', ''),
        hoc_ham = coalesce(r ->> 'hoc_ham', ''),
        giai_thuong = coalesce(r ->> 'giai_thuong', ''),
        so_dien_thoai = coalesce(r ->> 'so_dien_thoai', ''),
        dia_chi = coalesce(r ->> 'dia_chi', ''),
        ghi_chu = coalesce(r ->> 'ghi_chu', ''),
        chua_xac_minh = coalesce(lower(r ->> 'chua_xac_minh') in ('true', 't', '1', 'yes'), false),
        id_me = coalesce(r ->> 'id_me', ''),
        -- Lệnh 013: app cũ (chưa biết 3 cột mới) không gửi thì giữ nguyên.
        biet_danh = case when r ? 'biet_danh' then left(coalesce(r ->> 'biet_danh', ''), 200) else biet_danh end,
        noi_an_tang = case when r ? 'noi_an_tang' then left(coalesce(r ->> 'noi_an_tang', ''), 500) else noi_an_tang end,
        link_ban_do = case
          when not (r ? 'link_ban_do') then link_ban_do
          when coalesce(r ->> 'link_ban_do', '') ~* '^https://[^[:space:]]+$' then left(r ->> 'link_ban_do', 1000)
          else '' end,
        -- Mục 4: giữ trạng thái xác nhận app gửi kèm; app cũ không gửi
        -- 3 cột này thì giữ nguyên giá trị đang có (không xóa xác nhận).
        xac_nhan = case
          when r ? 'xac_nhan' and coalesce(r ->> 'xac_nhan', 'chua') in ('chua', 'cho_duyet', 'da_xac_nhan', 'tranh_chap')
            then r ->> 'xac_nhan'
          when r ? 'xac_nhan' then 'chua'
          else xac_nhan end,
        xac_nhan_boi = case when r ? 'xac_nhan_boi' then coalesce(r ->> 'xac_nhan_boi', '') else xac_nhan_boi end,
        xac_nhan_luc = case when r ? 'xac_nhan_luc' then nullif(r ->> 'xac_nhan_luc', '')::timestamptz else xac_nhan_luc end,
        last_changed_by = coalesce(r ->> 'last_changed_by', ''),
        last_change_source = coalesce(r ->> 'last_change_source', ''),
        last_change_note = coalesce(r ->> 'last_change_note', ''),
        last_batch_id = coalesce(r ->> 'last_batch_id', ''),
        last_request_id = coalesce(r ->> 'last_request_id', ''),
        version = version + 1,
        updated_at = now()
      where id = r_id and version = r_expected_version
      returning version into v_new_version;

      if v_new_version is not null then
        results := results || jsonb_build_object(
          'id', r_id, 'ok', true, 'new_version', v_new_version);
      else
        select version into v_current_version
        from public.members where id = r_id;
        if v_current_version is not null then
          results := results || jsonb_build_object(
            'id', r_id, 'ok', false, 'reason', 'version_conflict',
            'current_version', v_current_version);
        else
          results := results || jsonb_build_object(
            'id', r_id, 'ok', false, 'reason', 'missing');
        end if;
      end if;
    end if;
  end loop;

  return results;
end;
$$;

revoke all on function public.save_members(jsonb) from public;
revoke execute on function public.save_members(jsonb) from anon;
grant execute on function public.save_members(jsonb) to authenticated;

-- 5. Thêm ảnh vị trí mộ (Thành viên/Admin)
create or replace function public.add_grave_photo(p_member_id text, p_url text, p_caption text, p_ten_nguoi_tai text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_count integer; v_id uuid;
begin
  if public.current_role_name() not in ('admin','member') then
    raise exception 'Chua dang nhap';
  end if;
  if coalesce(trim(p_ten_nguoi_tai),'') = '' then
    raise exception 'Phai dien ten nguoi tai anh';
  end if;
  if coalesce(trim(p_url),'') = '' or p_url not like 'mo/%' then
    raise exception 'Duong dan anh mo khong hop le';
  end if;
  if not exists (select 1 from public.members where id = p_member_id) then
    raise exception 'Khong co nguoi nay';
  end if;
  -- Khóa theo người để 2 máy tải cùng lúc không vượt 3 ảnh.
  perform pg_advisory_xact_lock(hashtext('add_grave_photo:' || p_member_id));
  select count(*) into v_count from public.member_media
   where member_media.member_id = p_member_id and kind = 'mo';
  if v_count >= 3 then
    raise exception 'Toi da 3 anh mo moi nguoi';
  end if;
  insert into public.member_media(member_id, kind, url, caption)
  values (p_member_id, 'mo', p_url, left(coalesce(p_caption,''), 200))
  returning id into v_id;
  insert into public.member_changes(member_id, field, old_value, new_value, changed_by, source)
  values (p_member_id, 'anh_mo', null, p_url,
          left(trim(p_ten_nguoi_tai), 80), 'mo-' || public.current_role_name());
  return v_id;
end $$;
revoke execute on function public.add_grave_photo(text,text,text,text) from anon, public;
grant execute on function public.add_grave_photo(text,text,text,text) to authenticated;

-- 6. Storage: Thành viên tải file mới vào mo/ (không sửa, không xóa).
drop policy if exists "gia-pha-media member mo insert" on storage.objects;
create policy "gia-pha-media member mo insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'gia-pha-media'
              and public.current_role_name() in ('admin','member')
              and (storage.foldername(name))[1] = 'mo');

-- Kiểm tra nhanh sau khi chạy (phải ra 3 dòng):
-- select column_name from information_schema.columns
--  where table_schema = 'public' and table_name = 'members'
--    and column_name in ('biet_danh','noi_an_tang','link_ban_do');


-- =====================================================================
-- Lệnh 031 (15/12/2026): nút xóa ảnh mộ / ảnh bia mộ / ảnh đại diện.
-- Quy tắc anh Hán: thêm ảnh, thay ảnh không cần Admin duyệt; Thành viên
-- xóa ảnh thì thành đề xuất chờ Admin duyệt, duyệt xong ô trống mới tải
-- ảnh mới; Admin tự xóa thì xóa ngay.
-- Chạy được nhiều lần. Chạy SAU 013 (cần loại 'mo' và add_grave_photo),
-- TRƯỚC khi deploy app 031 (app cũ vẫn chạy bình thường với SQL này).
-- 1. member_media: thêm 2 cột xoa_de_xuat_boi, xoa_de_xuat_luc.
-- 2. RPC de_xuat_xoa_anh: Thành viên/Admin đánh dấu "chờ duyệt xóa" một
--    ảnh mộ hoặc ảnh đại diện (bắt buộc tên), ghi lịch sử. Không xóa gì.
-- 3. RPC thay_anh_mo: Thành viên/Admin thay ảnh mộ trong 1 lệnh: gỡ dòng
--    ảnh cũ khỏi ô, lưu ảnh mới, ghi lịch sử (file cũ vẫn nằm trong kho).
--    Ảnh đang chờ duyệt xóa thì không thay.
-- 4. set_member_avatar: thêm chặn khi ảnh đại diện đang chờ duyệt xóa.
-- Duyệt xóa / giữ ảnh: Admin làm trực tiếp trên bảng (quyền Admin có sẵn).
-- Không đổi/xóa dữ liệu cũ. Không đụng bảng members, pending_requests.
-- =====================================================================

-- 1. Cột mới
alter table public.member_media add column if not exists xoa_de_xuat_boi text not null default '';
alter table public.member_media add column if not exists xoa_de_xuat_luc timestamptz;

-- 2. Đề xuất xóa ảnh
create or replace function public.de_xuat_xoa_anh(p_media_id uuid, p_ten_nguoi_de_xuat text)
returns void language plpgsql security definer set search_path = public as $$
declare v_row public.member_media%rowtype;
begin
  if public.current_role_name() not in ('admin','member') then
    raise exception 'Chua dang nhap';
  end if;
  if coalesce(trim(p_ten_nguoi_de_xuat),'') = '' then
    raise exception 'Phai dien ten nguoi de xuat';
  end if;
  select * into v_row from public.member_media where id = p_media_id for update;
  if not found then
    raise exception 'Khong co anh nay';
  end if;
  if v_row.kind not in ('mo','avatar') then
    raise exception 'Chi de xuat xoa anh mo va anh dai dien';
  end if;
  if coalesce(v_row.xoa_de_xuat_boi,'') <> '' then
    return; -- đã chờ duyệt xóa rồi
  end if;
  update public.member_media
     set xoa_de_xuat_boi = left(trim(p_ten_nguoi_de_xuat), 80),
         xoa_de_xuat_luc = now()
   where id = p_media_id;
  insert into public.member_changes(member_id, field, old_value, new_value, changed_by, source)
  values (v_row.member_id,
          case when v_row.kind = 'avatar' then 'de_xuat_xoa_anh_dai_dien' else 'de_xuat_xoa_anh_mo' end,
          v_row.url, null, left(trim(p_ten_nguoi_de_xuat), 80),
          'xoa-anh-' || public.current_role_name());
end $$;
revoke execute on function public.de_xuat_xoa_anh(uuid,text) from anon, public;
grant execute on function public.de_xuat_xoa_anh(uuid,text) to authenticated;

-- 3. Thay ảnh mộ (không cần duyệt)
create or replace function public.thay_anh_mo(p_member_id text, p_old_id uuid, p_url text, p_caption text, p_ten_nguoi_tai text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_old public.member_media%rowtype; v_id uuid;
begin
  if public.current_role_name() not in ('admin','member') then
    raise exception 'Chua dang nhap';
  end if;
  if coalesce(trim(p_ten_nguoi_tai),'') = '' then
    raise exception 'Phai dien ten nguoi tai anh';
  end if;
  if coalesce(trim(p_url),'') = '' or p_url not like 'mo/%' then
    raise exception 'Duong dan anh mo khong hop le';
  end if;
  perform pg_advisory_xact_lock(hashtext('add_grave_photo:' || p_member_id));
  select * into v_old from public.member_media
   where id = p_old_id and member_id = p_member_id and kind = 'mo' for update;
  if not found then
    raise exception 'Khong co anh mo cu nay';
  end if;
  if coalesce(v_old.xoa_de_xuat_boi,'') <> '' then
    raise exception 'Anh dang cho duyet xoa';
  end if;
  delete from public.member_media where id = p_old_id;
  insert into public.member_media(member_id, kind, url, caption)
  values (p_member_id, 'mo', p_url, left(coalesce(p_caption,''), 200))
  returning id into v_id;
  insert into public.member_changes(member_id, field, old_value, new_value, changed_by, source)
  values (p_member_id, 'anh_mo', v_old.url, p_url,
          left(trim(p_ten_nguoi_tai), 80), 'thay-mo-' || public.current_role_name());
  return v_id;
end $$;
revoke execute on function public.thay_anh_mo(text,uuid,text,text,text) from anon, public;
grant execute on function public.thay_anh_mo(text,uuid,text,text,text) to authenticated;

-- 4. Ảnh đại diện: chặn đổi khi đang chờ duyệt xóa (giữ nguyên phần còn lại).
create or replace function public.set_member_avatar(p_member_id text, p_avatar_url text, p_ten_nguoi_tai text)
returns void language plpgsql security definer set search_path = public as $$
declare v_old text;
begin
  if public.current_role_name() not in ('admin','member') then
    raise exception 'Chua dang nhap';
  end if;
  if coalesce(trim(p_ten_nguoi_tai),'') = '' then
    raise exception 'Phai dien ten nguoi tai anh';
  end if;
  if coalesce(trim(p_avatar_url),'') = '' then
    raise exception 'Anh dai dien khong duoc de trong';
  end if;
  if not exists (select 1 from public.members where id = p_member_id) then
    raise exception 'Khong co nguoi nay';
  end if;
  if exists (select 1 from public.member_media
              where member_media.member_id = p_member_id and kind = 'avatar'
                and coalesce(xoa_de_xuat_boi,'') <> '') then
    raise exception 'Anh dang cho duyet xoa';
  end if;
  select url into v_old from public.member_media
   where member_media.member_id = p_member_id and kind = 'avatar'
   order by created_at desc limit 1;
  delete from public.member_media
   where member_media.member_id = p_member_id and kind = 'avatar';
  insert into public.member_media(member_id, kind, url, caption)
  values (p_member_id, 'avatar', p_avatar_url, '');
  insert into public.member_changes(member_id, field, old_value, new_value, changed_by, source)
  values (p_member_id, 'avatar_url', v_old, p_avatar_url,
          p_ten_nguoi_tai, 'avatar-' || public.current_role_name());
end $$;
revoke execute on function public.set_member_avatar(text,text,text) from anon, public;
grant execute on function public.set_member_avatar(text,text,text) to authenticated;

-- Kiểm tra nhanh sau khi chạy (phải ra 2 dòng cột và 3 dòng hàm):
-- select column_name from information_schema.columns
--  where table_schema = 'public' and table_name = 'member_media'
--    and column_name in ('xoa_de_xuat_boi','xoa_de_xuat_luc');
-- select proname from pg_proc
--  where proname in ('de_xuat_xoa_anh','thay_anh_mo','set_member_avatar');
