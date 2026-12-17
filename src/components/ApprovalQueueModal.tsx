import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  KeyRound,
  Lock,
  Trash2,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import {
  AppSettings,
  CsvColumnKey,
  FIELD_LABELS,
  Member,
  MemberMedia,
  PendingRequest,
  REQUEST_TYPE_LABELS,
} from '../types/genealogy';
import { disputesForMember } from '../utils/confirmation';
import type { DoiMatKhauTarget } from '../utils/matKhau';
import { DoiMatKhauForm } from './DoiMatKhauForm';

interface ApprovalQueueModalProps {
  open: boolean;
  members: Member[];
  requests: PendingRequest[];
  settings: AppSettings;
  /** Lệnh 031: ảnh mộ / ảnh đại diện Thành viên đề xuất xóa, chờ Admin duyệt. */
  anhChoXoa?: MemberMedia[];
  onDuyetXoaAnh?: (item: MemberMedia) => Promise<void>;
  onGiuAnh?: (item: MemberMedia) => Promise<void>;
  onApprove: (
    req: PendingRequest,
    conflictResolutions: Record<string, 'keep_current' | 'use_new'>,
    opts?: { disputeReason?: string },
  ) => Promise<void>;
  onReject: (req: PendingRequest) => Promise<void>;
  /** Lệnh 024: đổi mật khẩu Admin hoặc Thành viên, phải kèm mật khẩu Admin hiện tại. */
  onChangePassword: (target: DoiMatKhauTarget, currentAdminPassword: string, newPassword: string) => Promise<void>;
  /** Bản Nâng cấp: cài đặt nhắc giỗ qua email. */
  onUpdateReminderSettings?: (email: string, daysBefore: number, printText?: { ten_ho: string; cau_doi_trai: string; cau_doi_phai: string }) => Promise<void>;
  /** 16/12/2026: nút Đổi mật khẩu riêng của Admin mở thẳng tab PASSWORDS. */
  initialTab?: 'PENDING' | 'HISTORY' | 'PASSWORDS';
  onClose: () => void;
}

