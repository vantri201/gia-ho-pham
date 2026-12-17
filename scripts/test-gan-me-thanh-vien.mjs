// Test lệnh 021 lần 3: RPC set_child_mother (Thành viên gán mẹ cho con)
// trên Postgres cục bộ bằng PGlite, chạy toàn bộ supabase/schema.sql
// (2 lần, kiểm chạy lại không lỗi). KHÔNG đụng Supabase thật.
// Chạy: npm i -D @electric-sql/pglite && node scripts/test-gan-me-thanh-vien.mjs
// (hoặc đặt PGLITE_MODULE trỏ tới module PGlite đã cài).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

let PGlite;
try {
  ({ PGlite } = await import('@electric-sql/pglite'));
} catch {
  if (!process.env.PGLITE_MODULE) throw new Error(
    'Thiếu @electric-sql/pglite: chạy `npm i -D @electric-sql/pglite` ' +
    'hoặc đặt PGLITE_MODULE trỏ tới module PGlite đã cài.');
  ({ PGlite } = await import(process.env.PGLITE_MODULE));
}
const here = dirname(fileURLToPath(import.meta.url));
const db = new PGlite();
await db.exec(`
create role anon; create role authenticated; create schema auth;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true),''),'{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
grant usage on schema auth to anon, authenticated; grant execute on all functions in schema auth to anon, authenticated;
create publication supabase_realtime; create schema storage;
create table storage.buckets(id text primary key, name text, public boolean);
create table storage.objects(id serial, bucket_id text, name text, owner uuid);
create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name,'/') $$;
alter table storage.objects enable row level security;
grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
grant usage on schema storage to anon, authenticated;`);
const schema = readFileSync(join(here, '../supabase/schema.sql'), 'utf8');
await db.exec(schema);
await db.exec(schema); // chạy lại lần 2: phải không lỗi
await db.exec(`
insert into public.members(id, ho_ten, vai_tro, gioi_tinh, doi, id_bo, id_chong) values
 ('B','BỐ','xuat_dinh','Nam',5,'',''),
 ('V1','VỢ CẢ','vo_dau','Nữ',5,'','B'),
 ('V2','VỢ HAI','vo_dau','Nữ',5,'','B'),
 ('C1','CON 1','xuat_dinh','Nam',6,'B',''),
 ('C2','CON 2','xuat_dinh','Nam',6,'B',''),
 ('X','NGƯỜI KHÁC','xuat_dinh','Nam',6,'Z','');
update public.members set xac_nhan='da_xac_nhan', xac_nhan_boi='Thành viên xác nhận – A' where id='C2';`);
let pass=0, fail=0;
const ok=(c,m)=>{ if(c){pass++;console.log('OK  ',m);} else {fail++;console.log('FAIL',m);} };
async function as(claims, sql){ await db.exec(`reset role; select set_config('request.jwt.claims','${JSON.stringify(claims)}',false); set role ${claims?'authenticated':'anon'};`);
 try{const r=await db.query(sql); await db.exec('reset role'); return {r};}catch(e){await db.exec('reset role'); return {e:e.message};}}
const mem={app_metadata:{role:'member'}}, adm={app_metadata:{role:'admin'}}, none={app_metadata:{}};
const call=(m,ch,ten='Nguyễn Văn A',note='Thành viên xác nhận thông tin — test')=>`select * from public.set_child_mother('${m}','${JSON.stringify(ch)}'::jsonb,'${ten}','${note}','b1')`;
const row=async(id)=>(await db.query(`select id_me,version,xac_nhan,xac_nhan_boi,last_changed_by,last_change_source from public.members where id='${id}'`)).rows[0];

