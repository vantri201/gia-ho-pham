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
