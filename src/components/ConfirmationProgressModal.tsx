import { useMemo, useState } from 'react';
import { Check, Copy, ShieldCheck, X } from 'lucide-react';
import type { Member, MemberConfirmation, PendingRequest } from '../types/genealogy';
import { XAC_NHAN_LABELS } from '../types/genealogy';
import {
  allDisputes,
  branchProgress,
  confirmationCounts,
  distinctDungNames,
  progressByGeneration,
} from '../utils/confirmation';
import { confirmationStatusBadgeClass } from './ConfirmationPage';
import { XAC_NHAN_NOT_ACTIVATED_MSG } from '../hooks/useGenealogyStore';

interface Props {
  open: boolean;
  members: Member[];
  confirmations: MemberConfirmation[];
  pendingRequests: PendingRequest[];
  available: boolean;
  editorName: string;
  onEditorNameChange: (name: string) => void;
  onApproveConfirmation: (member: Member, adminName: string) => Promise<boolean>;
  onOpenMember: (member: Member) => void;
  onClose: () => void;
  /**
   * Lệnh 037 + anh Hán 16/12: Thành viên cũng mở được bảng này, xem tiến độ
   * và Copy link chi. false (mặc định) = ẩn ô "Bạn là ai", danh sách chờ
   * duyệt/tranh chấp và nút Duyệt. Chỉ App truyền true khi role là admin.
   */
  isAdmin?: boolean;
}

/**
 * Bảng "Tiến độ xác nhận" (mục 4). Admin: đủ chức năng. Thành viên: xem
 * số liệu Tổng, theo chi, theo đời và Copy link chi; danh sách chờ
 * duyệt/tranh chấp cùng nút Duyệt vẫn chỉ dành cho Admin.
 */