let x=await as(mem, call('V1',[{id:'C1',assign:true,version:1},{id:'C2',assign:true,version:1}]));
ok(!x.e && x.r.rows.length===2, 'thanh vien gan 2 con cho V1: '+(x.e||x.r.rows.length+' dong'));
let c1=await row('C1'), c2=await row('C2');
ok(c1.id_me==='V1' && c1.version===2 && c1.last_change_source==='member_confirm' && c1.last_changed_by==='Nguyễn Văn A','C1 id_me=V1, version 2, ghi ten');
ok(c2.xac_nhan==='chua' && c2.xac_nhan_boi.startsWith('Bỏ tích xanh'),'C2 dang tich xanh -> bo tich');
const log=(await db.query(`select field,old_value,new_value,changed_by,source from public.member_changes where member_id='C1' and field='id_me'`)).rows;
ok(log.length===1 && log[0].new_value==='V1' && log[0].changed_by==='Nguyễn Văn A' && log[0].source==='member_confirm','nhat ky id_me C1: '+JSON.stringify(log));

x=await as(mem, call('V2',[{id:'C1',assign:true,version:1}]));
ok(x.e && /vua doi/.test(x.e),'lech version bi chan: '+x.e);
x=await as(mem, call('V2',[{id:'C1',assign:true,version:2},{id:'C2',assign:true,version:1}]));
ok(x.e && /vua doi/.test(x.e) && (await row('C1')).id_me==='V1','mot dong sai -> khong dong nao ghi');
x=await as(mem, call('V2',[{id:'C1',assign:false,version:2}]));
ok(x.e && /khong dang gan/.test(x.e),'go me khong phai me hien tai bi chan');
x=await as(mem, call('V1',[{id:'X',assign:true,version:1}]));
ok(x.e && /khong phai con/.test(x.e),'con nguoi khac bi chan');
x=await as(mem, call('C1',[{id:'C2',assign:true,version:2}]));
ok(x.e && /khong phai vo/.test(x.e),'me khong phai vo bi chan');
x=await as(mem, call('V1',[{id:'C1',assign:false,version:2}],'  '));
ok(x.e && /Thieu ten/.test(x.e),'thieu ten bi chan');
x=await as(none, call('V1',[{id:'C1',assign:false,version:2}]));
ok(x.e && /Chua dang nhap/.test(x.e),'khong vai tro bi chan');
x=await as(null, call('V1',[{id:'C1',assign:false,version:2}]));
ok(!!x.e,'anon khong goi duoc: '+x.e);
x=await as(mem, call('V1',[{id:'C1',assign:'yes',version:2}]));
ok(x.e && /Thieu lua chon/.test(x.e),'assign khong phai boolean bi chan');
x=await as(mem, call('V1',[{id:'C1',assign:false,version:2},{id:'C1',assign:false,version:2}]));
ok(x.e && /lap lai/.test(x.e),'lap nguoi con bi chan');
x=await as(mem, call('V1',[]));
ok(x.e && /Khong co thay doi/.test(x.e),'mang rong bi chan');
x=await as(mem, call('V2',[{id:'C1',assign:true,version:2}]));
ok(!x.e && (await row('C1')).id_me==='V2','chuyen C1 sang V2');
x=await as(mem, call('V2',[{id:'C1',assign:false,version:3}]));
ok(!x.e && (await row('C1')).id_me==='','go me V2 cua C1');
x=await as(adm, call('V1',[{id:'C1',assign:true,version:4}]));
ok(!x.e && (await row('C1')).last_change_source==='admin_direct','admin goi duoc, nguon admin_direct');
x=await as(mem, `update public.members set id_me='V2' where id='C1' returning id`);
ok(x.e || x.r.rows.length===0,'thanh vien van khong ghi thang bang members');
x=await as(mem, `select * from public.save_members('[{"id":"C1","ho_ten":"CON 1","doi":6,"id_me":"V2","expected_version":5}]'::jsonb)`);
ok(x.e && /Chi Admin/.test(x.e),'save_members van chi Admin');
console.log(`\n${pass} dat, ${fail} truot`);
process.exit(fail?1:0);
