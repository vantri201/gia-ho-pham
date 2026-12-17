/**
 * Test lệnh 013 bản 2: nhập Excel (file mẫu họ Mẫu GIẢ), nối người, 26 cột,
 * link bản đồ an toàn, SQL có đủ hàm. Không cần Supabase.
 */
import { readFileSync } from 'node:fs';
// @ts-ignore read-excel-file/node có type riêng
import readXlsxFile from 'read-excel-file/node';
// @ts-ignore dataRules.mjs không có type đầy đủ
import { checkDataRules } from '../src/utils/dataRules.mjs';
import { parseGiaPhaRows, formatIssue } from '../src/utils/excelImport';
import {
  boDau, buildPersonIndex, searchPeople, lineageText, readTenBoMarker, writeTenBoMarker,
  removeTenBoMarker, suggestFathers, unlinkedSummary, safeMapLink, sameNameInDoi,
} from '../src/utils/lineage';
import { parseCSVToMembers, serializeMembersCsv } from '../src/utils/csv';
import type { Member } from '../src/types/genealogy';

let passed = 0, failed = 0;
const check = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` — got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`);
  ok ? passed++ : failed++;
};
const has = (name: string, list: string[], needle: string) =>
  check(name, list.some((x) => x.includes(needle)), true);

const HEAD = ['STT *', 'Họ và tên *', 'Giới tính *', 'Đời', 'Bố (STT)', 'Tên bố (nếu không biết STT)', 'Mẹ (STT)', 'Chồng (STT)', 'Năm sinh', 'Trạng thái', 'Năm mất', 'Ngày giỗ âm', 'Biệt danh', 'Nơi an táng', 'Ghi chú'];

// 1. File mẫu thật: trang ViDu nhập vào cây trống.
const sheets = await readXlsxFile(readFileSync('public/mau/mau-nhap-gia-pha.xlsx'));
check('file mẫu có 3 trang', sheets.map((s: { sheet: string }) => s.sheet), ['NhapGiaPha', 'HuongDan', 'ViDu']);
const vidu = sheets.find((s: { sheet: string }) => s.sheet === 'ViDu').data;
const r1 = parseGiaPhaRows(vidu, []);
check('ViDu: không lỗi đỏ', r1.errors.map(formatIssue), []);
check('ViDu: thêm 10 người', r1.added.length, 10);
const by = new Map(r1.added.map((m) => [m.ho_ten + '|' + m.nam_sinh, m]));
const to = r1.added.find((m) => m.ho_ten === 'MẪU VĂN TỔ')!;
const an = r1.added.find((m) => m.ho_ten === 'MẪU VĂN AN')!;
const dung = r1.added.find((m) => m.ho_ten === 'LÊ THỊ DUNG')!;
const hien = r1.added.find((m) => m.ho_ten === 'TRẦN THỊ HIỀN')!;
check('Thủy tổ D1_001 đời 1', [to.id, to.doi, to.vai_tro], ['D1_001', 1, 'xuat_dinh']);
check('vợ thủy tổ D1_001_V1', [hien.id, hien.vai_tro, hien.id_chong, hien.doi], ['D1_001_V1', 'vo_dau', 'D1_001', 1]);
check('An: đời 2, bố Tổ, mẹ Hiền, mất 1990', [an.doi, an.id_bo, an.id_me, an.trang_thai, an.ngay_mat, an.ngay_gio_am], [2, 'D1_001', 'D1_001_V1', 'da_mat', '1950', '24/01']);
check('Dung là vợ An', [dung.vai_tro, dung.id_chong, dung.doi], ['vo_dau', an.id, 2]);
const cuc = r1.added.find((m) => m.ho_ten === 'MẪU THỊ CÚC')!;
check('Cúc là con gái, thứ 3', [cuc.vai_tro, cuc.thu_tu], ['con_gai', 3]);
const hung7 = by.get('MẪU VĂN HÙNG|1910')!, hung8 = by.get('MẪU VĂN HÙNG|1912')!;
check('2 Hùng khác bố, cùng đời 3', [hung7.doi, hung8.doi, hung7.id_bo !== hung8.id_bo], [3, 3, true]);
check('Hùng 1910 mẹ Dung', hung7.id_me, dung.id);
const khang = r1.added.find((m) => m.ho_ten === 'MẪU VĂN KHANG')!;
check('Khang: đời theo Tên bố, chưa nối', [khang.doi, khang.id_bo, readTenBoMarker(khang.ghi_chu)], [3, '', 'Mẫu Văn Bình']);
const loc = r1.added.find((m) => m.ho_ten === 'MẪU VĂN LỘC')!;
check('Lộc: chỉ có đời 4', [loc.doi, loc.id_bo], [4, '']);
check('2 người chưa nối', r1.unlinkedCount, 2);
has('cảnh báo trùng tên Hùng', r1.warnings.map(formatIssue), 'Trùng tên với dòng');
check('biệt danh + nơi an táng', [by.get('MẪU VĂN BÌNH|1885')!.biet_danh, an.noi_an_tang], ['Cụ Đồ', 'Nghĩa trang thôn Mẫu, khu B, hàng 3']);
const ids = r1.added.map((m) => m.id);
check('không trùng id', new Set(ids).size, ids.length);
const ruleErrors = (checkDataRules(r1.added).issues as { level: string; rule: string; message: string }[]).filter((i) => i.level === 'block');
check('luật dữ liệu chung: chỉ còn 2 lỗi "chưa nối bố" (được điền sẵn lý do)', ruleErrors.map((i) => `${i.rule}: ${i.message}`), ['R2: Đời 3 chưa nối bố/mẹ.', 'R2: Đời 4 chưa nối bố/mẹ.']);

