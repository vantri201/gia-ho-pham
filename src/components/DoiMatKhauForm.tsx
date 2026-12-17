// Lệnh 024: màn Đổi mật khẩu trong app (chỉ Admin thấy).
// Đổi được mật khẩu Thành viên (dùng chung cả họ) hoặc mật khẩu Admin.
// Lần nào cũng phải gõ đúng mật khẩu Admin hiện tại; máy chủ kiểm lại.
import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import { MIN_PASSWORD_LENGTH, newPasswordProblem, type DoiMatKhauTarget } from '../utils/matKhau';

interface Props {
  onChangePassword: (target: DoiMatKhauTarget, currentAdminPassword: string, newPassword: string) => Promise<void>;
}

export const DoiMatKhauForm: React.FC<Props> = ({ onChangePassword }) => {
  const [target, setTarget] = useState<DoiMatKhauTarget>('member');
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const who = target === 'admin' ? 'Admin' : 'Thành viên';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (!current.trim()) return setMsg({ ok: false, text: 'Chưa nhập mật khẩu Admin hiện tại.' });
    const problem = newPasswordProblem(target, next, current);
    if (problem) return setMsg({ ok: false, text: problem });
    if (next !== again) return setMsg({ ok: false, text: 'Hai lần nhập mật khẩu mới chưa giống nhau.' });
    const ok = window.confirm(
      target === 'member'
        ? 'Đổi mật khẩu Thành viên? Bà con sẽ phải dùng mật khẩu mới khi đăng nhập lại.'
        : 'Đổi mật khẩu Admin? Lần đăng nhập Admin sau phải dùng mật khẩu mới.',
    );
    if (!ok) return;
    setBusy(true);
    try {
      await onChangePassword(target, current, next);
      setCurrent('');
      setNext('');
      setAgain('');
      setMsg({
        ok: true,
        text:
          target === 'member'
            ? 'Đã đổi mật khẩu Thành viên. Nhớ báo mật khẩu mới cho bà con. Máy đang đăng nhập sẵn vẫn dùng được tới khi đăng xuất.'
            : 'Đã đổi mật khẩu Admin. Ghi lại mật khẩu mới ở nơi an toàn.',
      });
    } catch (err: any) {
      setMsg({ ok: false, text: err?.message || 'Không đổi được mật khẩu.' });
    } finally {
      setBusy(false);
    }
  };

  const inputCls = 'w-full px-3 py-2.5 border border-stone-300 rounded-lg text-base';
  const type = show ? 'text' : 'password';

  return (
    <form
      onSubmit={submit}
      className="max-w-md mx-auto bg-white rounded-xl border border-stone-200 p-5 space-y-4 text-sm"
      autoComplete="off"
    >
      <div className="font-bold text-base text-red-900 flex items-center gap-2">
        <KeyRound className="w-5 h-5" /> Đổi mật khẩu
      </div>

      <fieldset>
        <legend className="font-semibold text-stone-700 mb-2">Đổi mật khẩu cho</legend>
        <div className="grid grid-cols-2 gap-2">
          {(['member', 'admin'] as DoiMatKhauTarget[]).map((t) => (
            <label
              key={t}
              className={`flex items-center gap-2 px-3 py-3 rounded-lg border cursor-pointer ${
                target === t ? 'border-red-800 bg-red-50 font-bold text-red-900' : 'border-stone-300 text-stone-700'
              }`}
            >
              <input
                type="radio"
                name="doi-mk-target"
                value={t}
                checked={target === t}
                onChange={() => {
                  setTarget(t);
                  setMsg(null);
                }}
              />
              {t === 'member' ? 'Thành viên (cả họ)' : 'Admin (anh)'}
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <label className="block font-semibold text-stone-700 mb-1">Mật khẩu Admin hiện tại</label>
        <input
          type={type}
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          autoComplete="current-password"
          className={inputCls}
        />
        <p className="text-xs text-stone-500 mt-1">Bắt buộc mỗi lần đổi, kể cả khi đổi mật khẩu Thành viên.</p>
      </div>

      <div>
        <label className="block font-semibold text-stone-700 mb-1">
          Mật khẩu {who} mới (tối thiểu {MIN_PASSWORD_LENGTH[target]} ký tự)
        </label>
        <input
          type={type}
          value={next}
          onChange={(e) => setNext(e.target.value)}
          autoComplete="new-password"
          className={inputCls}
        />
      </div>

      <div>
        <label className="block font-semibold text-stone-700 mb-1">Nhập lại mật khẩu {who} mới</label>
        <input
          type={type}
          value={again}
          onChange={(e) => setAgain(e.target.value)}
          autoComplete="new-password"
          className={inputCls}
        />
      </div>

      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        className="flex items-center gap-1.5 text-stone-600 text-sm cursor-pointer min-h-[44px]"
      >
        {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        {show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu đang gõ'}
      </button>

      {msg && (
        <div className={`font-semibold ${msg.ok ? 'text-emerald-800' : 'text-red-800'}`} role="status">
          {msg.text}
        </div>
      )}

      <button
        type="submit"
        disabled={busy}
        className="w-full py-3 rounded-xl bg-red-800 hover:bg-red-900 disabled:opacity-60 text-white font-bold cursor-pointer"
      >
        {busy ? 'Đang đổi…' : `Đổi mật khẩu ${who}`}
      </button>
    </form>
  );
};