export function ConfirmationProgressModal({
  open,
  members,
  confirmations,
  pendingRequests,
  available,
  editorName,
  onEditorNameChange,
  onApproveConfirmation,
  onOpenMember,
  onClose,
  isAdmin = false,
}: Props) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const counts = useMemo(() => confirmationCounts(members), [members]);
  const progress = useMemo(() => branchProgress(members), [members]);
  const byGeneration = useMemo(() => progressByGeneration(members), [members]);
  const disputes = useMemo(() => allDisputes(pendingRequests), [pendingRequests]);
  const waitingList = useMemo(
    () => members.filter((m) => m.xac_nhan === 'cho_duyet'),
    [members],
  );
  const disputeList = useMemo(
    () =>
      members.filter(
        (m) => m.xac_nhan === 'tranh_chap' || disputes.has(m.id),
      ),
    [members, disputes],
  );

  if (!open) return null;

  const copyBranchLink = async (head: Member) => {
    const url = `${window.location.origin}/xac-nhan/${encodeURIComponent(head.id)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(head.id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      window.prompt('Copy link xác nhận theo chi:', url);
    }
  };

  const approve = async (member: Member) => {
    if (!isAdmin) return;
    setErrorMsg('');
    if (!editorName.trim()) {
      setErrorMsg('Cần điền "Bạn là ai" (tên Admin) ở ô phía trên trước khi duyệt xác nhận.');
      return;
    }
    setBusyId(member.id);
    try {
      await onApproveConfirmation(member, editorName);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không duyệt được xác nhận.');
    } finally {
      setBusyId(null);
    }
  };

  const memberRow = (m: Member, action?: React.ReactNode) => (
    <div
      key={m.id}
      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2"
    >
      <button
        type="button"
        onClick={() => onOpenMember(m)}
        className="text-left min-w-0 cursor-pointer"
        title="Mở thẻ chi tiết"
      >
        <span className="font-bold text-stone-900 text-sm">{m.ho_ten}</span>
        <span className="block text-xs text-stone-500">
          Đời {m.doi} • {distinctDungNames(confirmations, m.id).length} lượt "Đúng" khác người
          {disputes.has(m.id) &&
            ` • Tranh chấp ô: ${disputes.get(m.id)!.map((c) => c.field).join(', ')}`}
        </span>
      </button>
      <div className="flex items-center gap-2 shrink-0">
        <span
          className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${confirmationStatusBadgeClass(m.xac_nhan)}`}
        >
          {XAC_NHAN_LABELS[m.xac_nhan ?? 'chua']}
        </span>
        {action}
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3" onClick={onClose}>
      <div
        className="bg-[#fdfaf3] rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-stone-200 sticky top-0 bg-[#fdfaf3] rounded-t-2xl z-10">
          <h2 className="flex items-center gap-2 font-bold text-lg text-red-900">
            <ShieldCheck className="w-5 h-5" /> Tiến độ xác nhận cả họ
          </h2>
          <button type="button" onClick={onClose} aria-label="Đóng" className="p-1.5 rounded-lg hover:bg-stone-100 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 text-sm">
          {!available && (
            <div className="rounded-xl border border-amber-400 bg-amber-50 p-3.5 text-amber-950">
              <strong>Chưa kích hoạt.</strong> {XAC_NHAN_NOT_ACTIVATED_MSG} Bảng dưới đây vẫn tính
              theo dữ liệu hiện có (mọi người "Chưa xác nhận") để xem trước cách chia chi.
            </div>
          )}

          <div className="rounded-xl border border-stone-200 bg-white p-3.5 space-y-2">
            <div className="font-bold text-stone-900">
              Tổng: Đã xác nhận {counts.da_xac_nhan}/{members.length} • Chờ duyệt {counts.cho_duyet}{' '}
              • Tranh chấp {counts.tranh_chap} • Chưa xác nhận {counts.chua}
            </div>
            {isAdmin ? (
              <p className="text-xs text-stone-600 leading-relaxed">
                {progress.note} Tên người xác nhận là <strong>tự khai</strong> — lượt "Đúng" là{' '}
                <strong>gợi ý</strong> cho Admin, <strong>không phải bằng chứng</strong>; chỉ Admin
                chuyển "Đã xác nhận" sau khi tự kiểm tra.
              </p>
            ) : (
              <p data-tien-do-thanh-vien className="text-xs text-stone-600 leading-relaxed">
                {progress.note} Bạn có thể copy link từng chi để gửi họ hàng xác nhận. Admin là người duyệt "Đã xác nhận".
              </p>
            )}
            {isAdmin && (
            <label className="block text-xs">
              <span className="font-bold text-stone-700">Bạn là ai? (tên Admin duyệt xác nhận)</span>
              <input
                value={editorName}
                onChange={(e) => onEditorNameChange(e.target.value)}
                placeholder="Họ tên Admin (lưu lại cho lần sau, ghi vào nhật ký)"
                className="mt-1 w-full px-3 py-2 rounded-lg border border-stone-300 bg-white text-sm"
              />
            </label>
            )}
            {isAdmin && errorMsg && <div className="text-rose-700 font-semibold text-xs">{errorMsg}</div>}
          </div>

          <section>
            <h3 className="font-bold text-stone-900 mb-2">
              Theo chi (đầu chi đời {progress.headDoi}) — copy link gửi họ hàng xác nhận
            </h3>
            <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-stone-500 border-b border-stone-200">
                    <th className="py-2 px-3 font-semibold">Chi</th>
                    <th className="py-2 px-3 font-semibold">Đã xác nhận / Tổng</th>
                    <th className="py-2 px-3 font-semibold">Chờ duyệt</th>
                    <th className="py-2 px-3 font-semibold">Tranh chấp</th>
                    <th className="py-2 px-3 font-semibold">Link xác nhận</th>
                  </tr>
                </thead>
                <tbody>
                  {progress.ancestors.total > 0 && (
                    <tr className="border-b border-stone-100 bg-stone-50">
                      <td className="py-2 px-3 font-semibold">Đời trên đầu chi (Cụ Tổ…)</td>
                      <td className="py-2 px-3">{progress.ancestors.confirmed}/{progress.ancestors.total}</td>
                      <td className="py-2 px-3">—</td>
                      <td className="py-2 px-3">—</td>
                      <td className="py-2 px-3 text-stone-500 text-xs">Xác nhận qua chi con cháu hoặc thẻ chi tiết</td>
                    </tr>
                  )}
                  {progress.branches.map((b) => (
                    <tr key={b.head.id} className="border-b border-stone-100 last:border-b-0">
                      <td className="py-2 px-3">
                        <button type="button" onClick={() => onOpenMember(b.head)} className="font-bold text-red-900 hover:underline cursor-pointer text-left">
                          {b.head.ho_ten}
                        </button>
                        <span className="block text-xs text-stone-500">Đời {b.head.doi}</span>
                      </td>
                      <td className="py-2 px-3 font-semibold">{b.confirmed}/{b.total}</td>
                      <td className="py-2 px-3">{b.waiting}</td>
                      <td className="py-2 px-3">{b.disputed}</td>
                      <td className="py-2 px-3">
                        <button
                          type="button"
                          onClick={() => void copyBranchLink(b.head)}
                          data-copy-link-chi
                          className="px-2.5 py-1.5 rounded-lg border border-amber-400 bg-amber-50 hover:bg-amber-100 text-xs font-bold text-amber-900 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          {copiedId === b.head.id ? 'Đã copy!' : 'Copy link chi'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h3 className="font-bold text-stone-900 mb-2">Theo đời</h3>
            <div className="flex flex-wrap gap-1.5">
              {byGeneration.map((g) => (
                <span key={g.doi} className="px-2.5 py-1 rounded-lg border border-stone-200 bg-white text-xs font-semibold">
                  Đời {g.doi}: {g.confirmed}/{g.total}
                  {g.waiting > 0 && ` • chờ ${g.waiting}`}
                  {g.disputed > 0 && ` • tranh chấp ${g.disputed}`}
                </span>
              ))}
            </div>
          </section>

          {isAdmin && (
          <>
          <section>
            <h3 className="font-bold text-stone-900 mb-2">
              Chờ Admin duyệt xác nhận ({waitingList.length})
            </h3>
            {waitingList.length === 0 ? (
              <p className="text-stone-500 text-xs">
                Chưa có ai đủ 2 lượt "Đúng" của 2 người khác nhau (và không còn đề xuất sửa đang chờ).
              </p>
            ) : (
              <div className="space-y-1.5">
                {waitingList.map((m) =>
                  memberRow(
                    m,
                    <button
                      type="button"
                      disabled={!available || busyId === m.id}
                      onClick={() => void approve(m)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" /> Duyệt Đã xác nhận
                    </button>,
                  ),
                )}
              </div>
            )}
          </section>

          <section>
            <h3 className="font-bold text-stone-900 mb-2">Tranh chấp ({disputeList.length})</h3>
            {disputeList.length === 0 ? (
              <p className="text-stone-500 text-xs">
                Không có tranh chấp (2 đề xuất đang chờ khác giá trị ở cùng một ô).
              </p>
            ) : (
              <div className="space-y-1.5">
                {disputeList.map((m) => memberRow(m))}
                <p className="text-xs text-stone-600">
                  Phân xử ở hàng chờ Duyệt: chọn một giá trị + bắt buộc ghi lý do (lý do vào nhật ký sửa).
                </p>
              </div>
            )}
          </section>
          </>
          )}
        </div>
      </div>
    </div>
  );
}
