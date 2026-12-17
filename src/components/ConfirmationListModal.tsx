import { useMemo, useState } from 'react';
import { Search, ShieldCheck, X } from 'lucide-react';
import type { Member } from '../types/genealogy';
import { confirmerLabel, untickNote } from '../utils/confirmation';

interface Props {
  open: boolean;
  members: Member[];
  onOpenMember: (member: Member) => void;
  onClose: () => void;
  /** Lệnh 037: chỉ Admin có. Có thì hiện nút "Tiến độ xác nhận" trên 2 nút lọc. */
  onOpenProgress?: () => void;
}

/**
 * Lệnh 016: danh sách "Xác nhận: X / tổng" cho mọi người đã đăng nhập.
 * Lọc Đã xác nhận / Chưa xác nhận; mỗi dòng: tên, đời, người xác nhận, giờ.
 * "Chưa xác nhận" gồm mọi trạng thái khác da_xac_nhan (kể cả dữ liệu cũ
 * cho_duyet / tranh_chap).
 */
export function ConfirmationListModal({ open, members, onOpenMember, onClose, onOpenProgress }: Props) {
  const [filter, setFilter] = useState<'da' | 'chua'>('da');
  const [query, setQuery] = useState('');

  const confirmed = useMemo(
    () =>
      members
        .filter((m) => m.xac_nhan === 'da_xac_nhan')
        .sort((a, b) => String(b.xac_nhan_luc ?? '').localeCompare(String(a.xac_nhan_luc ?? '')) || a.doi - b.doi),
    [members],
  );
  const notConfirmed = useMemo(
    () => members.filter((m) => m.xac_nhan !== 'da_xac_nhan').sort((a, b) => a.doi - b.doi || (a.thu_tu ?? 0) - (b.thu_tu ?? 0)),
    [members],
  );
  if (!open) return null;

  const q = query.trim().toLocaleLowerCase('vi-VN');
  const list = (filter === 'da' ? confirmed : notConfirmed).filter(
    (m) => !q || m.ho_ten.toLocaleLowerCase('vi-VN').includes(q),
  );

  return (
    <div className="fixed inset-0 z-[60] bg-black/50 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div
        className="bg-white w-full sm:max-w-2xl max-h-[92dvh] rounded-t-2xl sm:rounded-2xl shadow-xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 bg-white flex items-center justify-between px-4 py-3 border-b border-stone-200">
          <h2 className="flex items-center gap-2 font-extrabold text-lg text-red-900">
            <ShieldCheck className="w-5 h-5 text-emerald-700" />
            Xác nhận: {confirmed.length} / {members.length}
          </h2>
          <button
            type="button"
            aria-label="Đóng"
            onClick={onClose}
            className="w-12 h-12 shrink-0 flex items-center justify-center rounded-xl bg-stone-100 hover:bg-stone-200 cursor-pointer"
          >
            <X className="w-7 h-7" />
          </button>
        </div>

        <div className="px-4 pt-3 space-y-2">
          {/* Lệnh 037: nút Tiến độ ngay trên 2 nút lọc, màu vàng cam đậm có
              khiên (khác nút "Chưa xác nhận" vàng chanh nhạt). Chỉ Admin.
              Đây là lối vào duy nhất của bảng Tiến độ xác nhận. */}
          {onOpenProgress && (
            <button
              type="button"
              onClick={onOpenProgress}
              data-nut-tien-do-trong-xac-nhan
              className="w-full px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-amber-950 border-2 border-amber-600 text-base font-extrabold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer"
            >
              <ShieldCheck className="w-5 h-5 text-amber-950" />
              Tiến độ xác nhận
            </button>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setFilter('da')}
              className={`flex-1 px-3 py-2 rounded-xl text-base font-bold border cursor-pointer ${filter === 'da' ? 'bg-emerald-700 text-white border-emerald-700' : 'bg-white text-emerald-900 border-emerald-300'}`}
            >
              Đã xác nhận ({confirmed.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('chua')}
              className={`flex-1 px-3 py-2 rounded-xl text-base font-bold border cursor-pointer ${filter === 'chua' ? 'bg-yellow-300 text-yellow-950 border-yellow-400' : 'bg-yellow-50 text-yellow-900 border-yellow-300'}`}
            >
              Chưa xác nhận ({notConfirmed.length})
            </button>
          </div>
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm tên…"
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-stone-300 bg-white text-base"
            />
          </div>
        </div>

        <ul className="flex-1 overflow-y-auto px-4 py-3 space-y-1.5">
          {list.map((m) => {
            const who = filter === 'da' ? confirmerLabel(m) : untickNote(m);
            const time = m.xac_nhan_luc ? new Date(m.xac_nhan_luc).toLocaleString('vi-VN') : '';
            return (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={() => onOpenMember(m)}
                  className="w-full text-left rounded-xl border border-stone-200 hover:bg-amber-50 px-3 py-2 flex items-start gap-2.5 cursor-pointer"
                >
                  <span
                    className={`mt-0.5 inline-flex items-center justify-center w-6 h-6 rounded-full text-sm font-extrabold shrink-0 ${filter === 'da' ? 'bg-emerald-600 text-white' : 'bg-stone-200 text-stone-500'}`}
                  >
                    {filter === 'da' ? '✓' : '·'}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold text-stone-900 text-base">
                      {m.ho_ten} <span className="font-semibold text-stone-500">• Đời {m.doi}</span>
                    </span>
                    {who ? (
                      <span className="block text-sm text-stone-600">
                        {who}
                        {time ? ` — ${time}` : ''}
                      </span>
                    ) : (
                      filter === 'chua' && <span className="block text-sm text-stone-500">Chưa ai xác nhận</span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
          {list.length === 0 && (
            <li className="text-center py-8 text-base text-stone-500">Không có ai trong mục này.</li>
          )}
        </ul>

      </div>
    </div>
  );
}
