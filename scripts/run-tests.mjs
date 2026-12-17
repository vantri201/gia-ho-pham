// Chạy toàn bộ test thuần (không cần Supabase) — dùng cho `npm test` và CI.
// Test .ts được đóng gói bằng esbuild (có sẵn qua vite) ra thư mục tạm rồi chạy.
// Ba test cần Postgres giả lập (test-save-members, test-xac-nhan-migration,
// test-gan-me-thanh-vien)
// không chạy ở đây.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const mjsTests = [
  'scripts/test-change-log.mjs',
  'scripts/test-data-rules.mjs',
  'scripts/test-seed-mau.mjs',
  'scripts/test-xung-ho.mjs',
  'scripts/test-thu-tu-hook.mjs',
];
const tsTests = [
  'scripts/test-diff-compare.ts',
  'scripts/test-xac-nhan-016.ts',
  'scripts/test-xac-nhan-gio.ts',
  'scripts/test-chon-con-me.ts',
  'scripts/test-ghi-chu-vo.ts',
  'scripts/test-nhap-lieu-013.ts',
  'scripts/test-doi-mat-khau-024.ts',
  'scripts/test-mo-phan-024.ts',
  'scripts/test-them-nguoi-ban-in-024.ts',
  'scripts/test-an-truong-025.ts',
  'scripts/test-thu-tu-doi-026.ts',
  'scripts/test-anh-mo-027.ts',
  'scripts/test-thay-anh-nam-028.ts',
  'scripts/test-doi-cho-gio-029.ts',
  'scripts/test-duong-to-030.ts',
  'scripts/test-xoa-anh-031.ts',
  'scripts/test-port-ocach-032.ts',
  'scripts/test-tien-do-dang-nhap-037.ts',
  'scripts/test-ban-in-o-ngang.ts',
  'scripts/test-xuat-jpeg.ts',
  'scripts/test-vach-chia-ngan.ts',
  'scripts/test-line-vr5.ts',
  // .mjs nhưng import thẳng file .ts nên đóng gói qua esbuild như test .ts.
  'scripts/test-thu-tu.mjs',
];

// Thư mục tạm nằm trong node_modules để test .ts gọi được gói npm (read-excel-file).
mkdirSync(join(root, 'node_modules', '.cache'), { recursive: true });
const out = mkdtempSync(join(root, 'node_modules', '.cache', 'gia-pha-test-'));
let failed = 0;

function run(file, label) {
  console.log(`\n=== ${label} ===`);
  const r = spawnSync(process.execPath, [file], { cwd: root, stdio: 'inherit' });
  if (r.status !== 0) {
    failed += 1;
    console.error(`LỖI: ${label} (mã thoát ${r.status})`);
  }
}

try {
  for (const t of mjsTests) run(join(root, t), t);
  for (const t of tsTests) {
    const outfile = join(out, t.replace(/[\\/]/g, '_').replace(/\.ts$/, '.mjs'));
    await build({
      entryPoints: [join(root, t)],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile,
      packages: 'external',
      logLevel: 'error',
    });
    run(outfile, t);
  }
} finally {
  rmSync(out, { recursive: true, force: true });
}

if (failed > 0) {
  console.error(`\n${failed} test lỗi.`);
  process.exit(1);
}
console.log('\nTất cả test đạt.');
