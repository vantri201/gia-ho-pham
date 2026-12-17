import { HelpButton } from './HuongDan';
import { TRO_GIUP_THEO_O } from '../content/huongDan';
import React, { useEffect, useMemo, useState } from 'react';
import { Save, Trash2, X } from 'lucide-react';
import { CSV_COLUMNS, CsvColumnKey, FIELD_LABELS, Member, VAI_TRO_LABELS, isHiddenProfileField, isContactField, showsContactInfo, showsHusbandInfo } from '../types/genealogy';
import { applyHoTenUpper, identityChangeWarnings, isRootRoleGenderChange, kiemNam } from '../utils/genealogyRules';
import { OrderNumberInput } from './OrderNumberInput';
import { PersonPicker } from './PersonPicker';
import { buildPersonIndex, readTenBoMarker, removeTenBoMarker, safeMapLink, sameNameInDoi } from '../utils/lineage';

// Lệnh 013: tầng 1 = phần cần cho cây (luôn hiện); tầng 2 = thông tin thêm.
const TIER1_COLUMNS: CsvColumnKey[] = [
  'ho_ten', 'biet_danh', 'vai_tro', 'gioi_tinh', 'id_bo', 'id_chong', 'id_me', 'doi', 'thu_tu',
  'trang_thai', 'nam_sinh', 'ngay_mat', 'ngay_gio_am',
];
const TIER2_COLUMNS: CsvColumnKey[] = CSV_COLUMNS.filter(
  // Lệnh 025: bỏ 5 mục nghề nghiệp/học vị khỏi form (dữ liệu cũ giữ nguyên).
  (c) => c !== 'id' && !TIER1_COLUMNS.includes(c) && !isHiddenProfileField(c),
);
import { ChangeContextFields } from './ChangeContextFields';
import { canSaveWithChangeContext } from '../utils/changeLog';
import { newBlockingIssues } from '../utils/dataRules.mjs';
import { DataRuleGate, allBypassed, bypassNoteFromReasons } from './DataRuleGate';

interface AdminDirectEditModalProps {
  open: boolean;
  member: Member | null;
  allMembers: Member[];
  isNew?: boolean;
  editorName: string;
  onEditorNameChange: (name: string) => void;
  onSave: (
    updated: Member,
    label: string,
    ctx: { confirmedBy: string; changedBy: string },
  ) => Promise<void>;
  onDelete?: (
    memberId: string,
    ctx: { confirmedBy: string; changedBy: string },
  ) => Promise<void>;
  onClose: () => void;
  /** Lưu xong: quay về chi tiết đúng người vừa sửa + căn cây tới ô đó. */
  onSaved?: (member: Member) => void;
}

