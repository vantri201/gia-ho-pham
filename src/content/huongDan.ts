// Lệnh 013 bản 2 (mục 5.7, 5.8): TOÀN BỘ chữ hướng dẫn trong app để ở đây.
// Muốn sửa lời thì sửa file này, không cần đụng code màn hình.
// Cách viết: câu ngắn, nói "bấm", không dùng chữ Mã, ID, đồng bộ, dữ liệu, click.

export interface BuocHuongDan {
  tieuDe: string;
  noiDung: string;
  viDu?: string;
}

/** Hướng dẫn lần đầu cho Thành viên (con cháu): 4 bước, mỗi bước một màn. */
export const HUONG_DAN_LAN_DAU: BuocHuongDan[] = [
  {
    tieuDe: '1. Tìm mình trên cây',
    noiDung: 'Gõ tên mình hoặc tên bố vào ô tìm ở trên cùng. Gõ không dấu cũng được.',
    viDu: 'Ví dụ: gõ "nguyen van an" là ra NGUYỄN VĂN AN.',
  },
  {
    tieuDe: '2. Xem và xác nhận',
    noiDung: 'Bấm vào tên để xem. Đúng rồi thì kéo xuống cuối, bấm "Xác nhận" và gõ tên mình.',
  },
  {
    tieuDe: '3. Sửa, thêm vợ con',
    noiDung: 'Sai thì bấm "Đề xuất sửa". Nhà mình thiếu ai thì bấm "Thêm con" hoặc "Thêm vợ". Admin duyệt xong mới hiện lên cây.',
  },
  {
    tieuDe: '4. Người đã mất',
    noiDung: 'Mở thông tin người đã mất, tìm mục "Mộ phần". Ghi nơi an táng, thêm ảnh mộ.',
    viDu: 'Mỗi người 2 ảnh: Ảnh mộ (cả ngôi mộ, lối vào) và Ảnh bia mộ (rõ chữ).',
  },
];

/** Khung "Ai điền phần nào?" (quy trình anh Hán chốt 15/12). */
export const AI_DIEN_PHAN_NAO: BuocHuongDan[] = [
  {
    tieuDe: 'Bước 1. Trưởng họ và các bô lão',
    noiDung: 'Điền các đời đã mất trước: tên, đời, bố là ai, ngày giỗ. Lấy từ gia phả cũ, bia mộ, lời các cụ. Người giữ máy Admin nhập bằng file Excel mẫu.',
  },
  {
    tieuDe: 'Bước 2. Admin chia việc theo chi',
    noiDung: 'Mở hàng "Chưa nối", lọc theo chi, bấm "Tải danh sách". Gửi cho từng trưởng chi kèm link xác nhận chi.',
  },
  {
    tieuDe: 'Bước 3. Trưởng chi giao con cháu',
    noiDung: 'Mỗi nhà vào app bằng tài khoản Thành viên, ghi tên mình khi sửa. Thêm vợ con, sửa năm sinh, xác nhận người nhà mình.',
  },
  {
    tieuDe: 'Bước 4. Theo dõi tiến độ',
    noiDung: 'Xem bảng xác nhận theo chi và hàng "Chưa nối" để biết chi mình còn thiếu ai.',
  },
];

