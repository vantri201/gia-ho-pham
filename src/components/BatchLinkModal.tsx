// Lệnh 013 bản 2 (mục 5.4): "Nối theo nhà" — chọn 1 ông bố, tích các con
// đang chưa nối, chọn mẹ, rồi mở màn hình So sánh để lưu một lần (cùng một
// đợt ghi trong nhật ký). Người có "Tên bố" khớp được tích sẵn.
import React, { useMemo, useState } from 'react';
import { Home, X } from 'lucide-react';
import type { Member } from '../types/genealogy';
import { PersonPicker } from './PersonPicker';
import { boDau, isUnlinked, PersonIndex, readTenBoMarker, removeTenBoMarker, tenDep } from '../utils/lineage';

interface Props {
  members: Member[];
  index: PersonIndex;
  /** Mở sẵn với ông bố này (vd bấm từ gợi ý). */
  initialFatherId?: string;
  onClose: () => void;
  onSubmit: (rows: Member[], label: string) => void;
}

export const BatchLinkModal: React.FC<Props> = ({ members, index, initialFatherId = '', onClose, onSubmit }) => {
  const [fatherId, setFatherId] = useState(initialFatherId);
  const [motherId, setMotherId] = useState<string>('auto');
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState('');
  const [onlySameDoi, setOnlySameDoi] = useState(true);
  const father = fatherId ? index.byId.get(fatherId) : undefined;

  const wives = useMemo(
    () =>
      father
        ? members
            .filter((m) => m.vai_tro === 'vo_dau' && m.id_chong === father.id)
            .sort((a, b) => a.thu_tu - b.thu_tu)
        : [],
    [father, members],
  );

  const candidates = useMemo(() => {
    if (!father) return [];
    const q = boDau(filter);
    return members
      .filter((m) => m.vai_tro !== 'vo_dau' && m.id !== father.id && isUnlinked(m, index.byId))
      .filter((m) => (onlySameDoi ? m.doi === father.doi + 1 || m.doi <= 1 : true))
      .filter((m) => !q || boDau(`${m.ho_ten} ${m.biet_danh ?? ''} ${readTenBoMarker(m.ghi_chu)}`).includes(q))
      .sort((a, b) => a.ho_ten.localeCompare(b.ho_ten, 'vi'));
  }, [father, members, index, filter, onlySameDoi]);

  // Tích sẵn người có "Tên bố" khớp tên ông bố vừa chọn.
  const [autoTickedFor, setAutoTickedFor] = useState('');
  if (father && autoTickedFor !== father.id) {
    const fname = boDau(father.ho_ten);
    const flast = fname.split(' ').pop() ?? '';
    const pre = new Set<string>();
    for (const m of candidates) {
      const tb = boDau(readTenBoMarker(m.ghi_chu));
      if (tb && (tb === fname || fname.endsWith(` ${tb}`) || (tb.split(' ').length === 1 && tb === flast))) pre.add(m.id);
    }
    setTicked(pre);
    setMotherId(wives.length === 1 ? wives[0].id : 'auto');
    setAutoTickedFor(father.id);
  }

  const toggle = (id: string) =>
    setTicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const submit = () => {
    if (!father || ticked.size === 0) return;
    const existingKids = members.filter((m) => m.vai_tro !== 'vo_dau' && m.id_bo === father.id);
    let order = existingKids.length > 0 ? Math.max(...existingKids.map((k) => k.thu_tu)) : 0;
    const chosen = members
      .filter((m) => ticked.has(m.id))
      .sort((a, b) => (a.nam_sinh || '9999').localeCompare(b.nam_sinh || '9999') || a.ho_ten.localeCompare(b.ho_ten, 'vi'));
    const rows: Member[] = chosen.map((m) => {
      order += 1;
      const id_me =
        motherId === 'auto' ? (wives.length === 1 ? wives[0].id : '') : motherId === 'none' ? '' : motherId;
      return {
        ...m,
        id_bo: father.id,
        id_chong: '',
        id_me,
        doi: father.doi + 1,
        thu_tu: order,
        ghi_chu: removeTenBoMarker(m.ghi_chu),
      };
    });
    onSubmit(rows, `🏠 Nối theo nhà: ${rows.length} người con vào ông ${tenDep(father)} (Đời ${father.doi + 1})`);
  };

  return (
    <div className="fixed inset-0 z-[150] bg-black/40 flex items-stretch sm:items-center justify-center" onClick={onClose}>
      <div
        className="bg-white w-full sm:max-w-2xl sm:rounded-2xl sm:max-h-[90vh] flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-stone-200">
          <h3 className="text-[18px] font-extrabold text-red-900 flex items-center gap-2">
            <Home className="w-5 h-5" /> Nối theo nhà
          </h3>
          <button type="button" onClick={onClose} className="p-2 rounded-lg hover:bg-stone-100 cursor-pointer" aria-label="Đóng">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-[15px]">
          <div>
            <div className="font-bold mb-1">Bước 1. Chọn ông bố</div>
            <PersonPicker index={index} value={fatherId} onChange={setFatherId} title="Chọn ông bố" vaiTro={['xuat_dinh']} />
          </div>

          {father ? (
            <>
              <div>
                <div className="font-bold mb-1">Bước 2. Mẹ của các con</div>
                <div className="flex flex-col gap-1">
                  {wives.length === 0 ? (
                    <p className="text-stone-600">Ông chưa có vợ trong gia phả — để trống mẹ, thêm sau.</p>
                  ) : (
                    <>
                      {wives.map((w) => (
                        <label key={w.id} className="flex items-center gap-2">
                          <input type="radio" checked={motherId === w.id} onChange={() => setMotherId(w.id)} />
                          Bà {tenDep(w)}
                        </label>
                      ))}
                      <label className="flex items-center gap-2">
                        <input type="radio" checked={motherId === 'none' || (motherId === 'auto' && wives.length > 1)} onChange={() => setMotherId('none')} />
                        Chưa rõ mẹ (để trống, chọn sau)
                      </label>
                    </>
                  )}
                </div>
              </div>

              <div>
                <div className="font-bold mb-1">Bước 3. Tích những người là con của ông {tenDep(father)}</div>
                <div className="flex flex-wrap gap-2 mb-2">
                  <input
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    placeholder="Lọc theo tên (không cần dấu)"
                    className="flex-1 min-w-[180px] rounded-lg border border-stone-300 px-3 py-1.5 text-[16px]"
                  />
                  <label className="flex items-center gap-1.5 text-[14px]">
                    <input type="checkbox" checked={onlySameDoi} onChange={(e) => setOnlySameDoi(e.target.checked)} />
                    Chỉ đời {father.doi + 1}
                  </label>
                </div>
                {candidates.length === 0 ? (
                  <p className="text-stone-600">Không còn ai chưa nối phù hợp.</p>
                ) : (
                  <div className="divide-y divide-stone-100 border border-stone-200 rounded-xl">
                    {candidates.map((m) => {
                      const tb = readTenBoMarker(m.ghi_chu);
                      return (
                        <label key={m.id} className="flex items-start gap-3 px-3 py-2.5 cursor-pointer hover:bg-amber-50">
                          <input type="checkbox" className="mt-1 w-5 h-5" checked={ticked.has(m.id)} onChange={() => toggle(m.id)} />
                          <span className="min-w-0">
                            <span className="font-bold">{tenDep(m)}</span>
                            {m.biet_danh ? <span className="text-stone-600"> ({m.biet_danh})</span> : null}
                            {m.nam_sinh ? <span className="text-stone-500"> · s. {m.nam_sinh}</span> : null}
                            <span className="text-stone-500"> · Đời {m.doi}</span>
                            {tb ? <span className="block text-[14px] text-amber-800">Tên bố đã ghi: {tb}</span> : null}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>
        <div className="px-4 py-3 border-t border-stone-200 flex items-center justify-between gap-2">
          <span className="text-[14px] text-stone-600">Đã chọn {ticked.size} người</span>
          <button
            type="button"
            disabled={!father || ticked.size === 0}
            onClick={submit}
            className="px-4 py-2 rounded-xl bg-red-800 hover:bg-red-900 disabled:opacity-40 text-white font-bold cursor-pointer"
          >
            Xem lại rồi lưu
          </button>
        </div>
      </div>
    </div>
  );
};