export const ApprovalQueueModal: React.FC<ApprovalQueueModalProps> = ({
  open,
  members,
  requests,
  settings,
  anhChoXoa = [],
  onDuyetXoaAnh,
  onGiuAnh,
  onApprove,
  onReject,
  onChangePassword,
  onUpdateReminderSettings,
  initialTab = 'PENDING',
  onClose,
}) => {
  const [tab, setTab] = useState<'PENDING' | 'HISTORY' | 'PASSWORDS'>('PENDING');
  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);
  // Map of req_id -> { field -> 'keep_current' | 'use_new' }
  const [resolutions, setResolutions] = useState<
    Record<string, Record<string, 'keep_current' | 'use_new'>>
  >({});
  const [processingId, setProcessingId] = useState<string | null>(null);
  // Mục 4 tranh chấp: Admin chọn giá trị thắng + ghi lý do phân xử.
  const [disputeReasons, setDisputeReasons] = useState<Record<string, string>>({});
  const [disputeChoices, setDisputeChoices] = useState<Record<string, string>>({});
  const [approveError, setApproveError] = useState('');
  // Ô tranh chấp / lý do / thẻ đề xuất đang được chỉ tới khi bấm nút duyệt
  // còn mờ (chưa đủ điều kiện): cuộn tới đó + viền sáng để Admin thấy ngay.
  const [disputeHighlight, setDisputeHighlight] = useState('');

  const scrollToDisputeTarget = (elementId: string, highlightKey: string) => {
    setDisputeHighlight(highlightKey);
    const el = document.getElementById(elementId);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (el instanceof HTMLTextAreaElement) {
      window.setTimeout(() => el.focus({ preventScroll: true }), 350);
    }
  };

  // Password form state
  // Nhắc giỗ qua email (bản Nâng cấp)
  const [reminderEmail, setReminderEmail] = useState(settings.reminder_email ?? '');
  const [reminderDays, setReminderDays] = useState(settings.reminder_days_before ?? 3);
  const [reminderMsg, setReminderMsg] = useState('');
  const [tenHo, setTenHo] = useState(settings.ten_ho ?? '');
  const [cauDoiTrai, setCauDoiTrai] = useState(settings.cau_doi_trai ?? '');
  const [cauDoiPhai, setCauDoiPhai] = useState(settings.cau_doi_phai ?? '');

  const byId = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

  // FIFO sort: oldest `ts` first -> newest last
  const pendingList = useMemo(
    () => requests.filter((r) => r.status === 'PENDING').sort((a, b) => a.ts - b.ts),
    [requests]
  );

  const historyList = useMemo(
    () => requests.filter((r) => r.status !== 'PENDING').sort((a, b) => b.ts - a.ts),
    [requests]
  );

  // Sequential Lock per target_id: find the earliest PENDING req_id for each target_id
  const firstPendingIdByTarget = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of pendingList) {
      if (!map.has(r.target_id)) {
        map.set(r.target_id, r.req_id);
      }
    }
    return map;
  }, [pendingList]);

  if (!open) return null;

  const setFieldResolution = (
    reqId: string,
    field: string,
    choice: 'keep_current' | 'use_new'
  ) => {
    setResolutions((prev) => ({
      ...prev,
      [reqId]: {
        ...(prev[reqId] ?? {}),
        [field]: choice,
      },
    }));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6 backdrop-blur-[1px]">
      <div className="bg-[#fdfaf3] w-full max-w-4xl max-h-[92vh] rounded-2xl shadow-2xl border border-amber-900/20 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-red-950 via-red-900 to-stone-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-6 h-6 text-amber-300" />
            <div>
              <h2 className="text-base sm:text-lg font-bold">
                Quản Trị Phê Duyệt Hàng Chờ FIFO & Bảo Mật
              </h2>
              <p className="text-xs text-amber-100/85">
                Cơ chế FIFO • Khóa thứ tự cùng đối tượng • Field-Level Delta Merge • Phát hiện xung đột
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/15 hover:bg-white/25 cursor-pointer touch-manipulation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 py-2.5 bg-white border-b border-stone-200 flex flex-wrap gap-2 text-xs">
          <button
            type="button"
            onClick={() => setTab('PENDING')}
            className={`px-3.5 py-2.5 min-h-[44px] rounded-lg font-bold transition cursor-pointer touch-manipulation ${
              tab === 'PENDING'
                ? 'bg-red-800 text-white'
                : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            ⏳ Chờ phê duyệt ({pendingList.length + anhChoXoa.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('HISTORY')}
            className={`px-3.5 py-2.5 min-h-[44px] rounded-lg font-bold transition cursor-pointer touch-manipulation ${
              tab === 'HISTORY'
                ? 'bg-red-800 text-white'
                : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            📜 Lịch sử đã xử lý ({historyList.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setReminderEmail(settings.reminder_email ?? '');
              setReminderDays(settings.reminder_days_before ?? 3);
              setTab('PASSWORDS');
            }}
            className={`px-3.5 py-2.5 min-h-[44px] rounded-lg font-bold inline-flex items-center gap-1.5 transition cursor-pointer touch-manipulation ${
              tab === 'PASSWORDS'
                ? 'bg-amber-700 text-white'
                : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" /> Đổi mật khẩu
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto overscroll-contain touch-pan-y [-webkit-overflow-scrolling:touch] p-4 sm:p-5 space-y-4">
          {tab === 'PENDING' && (
            <>
              {approveError && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
                  {approveError}
                </div>
              )}
              {anhChoXoa.length > 0 && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2" data-anh-cho-xoa="true">
                  <div className="font-bold text-sm text-amber-950 flex items-center gap-1.5">
                    <Trash2 className="w-4 h-4" /> Ảnh chờ duyệt xóa ({anhChoXoa.length})
                  </div>
                  {anhChoXoa.map((item) => {
                    const nguoi = byId.get(item.member_id);
                    const loai = item.kind === 'avatar' ? 'Ảnh đại diện' : item.caption || 'Ảnh mộ';
                    const busy = processingId === `xoa-${item.id}`;
                    const lam = async (fn?: (it: MemberMedia) => Promise<void>) => {
                      if (!fn) return;
                      setProcessingId(`xoa-${item.id}`);
                      setApproveError('');
                      try {
                        await fn(item);
                      } catch (err) {
                        setApproveError(err instanceof Error ? err.message : String(err));
                      } finally {
                        setProcessingId(null);
                      }
                    };
                    return (
                      <div key={item.id} className="flex items-center gap-3 rounded-lg bg-white border border-amber-200 p-2">
                        <a href={item.url} target="_blank" rel="noopener noreferrer" className="shrink-0" title="Xem ảnh lớn">
                          <img src={item.url} alt={loai} className="w-16 h-16 object-cover rounded-md border border-stone-300" />
                        </a>
                        <div className="min-w-0 flex-1 text-xs text-stone-700">
                          <div className="font-bold text-stone-900 text-sm truncate">{loai} — {nguoi?.ho_ten ?? 'Không rõ người'}</div>
                          <div>
                            Đề xuất bởi {item.xoa_de_xuat_boi}
                            {item.xoa_de_xuat_luc ? ` lúc ${new Date(item.xoa_de_xuat_luc).toLocaleString('vi-VN')}` : ''}
                          </div>
                        </div>
                        <div className="flex flex-col gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => lam(onDuyetXoaAnh)}
                            className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                          >
                            Duyệt xóa
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => lam(onGiuAnh)}
                            className="px-3 py-1.5 rounded-lg border border-stone-300 bg-white hover:bg-stone-100 disabled:opacity-50 text-xs font-bold cursor-pointer"
                          >
                            Giữ ảnh
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              {pendingList.length === 0 ? (
                anhChoXoa.length > 0 ? null : (
                  <div className="text-center py-14 text-stone-500 text-sm">
                    Hiện không có đề xuất nào đang chờ phê duyệt.
                  </div>
                )
              ) : (
                pendingList.map((req, index) => {
                  const target = byId.get(req.target_id);
                  const isCreateNew = req.changes._action?.new === 'CREATE_MEMBER' || !target;
                  const firstReqIdForTarget = firstPendingIdByTarget.get(req.target_id);
                  const isLockedByEarlierSameTarget =
                    firstReqIdForTarget !== undefined && firstReqIdForTarget !== req.req_id;

                  const entries = Object.entries(req.changes).filter(([k]) => k !== '_action');
                  const reqResolutions = resolutions[req.req_id] ?? {};
                  const disputeCells = disputesForMember(pendingList, req.target_id);
                  const isDisputed = disputeCells.length > 0;
                  const disputeReason = disputeReasons[req.target_id] ?? '';
                  // Giá trị thắng Admin đã chọn cho từng ô tranh chấp; duyệt
                  // đề xuất này chỉ hợp lệ nếu chọn ĐỦ mọi ô tranh chấp,
                  // giá trị đã chọn đều thuộc đề xuất này (không trộn giá
                  // trị của 2 đề xuất), và đã ghi lý do phân xử.
                  const fieldLabel = (f: string) => FIELD_LABELS[f as CsvColumnKey] || f;
                  const missingDisputeCells = disputeCells.filter(
                    (cell) => disputeChoices[`${req.target_id}|${cell.field}`] === undefined,
                  );
                  const mismatchDisputeCells = disputeCells.filter((cell) => {
                    const chosen = disputeChoices[`${req.target_id}|${cell.field}`];
                    if (chosen === undefined) return false;
                    const delta = req.changes[cell.field];
                    const reqValue = delta ? String(delta.new ?? '').trim() : null;
                    return reqValue !== chosen;
                  });
                  const disputeChoiceMismatch = mismatchDisputeCells.length > 0;
                  const missingDisputeReason = isDisputed && !disputeReason.trim();
                  const disputeBlocked =
                    isDisputed &&
                    (missingDisputeCells.length > 0 || disputeChoiceMismatch || missingDisputeReason);

                  return (
                    <div
                      key={req.req_id}
                      id={`approval-req-${req.req_id}`}
                      className={`rounded-xl border-2 bg-white shadow-2xs overflow-hidden ${
                        isLockedByEarlierSameTarget ? 'border-stone-300 opacity-85' : 'border-red-200'
                      } ${disputeHighlight === `req|${req.req_id}` ? 'ring-4 ring-amber-400' : ''}`}
                    >
                      {/* Request Header */}
                      <div className="px-4 py-3 bg-stone-50 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 rounded bg-red-900 text-white font-bold">
                              FIFO #{index + 1}
                            </span>
                            <span className="font-bold text-stone-900 text-sm">
                              {isCreateNew
                                ? `[Thêm mới] ${req.changes.ho_ten?.new || 'Người mới'}`
                                : `${target?.ho_ten}`}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-semibold">
                              {REQUEST_TYPE_LABELS[req.type] || req.type}
                            </span>
                          </div>
                          <div className="text-stone-500 flex flex-wrap items-center gap-2">
                            <span>
                              Người gửi: <strong className="text-stone-800">{req.by}</strong>
                            </span>
                            <span>•</span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {new Date(req.ts).toLocaleString('vi-VN')}
                            </span>
                            <span>•</span>
                            <span>Base v{req.base_version}</span>
                            {target && <span>→ Hiện tại v{target.version}</span>}
                          </div>
                        </div>
                      </div>

                      {/* Sequential Lock Banner if another earlier request targets the same member */}
                      {isLockedByEarlierSameTarget && (
                        <div className="px-4 py-2 bg-stone-200/80 text-stone-800 text-xs font-semibold flex items-center gap-2">
                          <Lock className="w-4 h-4 text-stone-700 shrink-0" />
                          <span>
                            Khóa thứ tự FIFO theo đối tượng: Vui lòng Duyệt hoặc Từ chối yêu cầu{' '}
                            <code className="bg-white px-1.5 py-0.5 rounded">{firstReqIdForTarget}</code>{' '}
                            gửi trước cho cùng thành viên trước khi xử lý
                            yêu cầu này.
                          </span>
                        </div>
                      )}

                      {/* Sender Note */}
                      <div className="px-4 py-2.5 bg-amber-50/50 border-b border-stone-100 text-xs text-stone-800">
                        <strong>Ghi chú người gửi:</strong> {req.note}
                      </div>

                      {isDisputed && (
                        <div className="px-4 py-3 bg-rose-50 border-b border-rose-200 text-xs space-y-2">
                          <div className="font-bold text-rose-900">
                            ⚖️ Tranh chấp thông tin — chọn đủ một giá trị cho từng ô + ghi lý
                            do mới duyệt được (lý do ghi vào nhật ký sửa)
                          </div>
                          {disputeCells.map((cell) => (
                            <div
                              key={cell.field}
                              id={`dispute-${req.req_id}-${cell.field}`}
                              className={`space-y-1 rounded-xl ${
                                disputeHighlight === `${req.req_id}|${cell.field}`
                                  ? 'ring-4 ring-amber-400 bg-amber-50 p-2'
                                  : ''
                              }`}
                            >
                              <div className="font-semibold text-stone-800">
                                Ô {FIELD_LABELS[cell.field as CsvColumnKey] || cell.field}:
                              </div>
                              {cell.values.map((v) => {
                                const choiceKey = `${req.target_id}|${cell.field}`;
                                const chosen = disputeChoices[choiceKey] === v.value;
                                return (
                                  <label
                                    key={`${v.reqId}-${v.value}`}
                                    className={`flex min-h-[52px] items-center gap-3 rounded-xl border-2 px-3.5 py-3 cursor-pointer touch-manipulation select-none active:scale-[0.99] transition ${
                                      chosen
                                        ? 'bg-rose-100 border-rose-700 shadow-sm'
                                        : 'bg-white border-rose-200'
                                    }`}
                                  >
                                    <input
                                      type="radio"
                                      name={`${req.req_id}|${choiceKey}`}
                                      checked={chosen}
                                      onChange={() => {
                                        setDisputeHighlight('');
                                        setDisputeChoices((prev) => ({
                                          ...prev,
                                          [choiceKey]: v.value,
                                        }));
                                      }}
                                      className="h-6 w-6 shrink-0 accent-rose-800 cursor-pointer"
                                    />
                                    <span>
                                      <strong>{v.value || '(Trống)'}</strong>{' '}
                                      <span className="text-stone-500">
                                        — đề xuất của {v.by} ({v.reqId})
                                      </span>
                                    </span>
                                  </label>
                                );
                              })}
                            </div>
                          ))}
                          <label className="block">
                            <span className="font-bold text-rose-900">
                              Lý do phân xử (bắt buộc) *
                            </span>
                            <textarea
                              id={`dispute-reason-${req.req_id}`}
                              rows={2}
                              value={disputeReason}
                              onChange={(e) => {
                                setDisputeHighlight('');
                                setDisputeReasons((prev) => ({
                                  ...prev,
                                  [req.target_id]: e.target.value,
                                }));
                              }}
                              placeholder="VD: Đã đối chiếu bia mộ / hỏi cụ trưởng chi ngày… chọn giá trị này vì…"
                              className={`mt-1 w-full px-3 py-1.5 border border-rose-300 rounded-lg bg-white ${
                                disputeHighlight === `${req.req_id}|reason` ? 'ring-4 ring-amber-400' : ''
                              }`}
                            />
                          </label>
                          {disputeChoiceMismatch && (
                            <p className="font-semibold text-rose-800">
                              Ô {mismatchDisputeCells.map((c) => fieldLabel(c.field)).join(', ')}{' '}
                              đang chọn giá trị của đề xuất khác, không thuộc đề xuất này —
                              chọn lại giá trị của đề xuất này, hoặc Từ chối đề xuất này rồi
                              duyệt đề xuất kia.
                            </p>
                          )}
                        </div>
                      )}

                      {/* Delta Fields & Conflict Detection Table */}
                      <div className="p-4 space-y-2">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
                          Chi tiết các trường thay đổi (Field-Level Delta):
                        </div>
                        <div className="space-y-2">
                          {entries.map(([field, delta]) => {
                            const label =
                              FIELD_LABELS[field as CsvColumnKey] || field;
                            const displayVal = (v: string) =>
                              ['id_me', 'id_bo', 'id_chong'].includes(field) && v
                                ? `${byId.get(v)?.ho_ten ?? 'Người thân'}`
                                : v;
                            const currentVal = displayVal(target ? String((target as any)[field] ?? '') : '');
                            const oldVal = displayVal(String(delta.old ?? ''));
                            const newVal = displayVal(String(delta.new ?? ''));

                            const isConflict = !isCreateNew && target && currentVal !== oldVal;
                            const chosen = reqResolutions[field] ?? 'use_new';

                            return (
                              <div
                                key={field}
                                className={`p-2.5 rounded-lg border text-xs ${
                                  isConflict
                                    ? 'bg-amber-100/90 border-amber-400'
                                    : 'bg-stone-50 border-stone-200'
                                }`}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-bold text-stone-900">{label}</span>
                                  {isConflict && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500 text-white font-bold">
                                      <AlertTriangle className="w-3 h-3" /> ⚠️ Xung đột dữ liệu
                                    </span>
                                  )}
                                </div>

                                <div className="mt-1.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <div className="bg-white/80 p-2 rounded border border-stone-200">
                                    <div className="text-[10px] text-stone-500">
                                      Giá trị gốc lúc gửi (old):
                                    </div>
                                    <div className="font-medium text-stone-700 break-words">
                                      {oldVal || <em className="text-stone-400">(Trống)</em>}
                                    </div>
                                    {isConflict && (
                                      <div className="mt-1 pt-1 border-t border-amber-300">
                                        <div className="text-[10px] font-bold text-amber-900">
                                          Giá trị HIỆN TẠI trên hệ thống:
                                        </div>
                                        <div className="font-bold text-amber-950 break-words">
                                          {currentVal || <em className="text-stone-400">(Trống)</em>}
                                        </div>
                                      </div>
                                    )}
                                  </div>

                                  <div className="bg-emerald-50/70 p-2 rounded border border-emerald-200">
                                    <div className="text-[10px] text-emerald-800 font-semibold">
                                      Giá trị đề xuất mới (new):
                                    </div>
                                    <div className="font-bold text-emerald-950 break-words">
                                      {newVal || <em className="text-stone-400">(Xóa trống)</em>}
                                    </div>
                                  </div>
                                </div>

                                {/* Conflict Resolution Radio Choice */}
                                {isConflict && (
                                  <div className="mt-2 pt-2 border-t border-amber-300 flex flex-wrap items-center gap-2">
                                    <span className="font-bold text-amber-950 text-[11px]">
                                      Chọn cách xử lý xung đột:
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setFieldResolution(req.req_id, field, 'keep_current')
                                      }
                                      className={`min-h-[44px] px-3 py-2 rounded-lg font-semibold text-xs border cursor-pointer touch-manipulation ${
                                        chosen === 'keep_current'
                                          ? 'bg-stone-800 text-white border-stone-900'
                                          : 'bg-white text-stone-800 border-stone-300 hover:bg-stone-100'
                                      }`}
                                    >
                                      Giữ giá trị hiện tại ("{currentVal || 'Trống'}")
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setFieldResolution(req.req_id, field, 'use_new')
                                      }
                                      className={`min-h-[44px] px-3 py-2 rounded-lg font-semibold text-xs border cursor-pointer touch-manipulation ${
                                        chosen === 'use_new'
                                          ? 'bg-emerald-700 text-white border-emerald-800'
                                          : 'bg-white text-emerald-900 border-emerald-300 hover:bg-emerald-50'
                                      }`}
                                    >
                                      Ghi đè bằng đề xuất mới ("{newVal || 'Trống'}")
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        {/* Vì sao nút duyệt còn mờ: liệt kê rõ còn thiếu gì */}
                        {isDisputed && disputeBlocked && (
                          <div className="mt-3 rounded-xl border border-amber-400 bg-amber-50 px-3 py-2.5 text-xs font-semibold text-amber-950 space-y-1">
                            {missingDisputeCells.length > 0 && (
                              <p>
                                ⚠️ Còn thiếu chọn {missingDisputeCells.length} ô:{' '}
                                {missingDisputeCells.map((c) => fieldLabel(c.field)).join(', ')}.
                              </p>
                            )}
                            {disputeChoiceMismatch && (
                              <p>
                                ⚠️ Ô {mismatchDisputeCells.map((c) => fieldLabel(c.field)).join(', ')}{' '}
                                đang chọn giá trị của đề xuất khác — chọn lại giá trị của đề xuất
                                này, hoặc Từ chối đề xuất này rồi duyệt đề xuất kia.
                              </p>
                            )}
                            {missingDisputeReason && (
                              <p>⚠️ Còn thiếu lý do phân xử (ô “Lý do phân xử” ở trên).</p>
                            )}
                            <p className="font-normal">
                              Bấm nút “Phê duyệt” bên dưới để nhảy tới ô còn thiếu đầu tiên.
                            </p>
                          </div>
                        )}
                        {isDisputed && !disputeBlocked && !isLockedByEarlierSameTarget && (
                          <div className="mt-3 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-900">
                            ✅ Đã chọn đủ các ô tranh chấp và có lý do phân xử — bấm “Phê duyệt
                            &amp; Gộp trường” để duyệt.
                          </div>
                        )}

                        {/* Action Buttons */}
                        <div className="pt-3 flex justify-end gap-2">
                          <button
                            type="button"
                            disabled={isLockedByEarlierSameTarget || processingId === req.req_id}
                            onClick={async () => {
                              setProcessingId(req.req_id);
                              try {
                                await onReject(req);
                              } finally {
                                setProcessingId(null);
                              }
                            }}
                            className="min-h-[48px] px-4 py-2.5 rounded-xl border border-rose-300 touch-manipulation bg-rose-50 hover:bg-rose-100 disabled:opacity-40 text-rose-900 font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Từ chối
                          </button>

                          <button
                            type="button"
                            disabled={processingId === req.req_id}
                            aria-disabled={isLockedByEarlierSameTarget || disputeBlocked || undefined}
                            title={
                              isLockedByEarlierSameTarget
                                ? 'Đang khóa FIFO: xử lý đề xuất gửi trước cho cùng thành viên trước'
                                : disputeBlocked
                                  ? 'Chưa đủ điều kiện duyệt — bấm để nhảy tới ô còn thiếu'
                                  : undefined
                            }
                            onClick={async () => {
                              // Nút còn mờ vẫn bấm được: báo rõ còn thiếu gì
                              // bằng cách cuộn tới ô thiếu đầu tiên.
                              if (isLockedByEarlierSameTarget && firstReqIdForTarget) {
                                scrollToDisputeTarget(
                                  `approval-req-${firstReqIdForTarget}`,
                                  `req|${firstReqIdForTarget}`,
                                );
                                return;
                              }
                              if (disputeBlocked) {
                                const firstMissing = missingDisputeCells[0];
                                const firstMismatch = mismatchDisputeCells[0];
                                if (firstMissing) {
                                  scrollToDisputeTarget(
                                    `dispute-${req.req_id}-${firstMissing.field}`,
                                    `${req.req_id}|${firstMissing.field}`,
                                  );
                                } else if (firstMismatch) {
                                  scrollToDisputeTarget(
                                    `dispute-${req.req_id}-${firstMismatch.field}`,
                                    `${req.req_id}|${firstMismatch.field}`,
                                  );
                                } else {
                                  scrollToDisputeTarget(
                                    `dispute-reason-${req.req_id}`,
                                    `${req.req_id}|reason`,
                                  );
                                }
                                return;
                              }
                              setProcessingId(req.req_id);
                              setApproveError('');
                              try {
                                await onApprove(req, reqResolutions, {
                                  disputeReason: disputeReason.trim() || undefined,
                                });
                              } catch (err: any) {
                                setApproveError(err?.message || 'Không duyệt được đề xuất.');
                              } finally {
                                setProcessingId(null);
                              }
                            }}
                            className={`min-h-[48px] px-4 py-2.5 rounded-xl bg-emerald-700 touch-manipulation hover:bg-emerald-800 disabled:opacity-40 text-white font-bold text-xs inline-flex items-center gap-1 cursor-pointer shadow-2xs ${
                              isLockedByEarlierSameTarget || disputeBlocked ? 'opacity-40' : ''
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" /> Phê duyệt & Gộp trường (Delta Merge)
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </>
          )}

          {tab === 'HISTORY' && (
            <div className="space-y-2.5">
              {historyList.length === 0 ? (
                <div className="text-center py-12 text-stone-500 text-sm">
                  Chưa có lịch sử phê duyệt / từ chối nào.
                </div>
              ) : (
                historyList.map((r) => {
                  const target = byId.get(r.target_id);
                  return (
                    <div
                      key={r.req_id}
                      className="bg-white rounded-xl border border-stone-200 p-3.5 text-xs flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                              r.status === 'APPROVED'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {r.status === 'APPROVED' ? 'ĐÃ DUYỆT' : 'TỪ CHỐI'}
                          </span>
                          <strong className="text-stone-900">
                            {target?.ho_ten || 'Người trong gia phả'}
                          </strong>
                          <span className="text-stone-500">
                            • Người gửi: {r.by} • {new Date(r.ts).toLocaleString('vi-VN')}
                          </span>
                        </div>
                        <div className="text-stone-600 mt-1">Ghi chú: {r.note}</div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === 'PASSWORDS' && <DoiMatKhauForm onChangePassword={onChangePassword} />}

          {tab === 'PASSWORDS' && onUpdateReminderSettings && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setReminderMsg('');
                try {
                  await onUpdateReminderSettings(reminderEmail, reminderDays, { ten_ho: tenHo, cau_doi_trai: cauDoiTrai, cau_doi_phai: cauDoiPhai });
                  setReminderMsg('✅ Đã lưu cài đặt!');
                } catch (err: any) {
                  setReminderMsg(`❌ ${err?.message || 'Lỗi lưu cài đặt nhắc giỗ'}`);
                }
              }}
              className="max-w-md mx-auto bg-white rounded-xl border border-stone-200 p-5 space-y-4 text-xs"
            >
              <div className="font-bold text-sm text-red-900 flex items-center gap-2">
                🔔 Nhắc giỗ qua email
              </div>
              <p className="text-stone-600">
                Hệ thống tự kiểm tra mỗi ngày và gửi email nhắc trước ngày giỗ (âm lịch).
                Để trống email nếu chỉ muốn nhắc trong app. Email tự động cần gắn biến môi
                trường RESEND_API_KEY trên máy chủ triển khai; chưa gắn thì app vẫn nhắc giỗ ở đầu trang.
              </p>
              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Email nhận nhắc giỗ
                </label>
                <input
                  type="email"
                  value={reminderEmail}
                  onChange={(e) => setReminderEmail(e.target.value)}
                  placeholder="vd: truongho@example.com"
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Nhắc trước ngày giỗ (số ngày)
                </label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={reminderDays}
                  onChange={(e) => setReminderDays(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm"
                />
              </div>
              <div className="font-bold text-sm text-red-900 pt-2">🖨️ Chữ trên bản in</div>
              <div><label className="block font-semibold text-stone-700 mb-1">Tên họ (cuộn thư ghi HỌ …)</label>
              <input value={tenHo} onChange={(e) => setTenHo(e.target.value)} placeholder="vd: MẪU" className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm" /></div>
              <div><label className="block font-semibold text-stone-700 mb-1">Câu đối bên trái</label>
              <input value={cauDoiTrai} onChange={(e) => setCauDoiTrai(e.target.value)} className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm" /></div>
              <div><label className="block font-semibold text-stone-700 mb-1">Câu đối bên phải</label>
              <input value={cauDoiPhai} onChange={(e) => setCauDoiPhai(e.target.value)} className="w-full px-3 py-2 border border-stone-300 rounded-lg text-sm" /></div>
              {reminderMsg && <div className="font-semibold text-stone-800">{reminderMsg}</div>}
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-bold cursor-pointer"
              >
                Lưu cài đặt
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
