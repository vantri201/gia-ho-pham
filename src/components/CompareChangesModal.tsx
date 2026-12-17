import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, GitCompareArrows, ShieldAlert, X } from 'lucide-react';
import { Member, MemberChange } from '../types/genealogy';
import { applySelectedDiff, buildMemberDiff, SelectedWritePlan } from '../utils/diffCompare';
import { changeSourceLabel, formatChangeValue } from '../utils/changeLog';
import { PasswordInput } from './PasswordInput';
import { newBlockingIssues, type DataRuleIssue } from '../utils/dataRules.mjs';
import { DataRuleGate, allBypassed, bypassNoteFromReasons, dataIssueKey } from './DataRuleGate';

export interface CompareChangesModalProps {
  open: boolean;
  title: string;
  /** Dữ liệu hiện tại tại thời điểm mở so sánh (căn cứ khóa version). */
  current: Member[];
  /** Dữ liệu sắp ghi (partial: chỉ hàng sắp ghi; replaceAll: toàn bộ danh sách mới). */
  proposed: Member[];
  mode: 'partial' | 'replaceAll';
  /** Lịch sử member_changes của các người liên quan (để gắn cờ Lùi phiên bản). */
  history?: MemberChange[];
  /** false = nhật ký chưa kích hoạt, không gắn được cờ Lùi phiên bản. */
  historyAvailable?: boolean;
  /** Thay toàn bộ: bắt buộc nhập lại mật khẩu Admin mới lưu được. */
  requireAdminPassword?: boolean;
  /** Thông báo hiện đầu màn hình (vd vừa lệch version, đã tải bản mới). */
  notice?: string;
  /** Lệnh 024: kiểm thật mật khẩu Admin trên Supabase Auth khi bấm Lưu. */
  onCheckAdminPassword?: (password?: string) => Promise<boolean>;
  /** Lệnh 013: lý do bỏ qua điền sẵn cho lỗi Chặn đã biết trước
   *  (vd người mới nhập Excel chưa có bố → hàng Chưa nối). Admin vẫn sửa được. */
  defaultBypassReason?: (issue: DataRuleIssue) => string;
  onCancel: () => void;
  /** Người dùng xác nhận: nhận kế hoạch ghi theo các ô được giữ lại. */
  onConfirm: (plan: SelectedWritePlan) => Promise<void>;
}

function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Màn hình So sánh trước khi lưu/nhập/hoàn tác (mục 2 cải tiến 12/12/2026):
 * người · cột · giá trị hiện tại · giá trị mới; cờ đỏ Lùi phiên bản phải
 * tích xác nhận riêng từng dòng; nút Lưu chỉ mở khi đã tích
 * "Tôi đã xem các thay đổi" (và nhập lại mật khẩu Admin nếu thay toàn bộ).
 * Hủy = không ghi gì.
 */