// 2. Trang NhapGiaPha còn trống.
const empty = parseGiaPhaRows(sheets[0].data, []);
has('trang trống báo chưa có người', empty.errors.map(formatIssue), 'chưa có người');

// 3. Thêm vào cây có sẵn: id nối tiếp, Bố ghi Mã, thứ tự con nối tiếp.
const r2 = parseGiaPhaRows([HEAD, [1, 'MẪU VĂN MỚI', 'Nam', '', 'D2_002', '', '', '', 1960]], r1.added.map((m, i) => ({ ...m })));
const binh = r1.added.find((m) => m.ho_ten === 'MẪU VĂN BÌNH')!;
check('Bố ghi Mã có sẵn', [r2.errors.length, r2.added[0]?.id_bo, r2.added[0]?.doi], [0, binh.id, 3]);
check('id nối tiếp đời 3', r2.added[0]?.id, 'D3_004');
check('thứ tự sau con đã có của Bình', r2.added[0]?.thu_tu, 2);

// 4. Lỗi đỏ.
const bad = parseGiaPhaRows([
  HEAD,
  [1, 'A', 'Nam', 1],
  [1, 'B', 'Nam', '', 1],
  [2, 'C', 'Nữ', '', 9],
  [3, 'D', 'Nữ', '', '', '', '', 4],
  [4, 'E', 'Nữ', 2],
  [5, 'F', 'Nam', '', 1, '', 4],
  [6, 'G', 'Nam'],
  [7, 'H', 'X', 1],
], []).errors.map(formatIssue);
has('trùng STT', bad, 'STT 1 bị trùng');
has('giới tính lạ', bad, 'Ghi Nam hoặc Nữ');
// lần 2 sau khi bỏ dòng hỏng cơ bản
const bad2 = parseGiaPhaRows([
  HEAD,
  [1, 'A', 'Nam', 1],
  [2, 'C', 'Nữ', '', 9],
  [3, 'D', 'Nữ', '', '', '', '', 4],
  [4, 'E', 'Nữ', 2],
  [5, 'F', 'Nam', '', 1, '', 4],
], []).errors.map(formatIssue);
has('Bố STT không có', bad2, 'Không có ai mang STT 9');
has('Chồng là Nữ', bad2, 'cột Chồng là Nữ');
has('Mẹ không phải vợ của Bố', bad2, 'không phải vợ của Bố');
const bad3 = parseGiaPhaRows([HEAD, [1, 'A', 'Nam'], [2, 'B', 'Nam', '', 3], [3, 'C', 'Nam', '', 2]], []).errors.map(formatIssue);
has('trống cả Bố, Chồng, Đời', bad3, 'Trống cả Bố, Chồng và Đời');
has('trỏ vòng tròn', bad3, 'vòng tròn');
check('thiếu cột bắt buộc', parseGiaPhaRows([['STT', 'Họ và tên']], []).errors.map(formatIssue).some((x) => x.includes('Giới tính')), true);