/** Nút "?" tại chỗ: mỗi mục 1–3 câu, có ví dụ. */
export const TRO_GIUP = {
  cay: {
    tieuDe: 'Màn hình cây gia phả',
    noiDung: [
      'Bấm vào một người để xem thông tin.',
      'Gõ tên vào ô tìm để tìm nhanh, gõ không dấu cũng được.',
    ],
  },
  chi_tiet: {
    tieuDe: 'Thông tin một người',
    noiDung: [
      'Xem năm sinh, ngày giỗ, gia đình, mộ phần.',
      'Đúng thì bấm "Xác nhận" ở cuối. Sai thì bấm "Đề xuất sửa".',
    ],
  },
  form: {
    tieuDe: 'Thêm hoặc sửa một người',
    noiDung: [
      'Phần trên là thông tin chính, điền trước.',
      'Bấm "Thông tin thêm" để điền nghề nghiệp, địa chỉ, nơi an táng.',
      'Không nhớ thì để trống, sau bổ sung.',
    ],
  },
  chua_noi: {
    tieuDe: 'Hàng "Chưa nối"',
    noiDung: [
      'Là những người chưa biết bố là ai trên cây.',
      'Bấm tên bố gợi ý, hoặc chọn bố rồi bấm "Gắn".',
      'Nhiều con cùng một bố thì bấm "Nối theo nhà" cho nhanh.',
    ],
  },
  nhap_excel: {
    tieuDe: 'Nhập gia phả từ Excel',
    noiDung: [
      'Bấm "Tải file mẫu", điền theo dòng ví dụ.',
      'Mỗi người một dòng, có số thứ tự (STT). Cột "Bố" ghi STT của bố.',
      'Không biết STT của bố thì ghi tên bố vào cột "Tên bố".',
    ],
  },
  chon_bo: {
    tieuDe: 'Chọn bố',
    noiDung: [
      'Gõ tên bố. Gõ không dấu cũng được.',
      'Nếu có 2 người trùng tên, xem dòng "con ông…" để chọn đúng.',
    ],
  },
  chon_me: {
    tieuDe: 'Chọn mẹ',
    noiDung: ['Chọn bố trước. Bố có một vợ thì app tự chọn mẹ. Bố nhiều vợ thì chọn đúng bà.'],
  },
  nam_sinh: {
    tieuDe: 'Năm sinh',
    noiDung: ['Chỉ ghi năm sinh, 4 chữ số. Gia phả không cần ngày sinh.'],
    viDu: 'Ví dụ: 1952',
  },
  nam_mat: {
    tieuDe: 'Năm mất',
    noiDung: ['Chỉ ghi năm mất, 4 chữ số.', 'Ngày mất âm lịch ghi ở ô Ngày giỗ.'],
    viDu: 'Ví dụ: 1903',
  },
  ngay_gio: {
    tieuDe: 'Ngày giỗ (âm lịch)',
    noiDung: ['Ghi ngày/tháng âm lịch.'],
    viDu: 'Ví dụ: 12/3 là ngày 12 tháng 3 âm lịch.',
  },
  noi_an_tang: {
    tieuDe: 'Nơi an táng',
    noiDung: ['Ghi đủ để người khác tìm được mộ.'],
    viDu: 'Ví dụ: Nghĩa trang thôn, khu B, hàng 3.',
  },
  link_ban_do: {
    tieuDe: 'Link Google Maps vị trí mộ',
    noiDung: [
      'Mở Google Maps, đứng tại mộ, bấm giữ vào chấm xanh.',
      'Bấm "Chia sẻ", rồi bấm "Sao chép đường liên kết".',
      'Dán vào ô này. Link phải bắt đầu bằng https://',
    ],
  },
  mo_phan: {
    tieuDe: 'Mộ phần',
    noiDung: [
      'Ghi nơi an táng và dán link Google Maps để con cháu tìm được mộ.',
      'Mỗi người 2 ảnh: Ảnh mộ (cả ngôi mộ, lối vào) và Ảnh bia mộ (chụp thẳng, rõ chữ).',
      'Ảnh mộ chỉ hiện ở đây, không in ra phả đồ.',
    ],
  },
} as const;

export type TroGiupKey = keyof typeof TRO_GIUP;

/** Ô nào trong form có nút "?" riêng. */
export const TRO_GIUP_THEO_O: Partial<Record<string, TroGiupKey>> = {
  id_bo: 'chon_bo',
  id_me: 'chon_me',
  nam_sinh: 'nam_sinh',
  ngay_mat: 'nam_mat',
  ngay_gio_am: 'ngay_gio',
  noi_an_tang: 'noi_an_tang',
  link_ban_do: 'link_ban_do',
};
