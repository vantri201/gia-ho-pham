// Lệnh 013 bản 2 (mục 5.8): nút "?" tại chỗ + hướng dẫn lần đầu cho Thành viên.
// Mở bằng một chạm, đóng bằng chạm ra ngoài. Chữ lấy từ src/content/huongDan.ts.
import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { HelpCircle, X } from 'lucide-react';
import { AI_DIEN_PHAN_NAO, HUONG_DAN_LAN_DAU, TRO_GIUP, type TroGiupKey } from '../content/huongDan';

export const GUIDE_SEEN_KEY = 'gia_pha_huong_dan_lan_dau_v1';

export function guideSeen(): boolean {
  try {
    return localStorage.getItem(GUIDE_SEEN_KEY) === '1';
  } catch {
    return true;
  }
}

export function markGuideSeen(): void {
  try {
    localStorage.setItem(GUIDE_SEEN_KEY, '1');
  } catch {
    // bỏ qua
  }
}

const Overlay: React.FC<{ onClose: () => void; children: React.ReactNode; label: string }> = ({ onClose, children, label }) =>
  createPortal(
    <div
      className="fixed inset-0 z-[300] bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-label={label}
    >
      <div
        className="w-full sm:max-w-md max-h-[90vh] overflow-y-auto bg-white rounded-t-2xl sm:rounded-2xl shadow-xl p-5 text-stone-900"
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>,
    document.body
  );

/** Nút "?" nhỏ: một chạm mở 1–3 dòng giải thích. */
export const HelpButton: React.FC<{ topic: TroGiupKey; className?: string }> = ({ topic, className = '' }) => {
  const [open, setOpen] = useState(false);
  const item = TRO_GIUP[topic];
  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
        className={`inline-flex items-center justify-center min-w-[32px] min-h-[32px] rounded-full text-sky-700 hover:bg-sky-50 cursor-pointer align-middle ${className}`}
        aria-label={`Hướng dẫn: ${item.tieuDe}`}
        title="Hướng dẫn"
      >
        <HelpCircle className="w-5 h-5" />
      </button>
      {open ? (
        <Overlay onClose={() => setOpen(false)} label={item.tieuDe}>
          <div className="flex items-start justify-between gap-3">
            <h3 className="font-bold text-lg">{item.tieuDe}</h3>
            <button type="button" onClick={() => setOpen(false)} className="p-2 -m-2 cursor-pointer" aria-label="Đóng">
              <X className="w-5 h-5" />
            </button>
          </div>
          <ul className="mt-3 space-y-2 text-[18px] leading-relaxed">
            {item.noiDung.map((line) => (
              <li key={line}>• {line}</li>
            ))}
          </ul>
          {'viDu' in item && item.viDu ? (
            <p className="mt-3 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-[18px]">{item.viDu}</p>
          ) : null}
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="mt-4 w-full min-h-[44px] rounded-xl bg-red-800 text-white font-bold text-lg cursor-pointer"
          >
            Đã hiểu
          </button>
        </Overlay>
      ) : null}
    </>
  );
};

/** Hướng dẫn 4 bước (lần đầu tự hiện với Thành viên; mở lại từ nút "Hướng dẫn"). */
export const GuideModal: React.FC<{ onClose: () => void; showProcess?: boolean }> = ({ onClose, showProcess = false }) => {
  const [step, setStep] = useState(0);
  const total = HUONG_DAN_LAN_DAU.length;
  const cur = HUONG_DAN_LAN_DAU[step];
  const close = () => {
    markGuideSeen();
    onClose();
  };
  return (
    <Overlay onClose={close} label="Hướng dẫn dùng app gia phả">
      <div className="flex items-center justify-between gap-3">
        <span className="text-base text-stone-500">
          Bước {step + 1}/{total}
        </span>
        <button type="button" onClick={close} className="text-base font-semibold text-stone-600 underline cursor-pointer min-h-[44px] px-2">
          Bỏ qua
        </button>
      </div>
      <div className="mt-1 flex gap-1.5" aria-hidden>
        {HUONG_DAN_LAN_DAU.map((_, i) => (
          <span key={i} className={`h-1.5 flex-1 rounded-full ${i <= step ? 'bg-red-800' : 'bg-stone-200'}`} />
        ))}
      </div>
      <h3 className="mt-4 font-bold text-xl">{cur.tieuDe}</h3>
      <p className="mt-2 text-[18px] leading-relaxed">{cur.noiDung}</p>
      {cur.viDu ? <p className="mt-3 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-[18px]">{cur.viDu}</p> : null}
      <div className="mt-5 flex gap-2">
        {step > 0 ? (
          <button
            type="button"
            onClick={() => setStep(step - 1)}
            className="flex-1 min-h-[48px] rounded-xl border border-stone-300 font-bold text-lg cursor-pointer"
          >
            Quay lại
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => (step + 1 < total ? setStep(step + 1) : close())}
          className="flex-[2] min-h-[48px] rounded-xl bg-red-800 hover:bg-red-900 text-white font-bold text-lg cursor-pointer"
        >
          {step + 1 < total ? 'Tiếp' : 'Bắt đầu dùng'}
        </button>
      </div>
      <details className="mt-5 rounded-xl border border-stone-200 bg-stone-50 p-3" open={showProcess}>
        <summary className="font-bold text-lg cursor-pointer">Ai điền phần nào?</summary>
        <ol className="mt-2 space-y-3">
          {AI_DIEN_PHAN_NAO.map((b) => (
            <li key={b.tieuDe}>
              <div className="font-bold text-base">{b.tieuDe}</div>
              <div className="text-[17px] leading-relaxed">{b.noiDung}</div>
            </li>
          ))}
        </ol>
      </details>
    </Overlay>
  );
};
