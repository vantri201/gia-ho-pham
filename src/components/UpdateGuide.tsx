import React, { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp } from 'lucide-react';

/** Hướng dẫn cập nhật ngắn cho Thành viên + Admin, thu gọn mặc định. */
export function UpdateGuide({ defaultOpen = false }: { defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50 text-amber-950">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full min-h-[44px] flex items-center gap-2 px-3.5 py-2.5 text-left cursor-pointer touch-manipulation"
      >
        <BookOpen className="w-5 h-5 shrink-0 text-red-900" />
        <span className="flex-1 text-sm font-bold">Hướng dẫn cập nhật đúng người</span>
        {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
      </button>
      {open && (
        <div className="px-3.5 pb-3.5 text-sm leading-relaxed space-y-2">
          <p>
            <strong>1. Chọn đúng người trước:</strong> gõ tên không dấu (vd “van an”) hoặc mã ID,
            bấm chọn. Vào form kiểm tra banner đỏ <strong>“Đang sửa hồ sơ của …”</strong> đúng
            tên / đời / mã chưa.
          </p>
          <p>
            <strong>2. Chồng vợ chung một ô:</strong> bấm đúng dòng tên của người cần sửa — chồng
            chữ đỏ ở trên, vợ chữ đen ở dưới. Đừng điền thông tin vợ vào ô chồng.
          </p>
          <p>
            <strong>3. Thêm người mới:</strong> chọn đúng cách — Thêm con (chọn bố/mẹ đời trước),
            Thêm vợ (chọn chồng), hoặc Con dâu chưa rõ chồng (chọn bố/mẹ đời trước, xếp
            cuối).
          </p>
          <p>
            <strong>4. Ngày giỗ:</strong> điền ngày giỗ thì trạng thái tự chuyển{' '}
            <strong>Đã mất</strong>.
          </p>
          <p>
            <strong>5. Cảnh báo đổi danh tính:</strong> thấy hộp vàng báo đổi tên/năm sinh/giỗ/vai
            trò thì <strong>dừng lại kiểm tra đúng người</strong>, đúng mới tick xác nhận rồi gửi.
          </p>
          <p>
            <strong>6. Admin duyệt:</strong> chọn từng ô xung đột của cùng một đề xuất, ghi lý do
            phân xử; nút duyệt còn mờ thì bấm vào nút để tới ô còn thiếu. Sửa trực tiếp cũng xem
            banner “Đang sửa” như Thành viên.
          </p>
        </div>
      )}
    </div>
  );
}