export const CompareChangesModal: React.FC<CompareChangesModalProps> = ({
  open,
  title,
  current,
  proposed,
  mode,
  history = [],
  historyAvailable = true,
  requireAdminPassword = false,
  notice,
  onCheckAdminPassword,
  defaultBypassReason,
  onCancel,
  onConfirm,
}) => {
  const diff = useMemo(
    () => buildMemberDiff(current, proposed, { mode, history }),
    [current, proposed, mode, history],
  );
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [regressionAck, setRegressionAck] = useState<Set<string>>(new Set());
  const [reviewed, setReviewed] = useState(false);
  const [adminPassword, setAdminPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [bypassReasons, setBypassReasons] = useState<Record<string, string>>({});

  // Mỗi lần mở: mặc định giữ mọi thay đổi, chưa tích xem/xác nhận lùi phiên bản.
  useEffect(() => {
    if (!open) return;
    setSelected(new Set(diff.cells.map((c) => c.key)));
    setRegressionAck(new Set());
    setReviewed(false);
    setAdminPassword('');
    setBypassReasons({});
    setError('');
    setBusy(false);
    // diff đổi theo current/proposed của lần mở này.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const selectedCells = diff.cells.filter((c) => selected.has(c.key));
  const selectedRegression = selectedCells.filter((c) => c.regression);
  const unackedRegression = selectedRegression.filter((c) => !regressionAck.has(c.key));
  // Lệnh 024: ô mật khẩu phải có chữ mới bật nút Lưu; đúng/sai do máy chủ
  // Supabase Auth kiểm khi bấm Lưu (handleConfirm).
  const passwordOk = !requireAdminPassword || adminPassword.trim().length > 0;
  // Mục 3: lỗi mức Chặn mới phát sinh từ các ô đang giữ khóa nút Lưu,
  // trừ khi Admin điền lý do bỏ qua từng trường hợp.
  const selectedPlan = applySelectedDiff(current, proposed, diff, selected);
  const resultingMembers = (() => {
    const deleteSet = new Set(selectedPlan.deleteIds);
    const writtenById = new Map(selectedPlan.rowsToWrite.map((r) => [r.id, r]));
    const next = current
      .filter((m) => !deleteSet.has(m.id))
      .map((m) => writtenById.get(m.id) ?? m);
    for (const row of selectedPlan.rowsToWrite) {
      if (!current.some((m) => m.id === row.id)) next.push(row);
    }
    return next;
  })();
  const gateIssues =
    diff.totalChanges > 0 ? newBlockingIssues(current, resultingMembers) : [];
  const effectiveReasons: Record<string, string> = { ...bypassReasons };
  if (defaultBypassReason) {
    for (const i of gateIssues) {
      const k = dataIssueKey(i);
      if (effectiveReasons[k] === undefined) {
        const r = defaultBypassReason(i);
        if (r) effectiveReasons[k] = r;
      }
    }
  }
  const gateOk = allBypassed(gateIssues, effectiveReasons);
  const canSave =
    diff.totalChanges > 0 &&
    selectedCells.length > 0 &&
    reviewed &&
    unackedRegression.length === 0 &&
    passwordOk &&
    gateOk &&
    !busy;

  const toggleCell = (key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleConfirm = async () => {
    if (!canSave) return;
    setBusy(true);
    setError('');
    try {
      if (requireAdminPassword) {
        const ok = onCheckAdminPassword ? await onCheckAdminPassword(adminPassword) : false;
        if (!ok) {
          setError('Mật khẩu Admin chưa đúng. Chưa lưu gì.');
          setBusy(false);
          return;
        }
      }
      const plan = applySelectedDiff(current, proposed, diff, selected);
      if (gateIssues.length > 0) {
        plan.bypassNote = bypassNoteFromReasons(gateIssues, effectiveReasons);
      }
      await onConfirm(plan);
    } catch (err: any) {
      setError(err?.message || 'Không lưu được. Vui lòng thử lại.');
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-3 sm:p-4 backdrop-blur-[1px]">
      <div className="bg-[#fdfaf3] w-full max-w-3xl max-h-[92vh] flex flex-col rounded-2xl shadow-2xl border border-amber-900/20 overflow-hidden">
        <div className="px-5 py-4 bg-gradient-to-r from-red-900 to-stone-900 text-white flex items-start justify-between gap-3 shrink-0">
          <div>
            <h2 className="font-bold text-base flex items-center gap-2">
              <GitCompareArrows className="w-5 h-5 text-amber-300" /> So sánh trước khi lưu
            </h2>
            <p className="text-xs text-amber-200/90 mt-0.5">{title}</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="p-1 rounded-full bg-white/15 hover:bg-white/25 cursor-pointer shrink-0"
            aria-label="Hủy, không ghi gì"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-3 bg-amber-50 border-b border-amber-200 text-xs shrink-0">
          {notice && (
            <p className="mb-1.5 font-bold text-red-800 inline-flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" /> {notice}
            </p>
          )}
          {diff.totalChanges === 0 ? (
            <div className="flex items-center gap-2 font-bold text-emerald-800">
              <CheckCircle2 className="w-4 h-4" /> 0 thay đổi — dữ liệu sắp ghi giống hệt dữ liệu
              hiện tại. Không cần lưu.
            </div>
          ) : (
            <div className="flex flex-wrap gap-x-4 gap-y-1 font-semibold text-stone-800">
              <span>
                {diff.changedPeople} người đổi · {diff.changedCells} ô đổi
              </span>
              <span className="text-emerald-800">Thêm {diff.addedPeople} người</span>
              <span className="text-red-800">Xóa {diff.deletedPeople} người</span>
              {diff.regressionCells > 0 && (
                <span className="text-red-700 inline-flex items-center gap-1">
                  <ShieldAlert className="w-3.5 h-3.5" /> {diff.regressionCells} ô Lùi phiên bản
                </span>
              )}
              <span className="text-stone-500">
                Đang giữ {selectedCells.length}/{diff.cells.length} dòng
              </span>
            </div>
          )}
          {!historyAvailable && diff.totalChanges > 0 && (
            <p className="mt-1.5 text-amber-800 inline-flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" /> Nhật ký sửa chưa đọc được nên chưa gắn cờ
              Lùi phiên bản — hãy soát kỹ từng dòng.
            </p>
          )}
          {mode === 'replaceAll' && diff.deletedPeople > 0 && (
            <p className="mt-1.5 font-bold text-red-800">
              Thay toàn bộ sẽ xóa {diff.deletedPeople} người không có trong dữ liệu mới (tên liệt
              kê ở các dòng "Xóa người" bên dưới).
            </p>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-3 sm:px-5 py-3">
          {diff.cells.length === 0 ? (
            <p className="text-xs text-stone-600 py-6 text-center">
              Không có ô nào khác dữ liệu hiện tại.
            </p>
          ) : (
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="text-left text-stone-500 border-b border-stone-200">
                  <th className="py-1.5 pr-2 w-8">Giữ</th>
                  <th className="py-1.5 pr-2">Người</th>
                  <th className="py-1.5 pr-2">Cột</th>
                  <th className="py-1.5 pr-2">Giá trị hiện tại</th>
                  <th className="py-1.5">Giá trị mới</th>
                </tr>
              </thead>
              <tbody>
                {diff.cells.map((cell) => {
                  const isSelected = selected.has(cell.key);
                  const acked = regressionAck.has(cell.key);
                  return (
                    <tr
                      key={cell.key}
                      className={`border-b border-stone-100 align-top ${
                        cell.regression ? 'bg-red-50' : ''
                      } ${isSelected ? '' : 'opacity-45'}`}
                    >
                      <td className="py-2 pr-2">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleCell(cell.key)}
                          className="rounded border-stone-300 cursor-pointer"
                          aria-label={`Giữ thay đổi ${cell.memberName} ${cell.fieldLabel}`}
                        />
                      </td>
                      <td className="py-2 pr-2 font-semibold text-stone-900">
                        {cell.memberName}
                        
                      </td>
                      <td className="py-2 pr-2 text-stone-700">{cell.fieldLabel}</td>
                      <td className="py-2 pr-2 text-stone-600 break-words">
                        {cell.kind === 'add'
                          ? '(chưa có)'
                          : formatChangeValue(cell.field, cell.currentValue)}
                      </td>
                      <td className="py-2 break-words">
                        <span
                          className={
                            cell.kind === 'delete'
                              ? 'font-bold text-red-700'
                              : 'font-semibold text-stone-900'
                          }
                        >
                          {cell.kind === 'delete'
                            ? '(xóa người này)'
                            : formatChangeValue(cell.field, cell.newValue)}
                        </span>
                        {cell.regression && (
                          <div className="mt-1.5 p-2 rounded-lg bg-red-100 border border-red-300 text-red-900">
                            <div className="font-bold inline-flex items-center gap-1">
                              <ShieldAlert className="w-3.5 h-3.5" /> Lùi phiên bản
                            </div>
                            <p className="mt-0.5">
                              Giá trị này đã bị sửa đi ngày {formatWhen(cell.regression.changedAt)}
                              {cell.regression.changedBy
                                ? ` bởi ${cell.regression.changedBy}`
                                : ''}
                              {cell.regression.confirmedBy
                                ? `, xác nhận bởi ${cell.regression.confirmedBy}`
                                : ''}{' '}
                              ({changeSourceLabel(cell.regression.source)}), thành "
                              {formatChangeValue(cell.field, cell.regression.replacedWith)}".
                            </p>
                            <label className="mt-1.5 flex items-start gap-1.5 font-semibold cursor-pointer">
                              <input
                                type="checkbox"
                                checked={acked}
                                disabled={!isSelected}
                                onChange={(e) =>
                                  setRegressionAck((prev) => {
                                    const next = new Set(prev);
                                    if (e.target.checked) next.add(cell.key);
                                    else next.delete(cell.key);
                                    return next;
                                  })
                                }
                                className="mt-0.5 rounded border-red-400 cursor-pointer"
                              />
                              <span>Tôi xác nhận vẫn đặt lại giá trị cũ này</span>
                            </label>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div className="px-5 py-3.5 bg-white border-t border-stone-200 space-y-2.5 text-xs shrink-0">
          {requireAdminPassword && diff.totalChanges > 0 && (
            <div>
              <label className="block font-bold text-red-800 mb-1">
                Thay toàn bộ: nhập lại mật khẩu Admin để xác nhận
              </label>
              <PasswordInput
                value={adminPassword}
                onChange={setAdminPassword}
                placeholder="Mật khẩu Admin..."
              />
              <p className="text-stone-500 mt-1">Máy chủ kiểm mật khẩu khi bấm Lưu.</p>
            </div>
          )}
          <label className="flex items-start gap-2 font-semibold text-stone-800 cursor-pointer">
            <input
              type="checkbox"
              checked={reviewed}
              disabled={diff.totalChanges === 0}
              onChange={(e) => setReviewed(e.target.checked)}
              className="mt-0.5 rounded border-stone-300 cursor-pointer"
            />
            <span>Tôi đã xem các thay đổi</span>
          </label>
          <DataRuleGate
            issues={gateIssues}
            reasons={effectiveReasons}
            onReasonsChange={setBypassReasons}
          />
          {unackedRegression.length > 0 && (
            <p className="text-red-700 font-semibold">
              Còn {unackedRegression.length} dòng Lùi phiên bản chưa tích xác nhận riêng.
            </p>
          )}
          {error && <p className="text-red-700 font-semibold">{error}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onCancel}
              disabled={busy}
              className="px-4 py-2 rounded-xl border border-stone-300 font-semibold text-stone-700 hover:bg-stone-100 cursor-pointer"
            >
              Hủy — không ghi gì
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={!canSave}
              className="px-4 py-2 rounded-xl bg-red-800 hover:bg-red-900 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold cursor-pointer"
            >
              {busy ? 'Đang lưu...' : `Lưu ${selectedCells.length} thay đổi đã giữ`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