export const AdminDirectEditModal: React.FC<AdminDirectEditModalProps> = ({
  open,
  member,
  allMembers,
  isNew = false,
  editorName,
  onEditorNameChange,
  onSave,
  onDelete,
  onClose,
  onSaved,
}) => {
  const [draft, setDraft] = useState<Member | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmedBy, setConfirmedBy] = useState('');
  const [bypassReasons, setBypassReasons] = useState<Record<string, string>>({});
  const [identityConfirmed, setIdentityConfirmed] = useState(false);

  const personIndex = useMemo(() => buildPersonIndex(allMembers), [allMembers]);

  useEffect(() => {
    if (open && member) {
      setDraft({ ...member });
      setConfirmDelete(false);
      setConfirmedBy('');
      setBypassReasons({});
      setIdentityConfirmed(false);
    }
  }, [open, member]);

  if (!open || !draft) return null;

  // Ứng viên Mẹ: các vợ của bố hiện tại; nối theo mẹ thì chính mẹ con_gai đó.
  const draftFather = draft.id_bo ? allMembers.find((m) => m.id === draft.id_bo) : undefined;
  const motherCandidates =
    draftFather?.vai_tro === 'con_gai'
      ? [draftFather]
      : draftFather
        ? allMembers
            .filter((m) => m.vai_tro === 'vo_dau' && m.id_chong === draftFather.id)
            .sort((a, b) => a.thu_tu - b.thu_tu)
        : [];
  const currentMother =
    draft.id_me && !motherCandidates.some((m) => m.id === draft.id_me)
      ? allMembers.find((m) => m.id === draft.id_me)
      : undefined;

  // Mục 3: lỗi mức Chặn MỚI phát sinh từ bản sửa này khóa nút Lưu,
  // trừ khi Admin điền lý do bỏ qua từng trường hợp (ghi vào nhật ký).
  const proposedMembers = isNew
    ? [...allMembers, draft]
    : allMembers.map((m) => (m.id === draft.id ? draft : m));
  const gateIssues = newBlockingIssues(allMembers, proposedMembers);
  const gateOk = allBypassed(gateIssues, bypassReasons);
  const confirmedByWithBypass =
    gateIssues.length > 0
      ? `${bypassNoteFromReasons(gateIssues, bypassReasons)} ${confirmedBy.trim()}`
      : confirmedBy.trim();

  // Chốt chống nhầm danh tính: ghi thông tin vợ vào nhầm ô chồng (hoặc ngược lại).
  const identityWarnings =
    !isNew && member ? identityChangeWarnings(member, draft as unknown as Record<string, string | number>) : [];
  const rootBlocked =
    !isNew && member
      ? isRootRoleGenderChange(member, draft as unknown as Record<string, string | number>)
      : false;
  const identityOk = !rootBlocked && (identityWarnings.length === 0 || identityConfirmed);
  // Lệnh 028: Năm sinh / Năm mất chỉ nhận năm khi nhập mới hoặc sửa ô đó.
  const namLoi = (['nam_sinh', 'ngay_mat'] as const)
    .filter((col) => isNew || !member || String(draft[col] ?? '').trim() !== String(member[col] ?? '').trim())
    .map((col) => kiemNam(FIELD_LABELS[col], draft[col]))
    .find(Boolean) ?? '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.id.trim() || !draft.ho_ten.trim()) return;
    if (!canSaveWithChangeContext(editorName, confirmedBy) || !gateOk || !identityOk || namLoi) return;
    setSaving(true);
    try {
      const normalizedDraft = applyHoTenUpper(draft);
      await onSave(
        normalizedDraft,
        isNew ? `Thêm mới ${normalizedDraft.ho_ten}` : `Sửa trực tiếp ${normalizedDraft.ho_ten}`,
        { confirmedBy: confirmedByWithBypass, changedBy: editorName.trim() },
      );
      onClose();
      onSaved?.(normalizedDraft);
    } finally {
      setSaving(false);
    }
  };

  // Lệnh 013 (mục 4): form 2 tầng — phần chính luôn hiện, phần thêm thu gọn.
  const fieldHelp = (col: CsvColumnKey) => {
    const topic = TRO_GIUP_THEO_O[col];
    return topic ? <HelpButton topic={topic} className="ml-1" /> : null;
  };
  const renderField = (col: CsvColumnKey) => {
              // Lệnh 025: nhà chồng chỉ hiện khi đang là con gái.
              if (col === 'thong_tin_chong' && !showsHusbandInfo(draft)) return null;
              // Lệnh 025: SĐT, địa chỉ chỉ cho người còn sống.
              if (isContactField(col) && !showsContactInfo(draft)) return null;
              const label = FIELD_LABELS[col];
              const spanFull = col === 'ghi_chu' || col === 'dia_chi' || col === 'noi_an_tang';

              if (col === 'vai_tro') {
                return (
                  <div key={col}>
                    <label className="block font-bold text-stone-700 mb-1">{label}{fieldHelp(col)}</label>
                    <select
                      value={draft.vai_tro}
                      disabled={!isNew && member?.doi === 1}
                      title={!isNew && member?.doi === 1 ? 'Cụ Tổ đời 1: không đổi vai trò qua form sửa' : undefined}
                      onChange={(e) => {
                        const vt = e.target.value as Member['vai_tro'];
                        setDraft((prev) =>
                          prev
                            ? {
                                ...prev,
                                vai_tro: vt,
                                gioi_tinh: vt === 'xuat_dinh' ? 'Nam' : 'Nu',
                                id_bo: vt === 'vo_dau' ? '' : prev.id_bo,
                                id_chong: vt === 'vo_dau' ? prev.id_chong : '',
                                id_me: vt === 'vo_dau' ? '' : prev.id_me,
                              }
                            : prev
                        );
                      }}
                      className="w-full px-2.5 py-1.5 border border-stone-300 rounded-lg bg-white font-semibold"
                    >
                      <option value="xuat_dinh">xuat_dinh (Đỏ - Đàn ông suất đinh)</option>
                      <option value="vo_dau">vo_dau (Đen - Vợ / Con dâu)</option>
                      <option value="con_gai">con_gai (Xanh - Con gái)</option>
                    </select>
                  </div>
                );
              }

              if (col === 'gioi_tinh') {
                return (
                  <div key={col}>
                    <label className="block font-bold text-stone-700 mb-1">{label}{fieldHelp(col)}</label>
                    <select
                      value={draft.gioi_tinh}
                      disabled={!isNew && member?.doi === 1}
                      title={!isNew && member?.doi === 1 ? 'Cụ Tổ đời 1: không đổi giới tính qua form sửa' : undefined}
                      onChange={(e) =>
                        setDraft((prev) =>
                          prev ? { ...prev, gioi_tinh: e.target.value as Member['gioi_tinh'] } : prev
                        )
                      }
                      className="w-full px-2.5 py-1.5 border border-stone-300 rounded-lg bg-white font-semibold"
                    >
                      <option value="Nam">Nam</option>
                      <option value="Nu">Nữ (Nu)</option>
                    </select>
                  </div>
                );
              }

              if (col === 'trang_thai') {
                return (
                  <div key={col}>
                    <label className="block font-bold text-stone-700 mb-1">{label}{fieldHelp(col)}</label>
                    <select
                      value={draft.trang_thai}
                      onChange={(e) =>
                        setDraft((prev) =>
                          prev
                            ? {
                                ...prev,
                                // Có ngày giỗ thì khóa Đã mất.
                                trang_thai: (String(prev.ngay_gio_am ?? '').trim()
                                  ? 'da_mat'
                                  : e.target.value) as Member['trang_thai'],
                              }
                            : prev
                        )
                      }
                      className="w-full px-2.5 py-1.5 border border-stone-300 rounded-lg bg-white font-semibold"
                    >
                      <option value="con_song">con_song (Còn sống)</option>
                      <option value="da_mat">da_mat (Đã mất)</option>
                    </select>
                  </div>
                );
              }

              if (col === 'id_me') {
                return (
                  <div key={col}>
                    <label className="block font-bold text-stone-700 mb-1">{label}{fieldHelp(col)}</label>
                    <select
                      value={draft.id_me}
                      disabled={draft.vai_tro === 'vo_dau'}
                      onChange={(e) =>
                        setDraft((prev) => (prev ? { ...prev, id_me: e.target.value } : prev))
                      }
                      className="w-full px-2.5 py-1.5 border border-stone-300 rounded-lg bg-white disabled:bg-stone-100 disabled:text-stone-400"
                    >
                      <option value="">-- Chưa rõ / chưa gán mẹ --</option>
                      {currentMother && (
                        <option value={currentMother.id}>
                          {currentMother.ho_ten} — hiện tại, không phải vợ của bố
                        </option>
                      )}
                      {motherCandidates.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.ho_ten}{c.nam_sinh ? ` • sinh ${c.nam_sinh}` : ''}
                        </option>
                      ))}
                    </select>
                    <p className="mt-1 text-stone-500">
                      {draft.vai_tro === 'vo_dau'
                        ? 'Vợ/con dâu không ghi mẹ (để trống).'
                        : motherCandidates.length === 0
                          ? 'Bố chưa có vợ trong dữ liệu nên chưa chọn được mẹ.'
                          : 'Chọn trong các vợ của bố; bố nhiều vợ cần chọn đúng mẹ.'}
                    </p>
                  </div>
                );
              }

              if (col === 'id_bo' || col === 'id_chong') {
                const onPick = (chosenId: string) => {
                  const refMember = allMembers.find((m) => m.id === chosenId);
                  setDraft((prev) => {
                    if (!prev) return prev;
                    const next = { ...prev, [col]: chosenId };
                    if (refMember) {
                      next.doi = col === 'id_bo' ? refMember.doi + 1 : refMember.doi;
                    }
                    if (col === 'id_bo' && prev.vai_tro !== 'vo_dau') {
                      // Đổi bố thì gán lại mẹ: nối theo mẹ -> chính mẹ;
                      // bố đúng 1 vợ -> vợ đó; nhiều vợ/chưa có vợ -> trống
                      // (trừ khi mẹ hiện tại vẫn là vợ của bố mới).
                      if (refMember?.vai_tro === 'con_gai') {
                        next.id_me = refMember.id;
                      } else if (refMember) {
                        const wives = allMembers.filter(
                          (m) => m.vai_tro === 'vo_dau' && m.id_chong === refMember.id,
                        );
                        next.id_me =
                          wives.length === 1
                            ? wives[0].id
                            : wives.some((w) => w.id === prev.id_me)
                              ? prev.id_me
                              : '';
                      } else {
                        next.id_me = '';
                      }
                      // Lệnh 013: đã nối bố thì bỏ "Tên bố (chưa nối)" tạm.
                      if (refMember) next.ghi_chu = removeTenBoMarker(prev.ghi_chu);
                    }
                    return next;
                  });
                };
                const disabledPick = col === 'id_bo' ? draft.vai_tro === 'vo_dau' : draft.vai_tro !== 'vo_dau';
                return (
                  <div key={col} className="sm:col-span-3">
                    <label className="block font-bold text-stone-700 mb-1">
                      {col === 'id_bo' ? 'Bố (con ông nào?)' : 'Chồng (vợ của ông nào?)'}
                    </label>
                    <PersonPicker
                      index={personIndex}
                      value={draft[col]}
                      onChange={onPick}
                      title={col === 'id_bo' ? `Chọn bố cho ${draft.ho_ten || 'người này'}` : `Chọn chồng cho ${draft.ho_ten || 'người này'}`}
                      placeholder={disabledPick ? 'Không dùng cho vai trò này' : '-- Chưa nối / Trống --'}
                      vaiTro={col === 'id_bo' ? ['xuat_dinh', 'con_gai'] : ['xuat_dinh']}
                      defaultDoi={col === 'id_bo' ? (draft.doi > 1 ? draft.doi - 1 : null) : draft.doi || null}
                      excludeIds={new Set([draft.id])}
                      disabled={disabledPick && !draft[col]}
                    />
                    {col === 'id_bo' && tenBoTam && !draft.id_bo ? (
                      <p className="mt-1 text-amber-800">Tên bố đã ghi tạm: {tenBoTam} — chọn đúng ông trong danh sách để nối.</p>
                    ) : null}
                  </div>
                );
              }

              if (col === 'link_ban_do') {
                const bad = draft.link_ban_do.trim() !== '' && !safeMapLink(draft.link_ban_do);
                return (
                  <div key={col} className="sm:col-span-3">
                    <label className="block font-bold text-stone-700 mb-1">{label}{fieldHelp(col)}</label>
                    <input
                      type="url"
                      inputMode="url"
                      value={draft.link_ban_do}
                      placeholder="https://maps.app.goo.gl/... (dán link chia sẻ vị trí mộ)"
                      onChange={(e) => setDraft((prev) => (prev ? { ...prev, link_ban_do: e.target.value } : prev))}
                      className={`w-full px-2.5 py-1.5 border rounded-lg bg-white ${bad ? 'border-rose-500' : 'border-stone-300'}`}
                    />
                    {bad ? <p className="mt-1 text-rose-700">Chỉ nhận link bắt đầu bằng https:// — link khác sẽ không được lưu.</p> : null}
                  </div>
                );
              }

              if (col === 'doi' || col === 'thu_tu') {
                return (
                  <div key={col}>
                    <label className="block font-bold text-stone-700 mb-1">{label}{fieldHelp(col)}</label>
                    <OrderNumberInput
                      value={Number(draft[col]) || 1}
                      ariaLabel={label}
                      onCommit={(next) => setDraft((prev) => (prev ? { ...prev, [col]: next } : prev))}
                      className="w-full px-2.5 py-1.5 border border-stone-300 rounded-lg bg-white"
                    />
                  </div>
                );
              }

              if (col === 'chua_xac_minh') {
                return (
                  <div key={col} className="sm:col-span-3">
                    <label className="flex items-center gap-2 font-bold text-stone-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.chua_xac_minh === true}
                        onChange={(e) =>
                          setDraft((prev) =>
                            prev ? { ...prev, chua_xac_minh: e.target.checked } : prev
                          )
                        }
                        className="w-4 h-4 accent-amber-700 cursor-pointer"
                      />
                      {label}{fieldHelp(col)}
                      <span className="font-normal text-stone-500">
                        — tick khi thông tin người này còn cần các cụ xác nhận (đời 1–3 mặc định tick sẵn)
                      </span>
                    </label>
                  </div>
                );
              }

              return (
                <div key={col} className={spanFull ? 'sm:col-span-3' : ''}>
                  <label className="block font-bold text-stone-700 mb-1">{label}{fieldHelp(col)}</label>
                  <input
                    type="text"
                    value={String(draft[col] ?? '')}
                    onChange={(e) =>
                      setDraft((prev) =>
                        prev
                          ? {
                              ...prev,
                              [col]: e.target.value,
                              // Điền ngày giỗ → trạng thái tự chuyển Đã mất.
                              ...(col === 'ngay_gio_am' && e.target.value.trim()
                                ? { trang_thai: 'da_mat' as Member['trang_thai'] }
                                : {}),
                            }
                          : prev
                      )
                    }
                    className="w-full px-2.5 py-1.5 border rounded-lg bg-white border-stone-300"
                  />
                </div>
              );
  };

  const tenBoTam = readTenBoMarker(draft.ghi_chu);
  const sameName = sameNameInDoi(allMembers, draft.ho_ten, draft.doi, draft.id);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-5 backdrop-blur-[1px]">
      <div className="bg-[#fdfaf3] w-full max-w-3xl max-h-[92vh] rounded-2xl shadow-2xl border border-amber-900/20 flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 bg-gradient-to-r from-stone-900 to-red-900 text-white flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold">
              {isNew ? '➕ Thêm Thành Viên Mới (Admin)' : `🛠️ Admin Sửa Trực Tiếp: ${draft.ho_ten}`}
            </h2>
            <p className="text-xs text-amber-200/90">
              Chỉnh sửa toàn bộ 26 cột chuẩn CSV • Hỗ trợ nút Hoàn tác (Undo)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full bg-white/15 hover:bg-white/25 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {!isNew && member && (
            <div className="p-3.5 rounded-xl bg-red-900 text-white">
              <div className="text-[11px] font-bold uppercase tracking-wider text-red-200">
                Đang sửa hồ sơ của
              </div>
              <div className="text-lg font-extrabold leading-tight">{member.ho_ten}</div>
              <div className="text-xs text-red-100">
                Đời {member.doi} • {VAI_TRO_LABELS[member.vai_tro]}
                {member.nam_sinh ? ` • Sinh ${member.nam_sinh}` : ''}
                {member.ngay_gio_am ? ` • Giỗ ${member.ngay_gio_am}` : ''}
              </div>
              <div className="text-[11px] text-red-200 mt-1">
                Kiểm tra đúng người này trước khi sửa — chồng và vợ nằm chung một ô trên cây.
                {member.doi === 1
                  ? ' Cụ Tổ đời 1: vai trò và giới tính bị khóa, không đổi được qua form này.'
                  : ''}
              </div>
            </div>
          )}
          <ChangeContextFields
            editorName={editorName}
            onEditorNameChange={onEditorNameChange}
            confirmedBy={confirmedBy}
            onConfirmedByChange={setConfirmedBy}
          />
          <DataRuleGate
            issues={gateIssues}
            reasons={bypassReasons}
            onReasonsChange={setBypassReasons}
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {TIER1_COLUMNS.map((col) => renderField(col))}
          </div>
          {sameName.length > 0 ? (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-[13px] text-amber-900">
              <b>Đời {draft.doi} đã có {sameName.length} người cùng tên.</b> Kiểm tra có phải nhập trùng không:
              <ul className="list-disc ml-5 mt-1">
                {sameName.map((m) => (
                  <li key={m.id}>
                    {personIndex.infos.get(m.id)?.lineage}
                    {m.nam_sinh ? ` · s. ${m.nam_sinh}` : ''}
                  </li>
                ))}
              </ul>
              Nếu là 2 người khác nhau, điền thêm biệt danh hoặc năm sinh để con cháu dễ phân biệt.
            </div>
          ) : null}
          <details className="rounded-xl border border-stone-200 bg-white/60 p-3">
            <summary className="font-bold text-stone-800 cursor-pointer text-[13px]">
              Thông tin thêm (nghề nghiệp, học vị, liên hệ, nơi an táng, ghi chú…)
            </summary>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-3">
              {TIER2_COLUMNS.map((col) => renderField(col))}
            </div>
          </details>

          {rootBlocked && member && (
            <div className="p-3.5 rounded-xl bg-red-50 border-2 border-red-600 text-red-900 font-bold text-sm">
              ⛔ Chặn lưu: không được đổi vai trò/giới tính của Cụ Tổ đời 1 ({member.ho_ten}). Nếu đang
              muốn sửa cho vợ của Cụ Tổ, hãy đóng form này và chọn đúng dòng tên của bà trong ô gia đình.
            </div>
          )}
          {!rootBlocked && identityWarnings.length > 0 && member && (
            <div className="p-3.5 rounded-xl bg-amber-50 border-2 border-amber-500 text-amber-950 space-y-2">
              <div className="font-extrabold text-sm">
                ⚠️ Cảnh báo đổi danh tính — có chắc đang sửa đúng người?
              </div>
              <ul className="list-disc pl-5 text-sm font-semibold">
                {identityWarnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
              <p className="text-xs">
                Đổi tên kèm năm sinh/giỗ, hoặc đổi vai trò/giới tính, thường là dấu hiệu ghi thông tin
                của vợ/chồng vào nhầm ô của người kia. Nếu đúng là sửa cho {member.ho_ten} (Đời{' '}
                {member.doi}) thì tick xác nhận bên dưới.
              </p>
              <label className="flex items-start gap-2.5 min-h-[44px] cursor-pointer font-bold text-sm">
                <input
                  type="checkbox"
                  checked={identityConfirmed}
                  onChange={(e) => setIdentityConfirmed(e.target.checked)}
                  className="w-6 h-6 mt-0.5 accent-red-800 cursor-pointer shrink-0"
                />
                Tôi xác nhận đây là thay đổi đúng cho {member.ho_ten}
              </label>
            </div>
          )}

          <div className="pt-3 border-t border-stone-200 flex flex-wrap items-center justify-between gap-2">
            {!isNew && onDelete ? (
              confirmDelete ? (
                <div className="flex items-center gap-2">
                  <span className="text-rose-800 font-bold">Xác nhận xóa thẻ này?</span>
                  <button
                    type="button"
                    disabled={!canSaveWithChangeContext(editorName, confirmedBy)}
                    title={
                      canSaveWithChangeContext(editorName, confirmedBy)
                        ? undefined
                        : 'Cần điền "Bạn là ai" và "Người xác nhận / nguồn" để ghi nhật ký xóa'
                    }
                    onClick={async () => {
                      await onDelete(draft.id, {
                        confirmedBy: confirmedBy.trim(),
                        changedBy: editorName.trim(),
                      });
                      onClose();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-rose-700 text-white font-bold disabled:opacity-40 cursor-pointer"
                  >
                    Xóa ngay
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-2.5 py-1.5 rounded-lg border border-stone-300 cursor-pointer"
                  >
                    Hủy
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="px-3 py-1.5 rounded-xl border border-rose-300 text-rose-800 hover:bg-rose-50 font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Xóa thẻ
                </button>
              )
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              {namLoi ? <span className="text-sm text-rose-700 font-semibold max-w-xs">{namLoi}</span> : null}
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-stone-300 font-semibold text-stone-700 hover:bg-stone-100 cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={
                  saving || !canSaveWithChangeContext(editorName, confirmedBy) || !gateOk || !identityOk || Boolean(namLoi)
                }
                title={
                  canSaveWithChangeContext(editorName, confirmedBy)
                    ? undefined
                    : 'Cần điền "Bạn là ai" và "Người xác nhận / nguồn" để ghi nhật ký sửa'
                }
                className="px-4 py-2 rounded-xl bg-red-800 hover:bg-red-900 disabled:opacity-40 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