// 5. Ô bị Excel đổi thành ngày (đọc UTC) + đọc cột theo tên, không theo vị trí.
const dateCell = parseGiaPhaRows([
  ['Ghi chú', 'Họ và tên', 'STT', 'Giới tính', 'Đời', 'Ngày giỗ âm', 'Năm sinh'],
  ['x', 'Mẫu Văn Ngày', 1, 'nam', 1, new Date(Date.UTC(2026, 0, 24)), 1940],
], []);
check('giỗ bị đổi thành ngày → 24/01, năm sinh số → chữ', [dateCell.added[0]?.ngay_gio_am, dateCell.added[0]?.nam_sinh, dateCell.added[0]?.ghi_chu], ['24/01', '1940', 'x']);
has('cảnh báo Excel đổi ngày', dateCell.warnings.map(formatIssue), 'Excel đã tự đổi');

// 6. Nối người: tìm không dấu, dòng "con ông…", gợi ý bố, marker.
const idx = buildPersonIndex(r1.added);
const found = searchPeople(idx, { query: 'mau van hung' }).items.map((p) => p.member.nam_sinh);
check('tìm không dấu ra 2 Hùng', found.sort(), ['1910', '1912']);
check('tìm theo biệt danh', searchPeople(idx, { query: 'cu do' }).items.map((p) => p.member.ho_ten), ['MẪU VĂN BÌNH']);
check('dòng dòng dõi', lineageText(hung7, idx.byId).startsWith('con ông'), true);
check('gợi ý bố cho Khang', suggestFathers(khang, r1.added, 'Mẫu Văn Bình').map((m) => m.ho_ten)[0], 'MẪU VĂN BÌNH');
check('marker ghi/đọc/xoá', [readTenBoMarker(writeTenBoMarker('Ghi chú cũ', 'Ông X')), removeTenBoMarker(writeTenBoMarker('Ghi chú cũ', 'Ông X'))], ['Ông X', 'Ghi chú cũ']);
const sum = unlinkedSummary(r1.added);
check('tiến độ chưa nối', [sum.total, sum.people], [2, 10]);
check('trùng tên cùng đời', sameNameInDoi(r1.added, 'Mẫu Văn Hùng', 3, hung7.id).map((m) => m.id), [hung8.id]);
check('boDau đ', boDau('Đặng Đình'), 'dang dinh');

// 7. Link bản đồ an toàn.
check('link https giữ', safeMapLink('https://maps.app.goo.gl/abc'), 'https://maps.app.goo.gl/abc');
check('link javascript: bỏ', safeMapLink('javascript:alert(1)'), '');
check('link http: bỏ', safeMapLink('http://x.y'), '');

// 8. CSV 26 cột và file cũ 23 cột.
const csv = serializeMembersCsv(r1.added);
check('CSV mới có 26 cột', csv.replace(/^﻿/, '').split(/\r?\n/)[0].split(',').length, 26);
const back = parseCSVToMembers(csv);
check('CSV 26 cột đọc lại giữ biệt danh', back.members.find((m) => m.ho_ten === 'MẪU VĂN BÌNH')?.biet_danh, 'Cụ Đồ');
const old23 = csv.replace(/^﻿/, '').split(/\r?\n/).filter(Boolean).map((l) => l.split(',').slice(0, 23).join(',')).join('\n');
const backOld = parseCSVToMembers(old23);
check('CSV cũ 23 cột vẫn đọc được', [backOld.members.length, backOld.members[0]?.biet_danh], [10, '']);

// 9. SQL có đủ phần mới.
const sql013 = readFileSync('supabase/013-nhap-lieu.sql', 'utf8');
const schema = readFileSync('supabase/schema.sql', 'utf8');
for (const needle of ['add column if not exists biet_danh', 'add_grave_photo', 'member_media_kind_check', "'mo'"]) {
  check(`013-nhap-lieu.sql có ${needle}`, sql013.includes(needle), true);
  check(`schema.sql có ${needle}`, schema.includes(needle), true);
}

console.log(`\n${passed} PASS, ${failed} FAIL`);
if (failed > 0) process.exit(1);
