// Lệnh 013 bản 2 (mục 3.2): sinh file mẫu public/mau/mau-nhap-gia-pha.xlsx.
// Chạy: node scripts/tao-file-mau-excel.mjs  (chỉ dữ liệu họ Mẫu GIẢ).
// Dùng write-excel-file (devDependency). KHÔNG dùng gói npm `xlsx`.
import writeXlsxFile from 'write-excel-file/node';
import { mkdirSync } from 'node:fs';

const HEADERS = [
  ['STT *', true, 8],
  ['Họ và tên *', true, 26],
  ['Giới tính *', true, 11],
  ['Đời', false, 7],
  ['Bố (STT)', false, 10],
  ['Tên bố (nếu không biết STT)', false, 26],
  ['Mẹ (STT)', false, 10],
  ['Chồng (STT)', false, 11],
  ['Năm sinh', false, 12],
  ['Trạng thái', false, 12],
  ['Năm mất', false, 12],
  ['Ngày giỗ âm', false, 12],
  ['Biệt danh', false, 16],
  ['Nơi an táng', false, 30],
  ['Ghi chú', false, 34],
];

const head = HEADERS.map(([t, req]) => ({
  value: t,
  fontWeight: 'bold',
  backgroundColor: req ? '#FDE68A' : '#E7E5E4',
  wrap: true,
}));
// Tất cả ô để kiểu Chữ (@) để Excel không tự đổi 24/01 thành ngày.
const txt = (v) => ({ value: v === undefined || v === null ? '' : String(v), type: String, format: '@' });
const columns = HEADERS.map(([, , w]) => ({ width: w }));

// 10 người họ Mẫu (GIẢ): có 2 người trùng tên cùng đời khác bố,
// 1 người chỉ có Tên bố bằng chữ, 1 người chỉ có Đời.
const VI_DU = [
  [1, 'MẪU VĂN TỔ', 'Nam', 1, '', '', '', '', '', 'Đã mất', '', '15/01', '', 'Nghĩa trang thôn Mẫu, khu A', 'Thủy tổ (ví dụ)'],
  [2, 'TRẦN THỊ HIỀN', 'Nữ', '', '', '', '', 1, '', 'Đã mất', '', '20/08', '', 'Nghĩa trang thôn Mẫu, khu A', 'Vợ ông Tổ: ghi cột Chồng'],
  [3, 'MẪU VĂN AN', 'Nam', '', 1, '', 2, '', 1880, 'Đã mất', 1950, '24/01', '', 'Nghĩa trang thôn Mẫu, khu B, hàng 3', ''],
  [4, 'MẪU VĂN BÌNH', 'Nam', '', 1, '', 2, '', 1885, 'Đã mất', 1960, '05/03', 'Cụ Đồ', '', ''],
  [5, 'MẪU THỊ CÚC', 'Nữ', '', 1, '', 2, '', 1888, 'Đã mất', 1970, '', '', '', 'Lấy chồng thôn Đông, chồng: Lê Văn Đức'],
  [6, 'LÊ THỊ DUNG', 'Nữ', '', '', '', '', 3, 1884, 'Đã mất', 1955, '', '', '', 'Vợ ông An'],
  [7, 'MẪU VĂN HÙNG', 'Nam', '', 3, '', 6, '', 1910, 'Đã mất', 1985, '', 'Hùng béo', '', 'Con ông An'],
  [8, 'MẪU VĂN HÙNG', 'Nam', '', 4, '', '', '', 1912, 'Đã mất', 1990, '', '', '', 'Trùng tên với dòng 7 nhưng khác bố: vẫn đúng'],
  [9, 'MẪU VĂN KHANG', 'Nam', '', '', 'Mẫu Văn Bình', '', '', 1915, 'Đã mất', 1995, '', '', '', 'Không nhớ STT của bố: ghi Tên bố'],
  [10, 'MẪU VĂN LỘC', 'Nam', 4, '', '', '', '', 1980, 'Còn sống', '', '', '', '', 'Chưa biết bố: chỉ ghi Đời, nối sau'],
];

const HUONG_DAN = [
  ['Cách nhanh nhất để không loạn: người ghi danh sách nhà nào thì điền luôn cột Bố cho nhà đó. Không nhớ STT thì gõ tên bố vào cột Tên bố. App sẽ tự xếp đời và thứ tự.'],
  ['1. Điền ở trang NhapGiaPha. Mỗi người một dòng. Xem trang ViDu để làm theo.'],
  ['2. Cột có dấu * là bắt buộc: STT, Họ và tên, Giới tính (Nam hoặc Nữ).'],
  ['3. STT là số, mỗi người một số riêng. Không cần ghi đời trên trước.'],
  ['4. Cột Bố ghi STT của bố. Vợ/dâu ghi STT của chồng ở cột Chồng.'],
  ['5. Nhà nhiều vợ: mỗi vợ một dòng; con điền thêm cột Mẹ (STT của mẹ).'],
  ['6. Con ghi từ lớn đến bé. Không nhớ ngày thì chỉ ghi năm, ví dụ 1952.'],
  ['7. Ngày giỗ âm ghi ngày/tháng, ví dụ 24/01. Người đã mất ghi Trạng thái: Đã mất.'],
  ['8. Con gái lấy chồng ngoài họ: ghi tên chồng vào Ghi chú.'],
  ['9. Không đổi tên cột, không xoá dòng tiêu đề. Lưu file dạng .xlsx rồi tải lên app.'],
];

mkdirSync('public/mau', { recursive: true });
await writeXlsxFile(
  [
    { sheet: 'NhapGiaPha', data: [head, ...Array.from({ length: 30 }, () => HEADERS.map(() => txt(''))) ], columns, stickyRowsCount: 1 },
    { sheet: 'HuongDan', data: HUONG_DAN.map((r, i) => [{ value: r[0], fontWeight: i === 0 ? 'bold' : undefined, wrap: true }]), columns: [{ width: 110 }] },
    { sheet: 'ViDu', data: [head, ...VI_DU.map((r) => r.map(txt))], columns, stickyRowsCount: 1 },
  ],
).toFile('public/mau/mau-nhap-gia-pha.xlsx');
console.log('Đã tạo public/mau/mau-nhap-gia-pha.xlsx');
