// Anh Hán 16/12/2026: xuất in JPEG nét cao ~10MB, điện thoại + máy tính
// đều khổ đầy đủ 9600×4800, chất lượng 0,98; máy yếu tự hạ 7200×3600.
import { readFileSync } from 'node:fs';
import {
  PRINT_EXPORT_FALLBACK_WIDTH,
  PRINT_EXPORT_WIDTH,
  PRINT_JPEG_QUALITY,
  downloadCanvasJpeg,
} from '../src/utils/printExport';

let failed = 0, passed = 0;
function check(name: string, cond: boolean) {
  if (cond) passed += 1; else { failed += 1; console.error(`KHÔNG ĐẠT: ${name}`); }
}

check('chất lượng JPEG 0,98', PRINT_JPEG_QUALITY === 0.98);
check('khổ đầy đủ 9600px', PRINT_EXPORT_WIDTH === 9600);
check('khổ dự phòng 7200px', PRINT_EXPORT_FALLBACK_WIDTH === 7200);

let gotType = '', gotQuality = 0, gotName = '';
const g = globalThis as Record<string, unknown>;
g.document = {
  createElement: () => ({ href: '', download: '', click() { gotName = this.download; }, remove() {} }),
  body: { appendChild() {} },
};
g.window = { setTimeout: () => 0 };
(URL as unknown as Record<string, unknown>).createObjectURL = () => 'blob:test';
(URL as unknown as Record<string, unknown>).revokeObjectURL = () => {};
const canvas = {
  toBlob(cb: (b: Blob) => void, type: string, quality: number) {
    gotType = type; gotQuality = quality; cb(new Blob(['x']));
  },
} as unknown as HTMLCanvasElement;
await downloadCanvasJpeg(canvas, 'ban-in-gia-pha-120x240.jpg');
check('toBlob image/jpeg', gotType === 'image/jpeg');
check('toBlob quality 0,98', gotQuality === 0.98);
check('tên file .jpg', gotName.endsWith('.jpg'));

const modal = readFileSync('src/components/PrintModal.tsx', 'utf8');
check('2 file in .jpg', modal.includes('ban-in-gia-pha-120x240.jpg') && modal.includes('pha-do-truc-quan-120x240.jpg'));
check('không còn file in .png', !modal.includes('120x240.png') && !modal.includes('ban-cuoi-${ymd}.png'));
check('nhãn JPEG nét cao ~10MB', modal.includes('Xuất ảnh JPEG') && modal.includes('Tải ảnh JPEG') && modal.includes('~10MB'));
check('điện thoại không bị chặn tải', !modal.includes('Điện thoại chỉ xem trước được') && !modal.includes('window.innerWidth < 768'));
check('không còn hạ khổ điện thoại 4800', !modal.includes('onMobile ? 4800'));
check('thử khổ đầy đủ rồi dự phòng', modal.includes('[PRINT_EXPORT_WIDTH, PRINT_EXPORT_FALLBACK_WIDTH]'));
check('báo dung lượng MB sau tải', modal.includes('formatMb(res.blob.size)'));

const device = readFileSync('src/utils/device.ts', 'utf8');
check('lưu ý di động ghi 9600/~10MB/dự phòng 7200',
  device.includes('9600×4800') && device.includes('10MB') && device.includes('7200×3600'));

console.log(`test-xuat-jpeg: ${passed} đạt, ${failed} lỗi`);
if (failed) process.exit(1);
