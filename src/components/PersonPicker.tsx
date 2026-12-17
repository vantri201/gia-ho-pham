// Lệnh 013 bản 2: ô chọn người theo dòng dõi, thay cho <select> "[Đời N] Tên".
// Mỗi dòng 2 tầng: tên (+ biệt danh, năm sinh) / "con ông X, cháu ông Y — chi".
// Tìm không dấu theo tên, biệt danh, tên bố, tên ông. Lọc theo chi, đời.
// Mở thành khung toàn màn hình trên điện thoại (375px dùng được).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { Member } from '../types/genealogy';
import { PersonIndex, PersonInfo, searchPeople, tenDep } from '../utils/lineage';

export interface PersonPickerProps {
  index: PersonIndex;
  value: string;
  onChange: (id: string) => void;
  /** Tiêu đề khung chọn, vd "Chọn bố". */
  title: string;
  placeholder?: string;
  vaiTro?: Member['vai_tro'][];
  /** Đời gợi ý khi mở (vd đời của con - 1). null = mọi đời. */
  defaultDoi?: number | null;
  excludeIds?: Set<string>;
  allowClear?: boolean;
  disabled?: boolean;
  /** Nút gọn (dùng trong bảng). */
  compact?: boolean;
  className?: string;
}

export const PersonRow: React.FC<{ info: PersonInfo; active?: boolean }> = ({ info, active }) => {
  const m = info.member;
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1.5 flex-wrap">
        <span className={`font-bold text-[16px] ${active ? 'text-red-900' : 'text-stone-900'}`}>{tenDep(m)}</span>
        {m.biet_danh ? <span className="text-[14px] text-stone-600">({m.biet_danh})</span> : null}
        {m.nam_sinh ? <span className="text-[13px] text-stone-500">s. {m.nam_sinh}</span> : null}
        <span className="text-[12px] px-1.5 rounded bg-stone-100 text-stone-600">Đời {m.doi}</span>
        {info.trungTen ? (
          <span className="text-[12px] px-1.5 rounded bg-amber-100 text-amber-800 font-semibold">trùng tên</span>
        ) : null}
      </div>
      <div className="text-[14px] text-stone-600 leading-snug">
        {info.lineage} <span className="text-stone-400">— {info.chiLabel}</span>
      </div>
    </div>
  );
};

export const PersonPicker: React.FC<PersonPickerProps> = ({
  index,
  value,
  onChange,
  title,
  placeholder = 'Bấm để chọn',
  vaiTro,
  defaultDoi = null,
  excludeIds,
  allowClear = true,
  disabled,
  compact,
  className,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [chiId, setChiId] = useState('');
  const [doi, setDoi] = useState<number | null>(defaultDoi);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setChiId('');
      setDoi(defaultDoi);
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open, defaultDoi]);

  const current = value ? index.infos.get(value) : undefined;
  const doiOptions = useMemo(
    () => [...new Set([...index.byId.values()].map((m) => m.doi))].sort((a, b) => a - b),
    [index],
  );
  const result = useMemo(
    () => (open ? searchPeople(index, { query, chiId, doi, vaiTro, excludeIds, limit: 30 }) : { items: [], total: 0 }),
    [open, index, query, chiId, doi, vaiTro, excludeIds],
  );

  const pick = (id: string) => {
    onChange(id);
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className={
          className ??
          `w-full text-left rounded-lg border border-stone-300 bg-white hover:border-red-700 disabled:opacity-50 cursor-pointer ${
            compact ? 'px-2 py-1 text-xs' : 'px-3 py-2'
          }`
        }
        title={current ? `${tenDep(current.member)} — ${current.lineage}` : placeholder}
      >
        {current ? (
          compact ? (
            <span className="block truncate">
              <b>{tenDep(current.member)}</b> <span className="text-stone-500">· {current.lineage}</span>
            </span>
          ) : (
            <PersonRow info={current} />
          )
        ) : value ? (
          <span className="text-red-700">Mã {value} không còn trong danh sách</span>
        ) : (
          <span className={`text-stone-500 ${compact ? '' : 'text-[15px]'}`}>{placeholder}</span>
        )}
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-[200] bg-black/40 flex items-stretch sm:items-center justify-center"
          onClick={() => setOpen(false)}
        >
          <div
            className="bg-white w-full sm:max-w-xl sm:rounded-2xl sm:max-h-[85vh] flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label={title}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-stone-200">
              <h3 className="text-[18px] font-extrabold text-red-900">{title}</h3>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-2 rounded-lg hover:bg-stone-100 cursor-pointer"
                aria-label="Đóng"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-4 py-3 space-y-2 border-b border-stone-100">
              <label className="flex items-center gap-2 rounded-xl border border-stone-300 px-3 py-2 focus-within:border-red-700">
                <Search className="w-5 h-5 text-stone-400 shrink-0" />
                <input
                  ref={inputRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Gõ tên, tên bố hoặc tên ông (không cần dấu)"
                  className="flex-1 min-w-0 outline-none text-[16px]"
                />
              </label>
              <div className="flex gap-2">
                <select
                  value={chiId}
                  onChange={(e) => setChiId(e.target.value)}
                  className="flex-1 min-w-0 rounded-lg border border-stone-300 px-2 py-1.5 text-[15px] bg-white"
                >
                  <option value="">Mọi chi</option>
                  {index.chiHeads.map((h) => (
                    <option key={h.id} value={h.id}>
                      Chi {tenDep(h)}
                    </option>
                  ))}
                </select>
                <select
                  value={doi ?? ''}
                  onChange={(e) => setDoi(e.target.value === '' ? null : Number(e.target.value))}
                  className="w-32 rounded-lg border border-stone-300 px-2 py-1.5 text-[15px] bg-white"
                >
                  <option value="">Mọi đời</option>
                  {doiOptions.map((d) => (
                    <option key={d} value={d}>
                      Đời {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-stone-100">
              {allowClear && value ? (
                <button
                  type="button"
                  onClick={() => pick('')}
                  className="w-full text-left px-4 py-3 text-[15px] text-stone-600 hover:bg-stone-50 cursor-pointer"
                >
                  Bỏ chọn (để trống)
                </button>
              ) : null}
              {result.items.map((info) => (
                <button
                  key={info.member.id}
                  type="button"
                  onClick={() => pick(info.member.id)}
                  className={`w-full text-left px-4 py-2.5 hover:bg-amber-50 cursor-pointer ${
                    info.member.id === value ? 'bg-amber-50' : ''
                  }`}
                >
                  <PersonRow info={info} active={info.member.id === value} />
                </button>
              ))}
              {result.items.length === 0 ? (
                <p className="px-4 py-6 text-[15px] text-stone-500">
                  Không thấy ai khớp. Thử bỏ lọc đời hoặc chi, hoặc gõ tên bố của người cần tìm.
                </p>
              ) : null}
              {result.total > result.items.length ? (
                <p className="px-4 py-3 text-[14px] text-stone-500">
                  Còn {result.total - result.items.length} người nữa — gõ thêm tên hoặc chọn chi để thu hẹp.
                </p>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
};
