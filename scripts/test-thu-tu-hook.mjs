// Kiểm thứ tự hook React: trong thân component (thụt 2 dấu cách), không được
// gọi useXxx(...) sau một câu `return` sớm như `if (!open) return null;`.
// Lỗi này làm hộp thoại mở ra là trang trắng (đã gặp ở hộp đăng nhập và hộp
// Sao lưu). Chỉ là kiểm tĩnh đơn giản, không thay cho eslint-plugin-react-hooks.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const files = [];
(function walk(d) {
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    if (statSync(p).isDirectory()) walk(p);
    else if (p.endsWith('.tsx')) files.push(p);
  }
})(join(root, 'src'));

const startRe = /^(export )?(const|function) [A-Z]\w*/;
const earlyRe = /^  (if \(.+\) )?return\b/;
const hookRe = /^  (const|let) .*\buse[A-Z]\w*(<.*>)?\(/;
const bad = [];
for (const f of files) {
  const lines = readFileSync(f, 'utf8').split('\n');
  let early = 0;
  lines.forEach((l, i) => {
    if (startRe.test(l)) early = 0;
    else if (earlyRe.test(l)) early = early || i + 1;
    else if (early && hookRe.test(l)) bad.push(`${relative(root, f)}:${i + 1} (return ở dòng ${early}): ${l.trim()}`);
  });
}
if (bad.length) {
  console.error('LỖI thứ tự hook (hook đứng sau return sớm):\n' + bad.join('\n'));
  process.exit(1);
}
console.log(`Thứ tự hook: đạt (${files.length} file .tsx).`);
