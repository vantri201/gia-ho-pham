// Lệnh 033: máy kiểm luật React (rules-of-hooks).
// Bắt lỗi "trang trắng": gọi useState/useRef/useEffect... sau một câu `return`
// sớm (ví dụ `if (!open) return null;`). Lỗi này đã làm trắng hộp Đăng nhập
// và hộp Sao lưu (15/12/2026). Chạy: `npm run lint` (cũng chạy trong `npm run build`).
// Chỉ bật đúng 2 luật về hook; không bật bộ luật kiểu chữ để khỏi báo hàng trăm
// lỗi vặt làm người sửa bỏ qua.
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

export default [
  { ignores: ['dist/**', 'node_modules/**'] },
  {
    files: ['src/**/*.{ts,tsx}', 'api/**/*.ts'],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    plugins: {
      'react-hooks': reactHooks,
      // Khai báo để các dòng "eslint-disable @typescript-eslint/..." cũ trong code không báo lỗi.
      '@typescript-eslint': tseslint.plugin,
    },
    rules: {
      // LỖI: chặn build/deploy. Hook phải gọi cùng thứ tự mọi lần render.
      'react-hooks/rules-of-hooks': 'error',
      // CẢNH BÁO: chỉ nhắc, không chặn (code hiện có vài chỗ cố ý).
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
];
