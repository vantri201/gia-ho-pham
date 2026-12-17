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
