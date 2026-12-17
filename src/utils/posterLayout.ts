// Lệnh CL 011 — xếp phả đồ khổ 120×240 theo cành (contour), đơn vị mm.
// Hàm thuần: không DOM/canvas. renderPosterCanvas chỉ vẽ theo kết quả này.
// Lần 2 (nhận xét CL 13/12): bề ngang đo bằng xếp thật contour từng đời,
// không phải số cột lá × bề rộng ô. Anh em liền nhau không con gom thành
// khối dọc; khối nằm trong dải đời của nó nếu vừa, chỉ kéo xuống dải dưới
// khi cao hơn dải, và contour của khối tính ở mọi đời mà nó chiếm.
import type { Member } from '../types/genealogy';
import { POSTER_FONTS, type PosterFontKey } from './posterFonts';

export type { PosterFontKey };

export const POSTER_MM = { w: 2400, h: 1200, pxPerMm: 4 } as const;
// Vùng cấm đo theo ảnh nền print-frame.webp 2880×1440px = khổ 2400×1200mm
// (1,2px/mm): viền hoa văn ~15mm; cột câu đối trái/phải ~110mm; rồng+cuộn
// thư chiếm tới y~265mm (đáy hoa văn cuộn thư) nên vùng cây bắt đầu 265.
// Lệnh 032: bản -Ocach dùng khung Gemini đã in sẵn tiêu đề và câu đối
// (chữ câu đối đo trên ảnh: trái x 85-165mm, phải x 2260-2340mm, tới y ~475mm).
// Bật bằng VITE_KHUNG_IN_CO_SAN_CHU=1 thì vùng cây chừa rộng hơn để ô và
// nhãn Đời không đè lên chữ in sẵn. Không bật thì giữ nguyên số đo khung 017.
function docCoKhungCoSanChu(): boolean {
  let v: unknown;
  try { v = import.meta.env.VITE_KHUNG_IN_CO_SAN_CHU; } catch { v = undefined; }
  if (v == null) v = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.VITE_KHUNG_IN_CO_SAN_CHU;
  const t = String(v ?? '').trim().toLowerCase();
  return t === '1' || t === 'true';
}
export const KHUNG_IN_CO_SAN_CHU = docCoKhungCoSanChu();
export const POSTER_ZONES = {
  border: 15,
  coupletLeft: 110,
  coupletRight: 110,
  labelLane: 20, // làn nhãn Đời N 2 dòng (lần 3 mục 4: 42 -> 20mm)
  titleH: 265,
  footerH: 34,
} as const;
// Phần giấy trơn giữa hai trục cuộn thư (đo trên ảnh nền, nhận xét CL 017
// mục 1): chữ tiêu đề chỉ nằm trong ô này, rộng tối đa 190mm, hai dòng
// tâm y 145/180mm. posterDraw vẽ đúng hằng số này, script kiểm dùng chung.
export const POSTER_TITLE_ZONE = {
  x0: 1110, x1: 1310, y0: 125, y1: 195, maxTextW: 190, line1Y: 145, line2Y: 180,
} as const;
// Chữ câu đối dọc (CL 017 mục 2): rộng tối đa 62mm, tâm x 74 / 2400-74,
// chữ nằm trong x 42-106 (phải 2294-2358) để nhãn Đời cách mép chữ ≥3mm.
export const POSTER_COUPLET_ZONE = {
  leftCx: 74, rightCx: 2326, maxTextW: 62,
  leftTextX0: 42, leftTextX1: 106, rightTextX0: 2294, rightTextX1: 2358,
} as const;
// Khung Gemini mới 16/12/2026 (4096×2048): rồng+chiếu thư tới y ~255mm,
// câu đối + triện trái x ~70-126mm, phải x ~2274-2330mm, đáy y ~370mm.
// Ô, line và nhãn Đời không vào hai ô chữ này (đã cộng ~3mm hở mỗi phía).
export const POSTER_KHUNG_GEMINI_CAM = [
  { x0: 67, x1: 129, y0: 0, y1: 373 },
  { x0: 2271, x1: 2333, y0: 0, y1: 373 },
] as const;
/** Tâm x nhãn Đời: thường ở giữa làn trái; khung Gemini mà nhãn còn ở tầm chữ
 *  câu đối in sẵn thì dời sang ngay phải chữ (lệnh 032). */
export function genLabelCx(cy: number): number {
  const lane = POSTER_ZONES.coupletLeft + POSTER_ZONES.labelLane / 2;
  if (!KHUNG_IN_CO_SAN_CHU) return lane;
  const cam = POSTER_KHUNG_GEMINI_CAM[0];
  return cy - GEN_LABEL.h / 2 < cam.y1 ? cam.x1 + GEN_LABEL.w / 2 : lane;
}
export const treeZone = () => ({
  x: POSTER_ZONES.coupletLeft + POSTER_ZONES.labelLane,
  y: POSTER_ZONES.titleH,
  w: POSTER_MM.w - POSTER_ZONES.coupletLeft - POSTER_ZONES.labelLane - POSTER_ZONES.coupletRight,
  h: POSTER_MM.h - POSTER_ZONES.titleH - POSTER_ZONES.footerH - POSTER_ZONES.border,
});

export interface PosterLayoutOptions {
  /** Font chữ trong ô. Mặc định 'bevn'. 'semi'/'cond' = Barlow hẹp (font hẹp, giấy phép OFL). */
  font?: PosterFontKey;
  /** Cỡ chữ tên đời 5+ (mm, theo thang Be Vietnam Pro). Mặc định tối thiểu lệnh 011: 5,6. */
  mainFont5?: number;
  /** Cỡ chữ dòng phụ đời 5+ (mm, theo thang Be Vietnam Pro). Mặc định 4,2. */
  subFont5?: number;
  /** Đệm trong ô mỗi bên (mm). Mặc định 1,5 (lần 3 mục 4). */
  padMm?: number;
  /** Phương án B: gấp đời này thành 2 hàng so le. null = không gấp. */
  foldDoi?: number | null;
  /** Khe ngang tối thiểu giữa hai ô cùng dải (mm). */
  gapMm?: number;
  /** Khe dọc giữa hai dải đời cho đường line (mm). */
  lineGapMm?: number;
  /** Khe dọc riêng từng khe đời (nhận xét CL 012 lần 2 mục 3). */
  lineGapByDoi?: Record<number, number>;
  /** Dãn khe cho kín khổ khi đã vừa (bước 3.6). Đo bề ngang cần thì tắt. */
  stretch?: boolean;
  /** Số dòng tên tối đa ô đời 3–4 (bề rộng theo nội dung). Mặc định 3. */
  earlyNameLines?: number;
  /** Khối dọc cao hơn mức này (mm) thì chia 2 cột (bước 3.4). */
  blockSplitHeightMm?: number;
  /** Lệnh 023 "ô dọc sang ô ngang": tên in một dòng (ô ngang).
   *  'early' = đời 1–4; 'all' = mọi đời (ô chuẩn đời 5+ rộng theo tên dài nhất).
   *  Bộ chọn phương án chỉ dùng khi vẫn vừa khổ, không thì giữ ô cũ. */
  oneLineNames?: 'early' | 'all';
  /** Lệnh 023: phóng chữ mọi đời (≥1) khi họ ít người, cây còn thừa khổ. */
  textScale?: number;
  /** Anh Hán 16/12: ô ngang đời 1–4, tận dụng bề ngang phóng chữ riêng
   *  4 đời đầu (≥1). Khoảng cách dòng giữ nguyên (lineHeightMm) nên
   *  chiều cao ô không đổi so với ô ngang cỡ chữ thường. */
  earlyTextScale?: number;
}

// Giữ chiều cao chữ hoa như Be Vietnam Pro: cỡ em nhân capHeight(BeVN)/capHeight(font).
// Barlow cap 0,70em, BeVN 0,74em -> nhân 0,74/0,70 (tên đời 5+: 5,6 -> 5,92mm; phụ 4,2 -> 4,44mm).
export const fontScale = (o?: PosterLayoutOptions) =>
  POSTER_FONTS.bevn.capHeightEm / POSTER_FONTS[o?.font ?? 'bevn'].capHeightEm;
/** Lệnh 023: phóng chữ theo textScale; đời trên vốn chữ to nên phóng ít hơn
 *  (đời 1–2 tối đa 1,2 lần, đời 3–4 tối đa 1,5 lần) để các đời cân nhau. */
const textGrow = (doi: number, o?: PosterLayoutOptions) => {
  const t = o?.textScale ?? 1;
  const base = doi <= 2 ? Math.min(t, 1.2) : doi <= 4 ? Math.min(t, 1.5) : t;
  return doi <= 4 ? base * (o?.earlyTextScale ?? 1) : base;
};
// Lệnh 028 (mang từ -Ocach 015 lần 3 sửa 2, anh Hán đã duyệt): cỡ chữ các đời
// gần đều. Đời 1–2 chỉ lớn hơn đời 5+ khoảng 1/3, đời 3–4 khoảng 1/6 (trước
// là 15/10mm, gấp 2,7 lần) nên hàng đời trên thấp lại, 385 người vừa 120×240.
export const fontMainMm = (doi: number, o?: PosterLayoutOptions) => {
  const base = o?.mainFont5 ?? 5.6;
  return (doi <= 2 ? base * 4 / 3 : doi <= 4 ? base * 7 / 6 : base) * fontScale(o) * textGrow(doi, o);
};
export const fontSubMm = (doi: number, o?: PosterLayoutOptions) => {
  const base = o?.subFont5 ?? 4.2;
  return (doi <= 2 ? base * 5 / 4 : doi <= 4 ? base * 9 / 8 : base) * fontScale(o) * textGrow(doi, o);
};
// Cỡ chữ tối thiểu (mm chiều cao em) theo lệnh 011 bước 4. Không vẽ nhỏ hơn
// (trừ phương án D truyền qua PosterLayoutOptions).
export const FONT_MM = {
  main: (doi: number) => fontMainMm(doi),
  sub: (doi: number) => fontSubMm(doi),
} as const;
export const MIN_GAP_MM = 4; // khoảng cách tối thiểu giữa hai ô (lần 3 mục 4: 5 -> 4mm)
export const PAD_MM = 1.5; // đệm trong ô mỗi bên (lần 3 mục 4: 2 -> 1,5mm)
export const MIN_LINE_GAP_MM = 25; // khe line giữa hai đời
const FOLD_ROW_GAP_MM = 12; // khe giữa 2 hàng khi gấp một đời (phương án B)
const LINE_HALF_RESERVE_MM = 2.5; // cột dự trữ cho đường dọc xuyên dải khi gấp

// Đo chữ bằng bảng advance width của font thật (posterFonts.ts, trích bằng
// opentype.js từ đúng file font canvas vẽ). Bỏ CHAR_W ước lượng (lần 3 mục 1).
export function textWidthMm(text: string, fontMm: number, o?: PosterLayoutOptions): number {
  const spec = POSTER_FONTS[o?.font ?? 'bevn'];
  let em = 0;
  for (const ch of text) em += spec.widths[ch] ?? spec.widths[ch.toUpperCase()] ?? spec.defaultEm;
  return em * fontMm;
}
export function wrapWords(text: string, fontMm: number, innerW: number, o?: PosterLayoutOptions): string[] {
  const lines: string[] = [];
  let cur = '';
  for (const word of text.trim().split(/\s+/).filter(Boolean)) {
    const next = cur ? `${cur} ${word}` : word;
    if (cur && textWidthMm(next, fontMm, o) > innerW) { lines.push(cur); cur = word; }
    else cur = next;
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}

export const isStandaloneDau = (m: Member) =>
  m.vai_tro === 'vo_dau' && !String(m.id_chong || '').trim() && Boolean(String(m.id_bo || '').trim());
const isMain = (m: Member) => m.vai_tro !== 'vo_dau' || isStandaloneDau(m);

const yearOf = (v: string) => String(v || '').match(/\b(1[6-9]\d{2}|20\d{2})\b/)?.[1] ?? '';
/** Lệnh 028 (anh 15/12: "Bản in cũng chỉ năm"): chỉ in năm mất, không in ngày/tháng.
 *  Ngày mất âm lịch đã ở pill ngày giỗ. */
function deathText(v: string): string {
  return yearOf(String(v || '').trim());
}
/** Lệnh 028: chỉ dùng để ĐO bề rộng ô, giữ đúng khổ ô đã chốt (trước 028 ô rộng
 *  theo ngày mất đủ "19/8/1903"). Nếu đo theo năm thì ô hẹp lại, tên xuống dòng
 *  nhiều hơn và cây cao vượt khổ. Không in chuỗi này. */
function deathTextDo(v: string): string {
  const t = String(v || '').trim();
  let m = t.match(/(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(1[6-9]\d{2}|20\d{2})/);
  if (m) return `${Number(m[1])}/${Number(m[2])}/${m[3]}`;
  m = t.match(/(1[6-9]\d{2}|20\d{2})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${Number(m[3])}/${Number(m[2])}/${m[1]}`;
  return yearOf(t);
}
/** Ngày giỗ âm "24/01" (2 chữ số ngày/tháng), rỗng nếu không rõ. */
export function posterGioText(v: string): string {
  const m = String(v || '').match(/(\d{1,2})\s*[/.-]\s*(\d{1,2})/);
  if (!m) return '';
  const d = Number(m[1]), mo = Number(m[2]);
  if (!d || !mo || d > 30 || mo > 12) return '';
  return `${String(d).padStart(2, '0')}/${String(mo).padStart(2, '0')}`;
}

/**
 * Dòng ngày tháng trên bản in:
 * "1868 – 1903" (năm sinh – năm mất; lệnh 028: ngày mất đủ cũng chỉ in năm),
 * "1975 –" (còn sống / chưa rõ năm mất), "– 1903" (thiếu năm sinh).
 * Không có năm nào: ngày giỗ âm "24/01". Không có gì: rỗng, không ghi "?".
 */
export function posterLifeParts(m: Member, deDo = false): string[] {
  const yB = yearOf(m.nam_sinh);
  const dM = deDo ? deathTextDo(m.ngay_mat) : deathText(m.ngay_mat);
  if (yB && dM) return [`${yB} –`, dM];
  if (yB) return [`${yB} –`];
  if (dM) return [`– ${dM}`];
  const gio = m.trang_thai === 'con_song' ? '' : posterGioText(m.ngay_gio_am);
  return gio ? [gio] : [];
}
export function posterLifeText(m: Member, deDo = false): string {
  const p = posterLifeParts(m, deDo);
  return p.length === 2 ? `${p[0]} ${p[1]}` : (p[0] ?? '');
}
const isMartyr = (m: Member) => /LIỆT\s*S[ỸĨ]/i.test(String(m.ghi_chu || '').normalize('NFC').toUpperCase());
/** Dòng nhà chồng của con gái ("Lấy chồng bên nhà ông …"), lấy nguyên văn. */
const husbandNote = (m: Member) =>
  m.vai_tro === 'con_gai' ? String(m.thong_tin_chong || '').trim() : '';

export interface PosterTextLine {
  text: string;
  fontMm: number;
  kind: 'main' | 'wife' | 'life' | 'placeholder' | 'note' | 'martyr';
  memberId: string;
  /** Khoảng trống thêm phía trên dòng này (mm), vd ngăn cách vợ / người trong khối. */
  gapBeforeMm: number;
  /** Chiều cao dòng (mm). Mặc định fontMm × 1,25; đời 1–4 phóng chữ
   *  (earlyTextScale) thì giữ bằng cỡ thường để ô không cao thêm. */
  lineHeightMm?: number;
}

/** Các dòng chữ trong ô một người chính (+ vợ), tên xuống dòng theo từ. */
export function personTextLines(m: Member, wives: Member[], innerW: number, o?: PosterLayoutOptions): PosterTextLine[] {
  const fm = fontMainMm(m.doi, o);
  const fs = fontSubMm(m.doi, o);
  const lines: PosterTextLine[] = [];
  if (isStandaloneDau(m)) {
    for (const t of wrapWords('- CHƯA RÕ CHỒNG', fm, innerW, o))
      lines.push({ text: t, fontMm: fm, kind: 'placeholder', memberId: m.id, gapBeforeMm: 0 });
    wrapWords(m.ho_ten.toUpperCase(), fs, innerW, o).forEach((t, i) =>
      lines.push({ text: t, fontMm: fs, kind: 'wife', memberId: m.id, gapBeforeMm: i === 0 ? 1 : 0 }));
  } else {
    for (const t of wrapWords(m.ho_ten.toUpperCase(), fm, innerW, o))
      lines.push({ text: t, fontMm: fm, kind: 'main', memberId: m.id, gapBeforeMm: 0 });
  }
  // Ngày tháng: một dòng nếu vừa ô, không thì xuống dòng sau dấu "–".
  const pushLife = (p: Member) => {
    const whole = posterLifeText(p);
    if (!whole) return;
    const parts = textWidthMm(whole, fs, o) <= innerW + 0.01 ? [whole] : posterLifeParts(p);
    parts.forEach((t, i) =>
      lines.push({ text: t, fontMm: fs, kind: 'life', memberId: p.id, gapBeforeMm: i === 0 ? 0.5 : 0 }));
  };
  pushLife(m);
  if (isMartyr(m)) lines.push({ text: 'LIỆT SỸ', fontMm: fs, kind: 'martyr', memberId: m.id, gapBeforeMm: 0.5 });
  const note = husbandNote(m);
  if (note)
    wrapWords(note.toUpperCase(), fs, innerW, o).forEach((t, i) =>
      lines.push({ text: t, fontMm: fs, kind: 'note', memberId: m.id, gapBeforeMm: i === 0 ? 0.5 : 0 }));
  for (const wife of wives) {
    wrapWords(wife.ho_ten.toUpperCase(), fs, innerW, o).forEach((t, i) =>
      lines.push({ text: t, fontMm: fs, kind: 'wife', memberId: wife.id, gapBeforeMm: i === 0 ? 1.5 : 0 }));
    pushLife(wife);
  }
  const early = m.doi <= 4 ? (o?.earlyTextScale ?? 1) : 1;
  if (early !== 1) for (const l of lines) l.lineHeightMm = (l.fontMm * 1.25) / early;
  return lines;
}

const linesHeightMm = (lines: PosterTextLine[]) =>
  4 + lines.reduce((s, l) => s + (l.lineHeightMm ?? l.fontMm * 1.25) + l.gapBeforeMm, 0); // đệm trên/dưới 2+2

export function buildPosterTree(members: Member[]) {
  const main = members.filter(isMain);
  const ids = new Set(main.map((m) => m.id));
  const byId = new Map(members.map((m) => [m.id, m]));
  const wivesOf = new Map<string, Member[]>();
  for (const m of members) {
    if (m.vai_tro === 'vo_dau' && m.id_chong && ids.has(m.id_chong)) {
      const a = wivesOf.get(m.id_chong) ?? []; a.push(m); wivesOf.set(m.id_chong, a);
    }
  }
  for (const a of wivesOf.values()) a.sort((x, y) => x.thu_tu - y.thu_tu || x.id.localeCompare(y.id));
  const childrenOf = new Map<string, Member[]>();
  for (const m of main) {
    if (m.id_bo && ids.has(m.id_bo) && m.id_bo !== m.id) {
      const a = childrenOf.get(m.id_bo) ?? []; a.push(m); childrenOf.set(m.id_bo, a);
    }
  }
  // Anh chị em theo thu_tu; con dâu chưa rõ chồng xếp cuối (chuẩn 13/12).
  for (const a of childrenOf.values())
    a.sort((x, y) => Number(isStandaloneDau(x)) - Number(isStandaloneDau(y)) || x.thu_tu - y.thu_tu || x.id.localeCompare(y.id));
  const roots = main
    .filter((m) => !m.id_bo || !ids.has(m.id_bo))
    .sort((a, b) => a.doi - b.doi || a.thu_tu - b.thu_tu || a.id.localeCompare(b.id));
  return { main, wivesOf, childrenOf, roots, byId };
}

/** Từ/dòng dài nhất quyết định ô chuẩn đời 5+ (đo font thật). */
export function longestStdWord(members: Member[], o?: PosterLayoutOptions) {
  let word = '', mm = 0;
  const consider = (t: string, f: number) => {
    const w = textWidthMm(t, f, o);
    if (w > mm) { mm = w; word = t; }
  };
  const pieces = (t: string) => (o?.oneLineNames === 'all' ? [t.toUpperCase()] : t.toUpperCase().split(/\s+/));
  for (const m of members) {
    if (m.doi < 5) continue;
    if (m.vai_tro !== 'vo_dau' || isStandaloneDau(m))
      for (const w of pieces(m.ho_ten)) consider(w, fontMainMm(5, o));
    if (m.vai_tro === 'vo_dau')
      for (const w of pieces(m.ho_ten)) consider(w, fontSubMm(5, o));
    for (const part of o?.oneLineNames === 'all' ? [posterLifeText(m, true)] : posterLifeParts(m, true)) if (part) consider(part, fontSubMm(5, o)); // 028: đo như cũ
    for (const w of husbandNote(m).toUpperCase().split(/\s+/)) if (w) consider(w, fontSubMm(5, o));
    if (isMartyr(m)) consider('LIỆT SỸ', fontSubMm(5, o));
  }
  return { word, mm };
}

/** Bề rộng ô chuẩn đời 5+: từ dài nhất ở cỡ chữ đang xét + đệm mỗi bên, làm tròn lên 0,5mm. */
export function stdBoxWidth5(members: Member[], o?: PosterLayoutOptions): number {
  return Math.ceil((longestStdWord(members, o).mm + 2 * (o?.padMm ?? PAD_MM)) * 2) / 2;
}

/** Bề rộng ô một người: đời 5+ dùng ô chuẩn; đời 1–4 rộng theo nội dung. */
export function boxWidthMm(m: Member, wives: Member[], stdW: number, o?: PosterLayoutOptions): number {
  if (m.doi >= 5) return stdW;
  const fm = fontMainMm(m.doi, o);
  const fs = fontSubMm(m.doi, o);
  const longestWord = (text: string, f: number) =>
    Math.max(0, ...text.split(/\s+/).map((w) => textWidthMm(w, f, o)));
  // Tên chính tối đa 3 dòng (đời 1–2 tối đa 2 dòng cho cân đối), tên vợ tối đa 2 dòng.
  let inner = Math.max(
    longestWord(m.ho_ten, fm),
    textWidthMm(m.ho_ten.toUpperCase(), fm, o) / (o?.oneLineNames ? 1 : m.doi <= 2 ? 2 : (o?.earlyNameLines ?? 3)),
    textWidthMm(posterLifeText(m, true), fs, o), // 028: đo như cũ
  );
  if (isStandaloneDau(m)) inner = Math.max(inner, longestWord('- CHƯA RÕ CHỒNG', fm));
  if (isMartyr(m)) inner = Math.max(inner, textWidthMm('LIỆT SỸ', fs, o));
  const note = husbandNote(m).toUpperCase();
  if (note) inner = Math.max(inner, longestWord(note, fs), textWidthMm(note, fs, o) / (o?.oneLineNames ? 1 : 2));
  for (const wife of wives)
    inner = Math.max(inner, longestWord(wife.ho_ten, fs), textWidthMm(wife.ho_ten.toUpperCase(), fs, o) / (o?.oneLineNames ? 1 : 2), textWidthMm(posterLifeText(wife, true), fs, o));
  return Math.ceil((inner + 2 * (o?.padMm ?? PAD_MM)) * 2) / 2;
}

export function boxHeightMm(m: Member, wives: Member[], w: number, o?: PosterLayoutOptions): number {
  return linesHeightMm(personTextLines(m, wives, w - 2 * (o?.padMm ?? PAD_MM), o));
}

/** Số cột lá: trước gom và sau gom anh em liền nhau không con thành khối dọc. */
export function leafColumns(members: Member[], group: boolean): number {
  const { childrenOf, roots } = buildPosterTree(members);
  const width = (m: Member): number => {
    const ch = childrenOf.get(m.id) ?? [];
    if (!ch.length) return 1;
    let total = 0, i = 0;
    while (i < ch.length) {
      // Suất đinh đời 1–4 luôn ô riêng; đời 5+ giữ gom anh em không con
      // như chuẩn cũ để vừa khổ (tách hết suất đinh: needW 291,7cm > 216cm).
      // (vd hai suất đinh đời 4 không gộp chung khung);
      // con dâu chưa rõ chồng cũng ô riêng cuối (chuẩn 13/12).
      if (group && (ch[i].vai_tro === 'con_gai' || (ch[i].doi >= 5 && !isStandaloneDau(ch[i]))) && !(childrenOf.get(ch[i].id)?.length)) {
        let j = i;
        while (j < ch.length && (ch[j].vai_tro === 'con_gai' || (ch[j].doi >= 5 && !isStandaloneDau(ch[j]))) && !(childrenOf.get(ch[j].id)?.length)) j++;
        total += 1; i = j;
      } else { total += width(ch[i]); i++; }
    }
    return total;
  };
  return roots.reduce((s, r) => s + width(r), 0);
}

// ---------------------------------------------------------------------------
// Xếp thật contour từng dải đời (bước 3 lệnh 011, lần 2).
// ---------------------------------------------------------------------------

export interface PosterBox {
  /** id người chính đầu tiên của ô/khối. */
  id: string;
  member: Member;
  wives: Member[];
  /** Mọi người chính trong ô/khối (khối dọc: nhiều người, theo thu_tu). */
  persons: { member: Member; wives: Member[] }[];
  kind: 'box' | 'block';
  x: number; y: number; w: number; h: number; doi: number;
  /** Hàng khi gấp đời (0/1); 0 nếu không gấp. */
  foldRow: number;
  parentId: string | null;
  textLines: PosterTextLine[];
  /** Y bắt đầu của từng người trong khối (mm, tuyệt đối trên khổ). */
  personTops: number[];
}
export interface PosterLine {
  parentId: string;
  childIds: string[];
  /** Đoạn gấp khúc: [dọc cha, ngang bus, dọc từng con]. */
  segments: { x1: number; y1: number; x2: number; y2: number }[];
  busY: number;
  busX0: number;
  busX1: number;
  /** Con nối theo mẹ (cha/mẹ là con_gai): vẽ đứt nét cam như màn hình. */
  motherLink: boolean;
}
export interface PosterBand { doi: number; foldRow: number; y: number; h: number }
/** Vòng nhãn "Đời N" (bán kính 9mm) — toạ độ dùng chung vẽ + script kiểm. */
/** Nhãn đời ô ngang một dòng "ĐỜI N" (lệnh 023): rộng w, cao h, tâm (cx,cy).
 *  r = w/2 giữ cho script kiểm cũ đo khoảng hở với câu đối. */
export interface PosterLabel { doi: number; cx: number; cy: number; r: number; w: number; h: number }
/** Kích thước nhãn đời ô ngang (mm), dùng chung bản in và phả đồ. */
export const GEN_LABEL = { w: 18, h: 9, fontMm: 4.6, radiusMm: 2 } as const;

/** Nhãn đời (hình chữ nhật) có chạm ô hay đoạn line nào không. */
export function genLabelHits(
  cx: number, cy: number,
  boxes: { x: number; y: number; w: number; h: number }[],
  segs: { x1: number; y1: number; x2: number; y2: number }[],
): { box: number; line: number } {
  const x0 = cx - GEN_LABEL.w / 2, x1 = cx + GEN_LABEL.w / 2;
  const y0 = cy - GEN_LABEL.h / 2, y1 = cy + GEN_LABEL.h / 2;
  const box = boxes.filter((b) => b.x < x1 - 0.01 && b.x + b.w > x0 + 0.01 && b.y < y1 - 0.01 && b.y + b.h > y0 + 0.01).length;
  const line = segs.filter((sg) => {
    const n = Math.max(2, Math.ceil(Math.hypot(sg.x2 - sg.x1, sg.y2 - sg.y1) / 0.5));
    for (let i = 0; i <= n; i++) {
      const px = sg.x1 + ((sg.x2 - sg.x1) * i) / n, py = sg.y1 + ((sg.y2 - sg.y1) * i) / n;
      if (px > x0 - 0.5 && px < x1 + 0.5 && py > y0 - 0.5 && py < y1 + 0.5) return true;
    }
    return false;
  }).length;
  return { box, line };
}
/**
 * Huy hiệu số đời trên đầu mỗi khung phả đồ trực quan (bổ sung 012):
 * tròn đỏ đường kính 5mm, chỉ ghi số đời; tâm cách mép trái khung 2,5mm,
 * đáy cách mép trên khung 0,5mm. Khối xếp chồng chỉ một huy hiệu.
 * Toạ độ suy từ khung, không đổi bố cục/line/khổ/cỡ chữ.
 */
export const POSTER_BADGE = { r: 2.5, cxFromLeftMm: 2.5, bottomGapMm: 0.5 } as const;
export interface PosterBadge { boxId: string; doi: number; cx: number; cy: number; r: number }
export interface PosterLayout {
  boxes: PosterBox[];
  lines: PosterLine[];
  bands: PosterBand[];
  labels: PosterLabel[];
  badges: PosterBadge[];
  zone: ReturnType<typeof treeZone>;
  stdBoxW5: number;
  /** Bề ngang thật của cây sau xếp: maxX − minX của mọi ô/khối (mm). */
  needW: number;
  haveW: number;
  needH: number;
  haveH: number;
  fits: boolean;
  minX: number;
  maxX: number;
  /** Số ô/khối theo đời (khối dọc tính 1 cột). */
  colsByDoi: Record<number, number>;
  /** Số cột chiếm chỗ ở dải đời đó, kể cả khối đời trên kéo xuống. */
  occupiedByDoi: Record<number, number>;
  /** Bề ngang span (maxX−minX) của riêng các ô/khối thuộc đời đó. */
  spanByDoi: Record<number, number>;
  /** Đời quyết định bề ngang: số cột chiếm dải nhiều nhất (span tổ tiên trải
   * khắp cây nên không dùng span); kèm đời chạm mép trái/phải nhất. */
  decidingDoi: number;
  minXDoi: number;
  maxXDoi: number;
  blockCount: number;
  maxBlockPersons: number;
  gapMm: number;
  lineGapMm: number;
  lineGapByDoi: Record<number, number>;
  font: PosterFontKey;
  /** Từ dài nhất quyết định ô chuẩn đời 5+ (đo font thật). */
  longestWord: { word: string; mm: number };
  /** Đời chặn bề ngang (lần 3 mục 2): mỗi lần ghép anh em, dải cho shift lớn
   * nhất được ghi 1 lần chặn + số mm biên nó ép vượt mọi dải khác. */
  blocking: { doi: number; count: number; mm: number }[];
  /** Ô/khối ở mép trái/phải nhất của cây (không ghi tên). */
  edgeLeft: { doi: number; kind: 'box' | 'block'; w: number; persons: number; hasChildren: boolean };
  edgeRight: { doi: number; kind: 'box' | 'block'; w: number; persons: number; hasChildren: boolean };
}

interface Node {
  persons: { member: Member; wives: Member[] }[];
  kind: 'box' | 'block';
  doi: number;
  foldRow: number;
  w: number;
  h: number;
  children: Node[];
  parent: Node | null;
  /** Tâm ngang tương đối trong cây con của chính nó (gốc cây con = 0). */
  relCx: number;
  /** Contour trái/phải theo chỉ số dải tuyệt đối, tương đối relCx; null = không chiếm. */
  left: (number | null)[];
  right: (number | null)[];
}

function layoutOnce(members: Member[], o: PosterLayoutOptions): PosterLayout {
  const gap = o.gapMm ?? MIN_GAP_MM;
  const lineGap = o.lineGapMm ?? MIN_LINE_GAP_MM;
  const lineGapFor = (doi: number) => o.lineGapByDoi?.[doi] ?? lineGap;
  const foldDoi = o.foldDoi ?? null;
  const zone = treeZone();
  const { main, wivesOf, childrenOf, roots } = buildPosterTree(members);
  const stdW = stdBoxWidth5(members, o);
  const maxDoi = Math.max(...main.map((m) => m.doi));
  const minDoi = Math.min(...main.map((m) => m.doi));

  const personBox = (m: Member) => {
    const wives = wivesOf.get(m.id) ?? [];
    const w = boxWidthMm(m, wives, stdW, o);
    return { member: m, wives, w, h: boxHeightMm(m, wives, w, o) };
  };
  const cache = new Map<string, ReturnType<typeof personBox>>();
  const pb = (m: Member) => {
    let v = cache.get(m.id);
    if (!v) { v = personBox(m); cache.set(m.id, v); }
    return v;
  };
  const hasKids = (m: Member) => (childrenOf.get(m.id)?.length ?? 0) > 0;

  // Gom anh em liền nhau không con thành khối dọc (không đảo thứ tự).
  // Khối 1 người = ô thường. Trả danh sách nhóm con của một cha.
  // Con dâu chưa rõ chồng KHÔNG bao giờ gom: luôn ô riêng "- CHƯA RÕ CHỒNG"
  // xếp cuối anh chị em (chuẩn 13/12) — sửa lỗi gộp chung với chị gái kề
  // (con dâu chưa rõ chồng đời 3 bị gộp vào ô người khác).
  const childGroups = (parent: Member): Member[][] => {
    const kids = childrenOf.get(parent.id) ?? [];
    const groups: Member[][] = [];
    let i = 0;
    while (i < kids.length) {
      // Suất đinh đời 1–4 ô riêng; đời 5+ gom như cũ.
      if ((kids[i].vai_tro === 'con_gai' || (kids[i].doi >= 5 && !isStandaloneDau(kids[i]))) && !hasKids(kids[i])) {
        let j = i;
        while (j < kids.length && (kids[j].vai_tro === 'con_gai' || (kids[j].doi >= 5 && !isStandaloneDau(kids[j]))) && !hasKids(kids[j])) j++;
        groups.push(kids.slice(i, j));
        i = j;
      } else { groups.push([kids[i]]); i++; }
    }
    return groups;
  };
  const blockHeight = (group: Member[]) =>
    group.reduce((s, m) => s + pb(m).h, 0) + (group.length - 1) * 2;
  const blockWidth = (group: Member[]) => Math.max(...group.map((m) => pb(m).w));

  // Dải đời: cao = ô cao nhất của đời (không tính khối dọc) + khe line.
  // Gấp đời: thêm một dải hàng 2 cùng chiều cao ngay dưới hàng 1.
  // Người nằm trong khối dọc nhiều người không tính vào chiều cao dải đời.
  const inBlock = new Set<string>();
  for (const parent of main)
    for (const g of childGroups(parent))
      if (g.length > 1) for (const m of g) inBlock.add(m.id);
  const bandH = new Map<number, number>();
  for (let d = minDoi; d <= maxDoi; d++) {
    const singles = main.filter((m) => m.doi === d && !inBlock.has(m.id));
    const pool = singles.length ? singles : main.filter((m) => m.doi === d);
    bandH.set(d, Math.max(10, ...pool.map((m) => pb(m).h)));
  }
  interface Slot { doi: number; foldRow: number; y: number; h: number }
  const slots: Slot[] = [];
  {
    let y = 0;
    for (let d = minDoi; d <= maxDoi; d++) {
      slots.push({ doi: d, foldRow: 0, y, h: bandH.get(d)! });
      y += bandH.get(d)!;
      if (d === foldDoi) {
        y += FOLD_ROW_GAP_MM;
        slots.push({ doi: d, foldRow: 1, y, h: bandH.get(d)! });
        y += bandH.get(d)!;
      }
      if (d < maxDoi) y += lineGapFor(d);
    }
  }
  const slotIndex = (doi: number, foldRow: number) =>
    slots.findIndex((s) => s.doi === doi && s.foldRow === foldRow);
  const bandsTotalH = slots.length ? slots[slots.length - 1].y + slots[slots.length - 1].h : 0;
  const blockingMap = new Map<number, { count: number; mm: number }>();
  const recordBlocking = (slotIdx: number, marginalMm: number) => {
    const doi = slots[slotIdx].doi;
    const cur = blockingMap.get(doi) ?? { count: 0, mm: 0 };
    cur.count += 1;
    cur.mm += Math.max(0, marginalMm);
    blockingMap.set(doi, cur);
  };

  // Khối quá dài (kéo tới gần chân vùng cây) chia 2 cột cạnh nhau.
  const splitGroup = (group: Member[]): Member[][] => {
    if (group.length < 2) return [group];
    const doi = group[0].doi;
    const avail = zone.h - slots[slotIndex(doi, 0)].y;
    if (blockHeight(group) <= avail && blockHeight(group) <= (o.blockSplitHeightMm ?? Infinity)) return [group];
    const half = Math.ceil(group.length / 2);
    return [group.slice(0, half), group.slice(half)];
  };

  const buildNode = (group: Member[], parent: Node | null, foldRow: number): Node => {
    const head = group[0];
    const kind: Node['kind'] = group.length > 1 ? 'block' : 'box';
    const w = blockWidth(group);
    const h = kind === 'block' ? blockHeight(group) : pb(head).h;
    const node: Node = {
      persons: group.map((m) => ({ member: m, wives: wivesOf.get(m.id) ?? [] })),
      kind, doi: head.doi, foldRow, w, h,
      children: [], parent, relCx: 0,
      left: new Array(slots.length).fill(null),
      right: new Array(slots.length).fill(null),
    };
    if (kind === 'box' && hasKids(head)) {
      let childIdx = 0;
      for (const g of childGroups(head)) {
        for (const sub of splitGroup(g)) {
          const row = sub[0].doi === foldDoi ? childIdx % 2 : 0;
          node.children.push(buildNode(sub, node, row));
          childIdx++;
        }
      }
    }
    // Contour của chính ô/khối: mọi dải mà nó chiếm (khối kéo xuống tính đủ).
    const mySlot = slotIndex(node.doi, foldRow);
    const top = slots[mySlot].y;
    const bottom = top + h;
    for (let s = 0; s < slots.length; s++) {
      const sl = slots[s];
      // Chiếm dải nếu thân ô/khối cắt dải, hoặc đáy khối lấn quá giữa khe
      // line phía trên dải (bus ngang ở giữa khe không được cắt khối).
      const expandedTop = sl.y - (s > 0 ? (sl.y - (slots[s - 1].y + slots[s - 1].h)) / 2 : 0);
      if (bottom > expandedTop && top < sl.y + sl.h) {
        node.left[s] = -w / 2;
        node.right[s] = w / 2;
      }
    }
    // Gấp đời: đường dọc xuyên dải kề phải có cột dự trữ để ô hàng kia
    // không đè lên line (con hàng 2: line từ bus trên xuyên hàng 1;
    // cha hàng 1 có con: line xuống bus dưới xuyên hàng 2).
    if (foldDoi !== null && node.doi === foldDoi) {
      if (foldRow === 1) {
        const s = slotIndex(foldDoi, 0);
        node.left[s] = Math.min(node.left[s] ?? Infinity, -LINE_HALF_RESERVE_MM);
        node.right[s] = Math.max(node.right[s] ?? -Infinity, LINE_HALF_RESERVE_MM);
      } else if (node.children.length) {
        const s = slotIndex(foldDoi, 1);
        node.left[s] = Math.min(node.left[s] ?? Infinity, -LINE_HALF_RESERVE_MM);
        node.right[s] = Math.max(node.right[s] ?? -Infinity, LINE_HALF_RESERVE_MM);
      }
    }
    if (!node.children.length) return node;

    // Xếp con trái→phải bằng contour từng dải: con sau dịch phải vừa đủ
    // để contour trái của nó cách contour phải đã xếp ≥ khe tối thiểu
    // ở MỌI dải cả hai cùng chiếm. Nhờ vậy lá đời nông chỉ chiếm bề ngang
    // ở đời của nó, nhánh bên cạnh dàn con cháu vào chỗ trống bên dưới.
    const offsets: number[] = [0];
    const mergedL: (number | null)[] = node.children[0].left.slice();
    const mergedR: (number | null)[] = node.children[0].right.slice();
    for (let i = 1; i < node.children.length; i++) {
      const child = node.children[i];
      let shift = -Infinity, second = -Infinity, argSlot = -1;
      for (let s = 0; s < slots.length; s++) {
        if (mergedR[s] !== null && child.left[s] !== null) {
          const need = mergedR[s]! + gap - child.left[s]!;
          if (need > shift) { second = shift; shift = need; argSlot = s; }
          else if (need > second) second = need;
        }
      }
      if (argSlot >= 0) recordBlocking(argSlot, Number.isFinite(second) ? shift - second : 0);
      if (!Number.isFinite(shift)) shift = offsets[i - 1] + gap;
      offsets.push(shift);
      for (let s = 0; s < slots.length; s++) {
        if (child.left[s] !== null)
          mergedL[s] = mergedL[s] === null ? child.left[s]! + shift : Math.min(mergedL[s]!, child.left[s]! + shift);
        if (child.right[s] !== null)
          mergedR[s] = mergedR[s] === null ? child.right[s]! + shift : Math.max(mergedR[s]!, child.right[s]! + shift);
      }
    }
    // Cha nằm giữa trên các con (trung điểm tâm con đầu–con cuối).
    const mid = (offsets[0] + offsets[offsets.length - 1]) / 2;
    node.children.forEach((c, i) => { c.relCx = offsets[i] - mid; });
    for (let s = 0; s < slots.length; s++) {
      if (mergedL[s] !== null)
        node.left[s] = node.left[s] === null ? mergedL[s]! - mid : Math.min(node.left[s]!, mergedL[s]! - mid);
      if (mergedR[s] !== null)
        node.right[s] = node.right[s] === null ? mergedR[s]! - mid : Math.max(node.right[s]!, mergedR[s]! - mid);
    }
    return node;
  };

  // Gốc: thường chỉ Cụ Tổ; gốc phụ (con dâu chưa rõ chồng bố ngoài phạm vi…)
  // xếp cạnh nhau bằng contour như anh em.
  const rootNodes = roots.map((r) => buildNode([r], null, 0));
  const rootOffsets: number[] = [0];
  if (rootNodes.length) {
    const accR: (number | null)[] = rootNodes[0].right.slice();
    for (let i = 1; i < rootNodes.length; i++) {
      const rt = rootNodes[i];
      let shift = -Infinity, second = -Infinity, argSlot = -1;
      for (let s = 0; s < slots.length; s++)
        if (accR[s] !== null && rt.left[s] !== null) {
          const need = accR[s]! + gap * 2 - rt.left[s]!;
          if (need > shift) { second = shift; shift = need; argSlot = s; }
          else if (need > second) second = need;
        }
      if (argSlot >= 0) recordBlocking(argSlot, Number.isFinite(second) ? shift - second : 0);
      if (!Number.isFinite(shift)) shift = rootOffsets[i - 1] + gap * 2;
      rootOffsets.push(shift);
      for (let s = 0; s < slots.length; s++)
        if (rt.right[s] !== null)
          accR[s] = accR[s] === null ? rt.right[s]! + shift : Math.max(accR[s]!, rt.right[s]! + shift);
    }
  }

  // Đặt toạ độ tuyệt đối (tạm, gốc cây tại 0), rồi dịch vào vùng cây.
  interface Placed { node: Node; cx: number }
  const placed: Placed[] = [];
  const place = (node: Node, cx: number) => {
    placed.push({ node, cx });
    for (const c of node.children) place(c, cx + c.relCx);
  };
  rootNodes.forEach((r, i) => place(r, rootOffsets[i]));

  let minX = Infinity, maxX = -Infinity, maxBottom = 0;
  for (const { node, cx } of placed) {
    minX = Math.min(minX, cx - node.w / 2);
    maxX = Math.max(maxX, cx + node.w / 2);
    maxBottom = Math.max(maxBottom, slots[slotIndex(node.doi, node.foldRow)].y + node.h);
  }
  const needW = maxX - minX;
  const needH = Math.max(bandsTotalH, maxBottom);
  const fits = needW <= zone.w && needH <= zone.h;
  // Căn giữa ngang trong vùng cây khi vừa; không vừa thì sát mép trái vùng.
  const ox = zone.x - minX + (needW <= zone.w ? (zone.w - needW) / 2 : 0);
  const oy = zone.y;
  // Chỉ căn ô Cụ Tổ (gốc duy nhất) vào giữa vùng cây,
  // không dịch đời 2–3 hay phần dưới đang đúng. Line nối xuống đời 2
  // tự chỉnh theo vì vẽ từ tâm ô cha; huy hiệu số đời suy từ khung.
  if (rootNodes.length === 1) {
    const rootPlaced = placed.find((p) => p.node === rootNodes[0]);
    if (rootPlaced) rootPlaced.cx = zone.x + zone.w / 2 - ox;
  }

  const boxes: PosterBox[] = placed.map(({ node, cx }) => {
    const x = cx - node.w / 2 + ox;
    const y = slots[slotIndex(node.doi, node.foldRow)].y + oy;
    const textLines: PosterTextLine[] = [];
    const personTops: number[] = [];
    let cursor = y;
    node.persons.forEach((p, i) => {
      if (i > 0) cursor += 2;
      personTops.push(cursor);
      const lines = personTextLines(p.member, p.wives, node.w - 2 * (o.padMm ?? PAD_MM), o);
      textLines.push(...lines);
      cursor += linesHeightMm(lines);
    });
    return {
      id: node.persons[0].member.id,
      member: node.persons[0].member,
      wives: node.persons[0].wives,
      persons: node.persons,
      kind: node.kind,
      x, y, w: node.w, h: node.h, doi: node.doi, foldRow: node.foldRow,
      parentId: node.parent ? node.parent.persons[0].member.id : null,
      textLines, personTops,
    };
  });
  // Cân tâm từng hàng đời về giữa vùng cây —
  // dịch cứng cả hàng theo đời (giữ thứ tự/khoảng cách trong hàng),
  // kẹp trong vùng cây; Cụ Tổ đã căn giữa hẳn ở trên nên hàng đời 1
  // không dịch thêm. Line vẽ sau bước này nên tự nối theo vị trí mới.
  // Chỉ đời 2: khối xếp chồng đời 3 kéo dài xuống hàng đời 4 và đã sát
  // ô đời 4 đúng khe tối thiểu nên dịch cứng hàng đời 3 sẽ đè ô; tâm
  // hàng đời 3 vốn lệch −46mm, đời 4+ lệch không quá ~31mm.
  for (let d = minDoi + 1; d <= Math.min(maxDoi, minDoi + 1); d++) {
    const row = boxes.filter((b) => b.doi === d);
    if (!row.length) continue;
    const lo = Math.min(...row.map((b) => b.x));
    const hi = Math.max(...row.map((b) => b.x + b.w));
    const dx = Math.max(zone.x - lo, Math.min(zone.x + zone.w - hi, zone.x + zone.w / 2 - (lo + hi) / 2));
    for (const b of row) b.x += dx;
  }
  const boxByNode = new Map<Node, PosterBox>();
  placed.forEach(({ node }, i) => boxByNode.set(node, boxes[i]));

  // Line gấp khúc: đáy cha → giữa khe → ngang qua các con → đỉnh từng con.
  const lines: PosterLine[] = [];
  for (const { node } of placed) {
    if (!node.children.length) continue;
    const pBox = boxByNode.get(node)!;
    const kidBoxes = node.children.map((c) => boxByNode.get(c)!);
    const parentCx = pBox.x + pBox.w / 2;
    const parentBottom = pBox.y + pBox.h;
    // Bus nằm giữa khe ngay trên dải con đầu tiên (con gấp hàng 2: bus vẫn
    // trên hàng 1, đường dọc xuyên hàng 1 qua cột đã dự trữ).
    const firstKidSlot = slots[slotIndex(kidBoxes[0].doi, 0)];
    const kidTop = oy + firstKidSlot.y;
    const kidCxs = kidBoxes.map((b) => b.x + b.w / 2);
    const busX0 = Math.min(parentCx, ...kidCxs);
    const busX1 = Math.max(parentCx, ...kidCxs);
    // Mục 3 nhận xét CL 012 lần 2: khối cao hơn ô bên cạnh kéo đáy xuống
    // gần bus; hạ bus xuống dưới đáy khối cao nhất chồng khoảng ngang
    // của bus ít nhất 6mm (khe đời được chia lại ở layoutPoster để bus
    // vẫn cách nóc hàng con ≥6mm).
    let busY = kidTop - lineGapFor(node.doi) / 2;
    for (const b of boxes) {
      if (b.y >= kidTop) continue;
      if (Math.min(b.x + b.w, busX1) - Math.max(b.x, busX0) <= 0.01) continue;
      if (b.y + b.h > busY - 6) busY = Math.max(busY, b.y + b.h + 6);
    }
    const segments: PosterLine['segments'] = [
      { x1: parentCx, y1: parentBottom, x2: parentCx, y2: busY },
      { x1: busX0, y1: busY, x2: busX1, y2: busY },
      ...kidBoxes.map((b, i) => ({ x1: kidCxs[i], y1: busY, x2: kidCxs[i], y2: b.y })),
    ];
    lines.push({
      parentId: pBox.id,
      childIds: kidBoxes.map((b) => b.id),
      segments, busY, busX0, busX1,
      motherLink: pBox.member.vai_tro === 'con_gai',
    });
  }

  const colsByDoi: Record<number, number> = {};
  const spanByDoi: Record<number, number> = {};
  const occupiedByDoi: Record<number, number> = {};
  let minXDoi = minDoi, maxXDoi = minDoi;
  for (const b of boxes) {
    colsByDoi[b.doi] = (colsByDoi[b.doi] ?? 0) + 1;
    if (b.x <= zone.x + (needW <= zone.w ? (zone.w - needW) / 2 : 0) + 0.01) minXDoi = b.doi;
    if (b.x + b.w >= zone.x + (needW <= zone.w ? (zone.w - needW) / 2 : 0) + needW - 0.01) maxXDoi = b.doi;
  }
  for (let d = minDoi; d <= maxDoi; d++) {
    const inDoi = boxes.filter((b) => b.doi === d);
    spanByDoi[d] = inDoi.length
      ? Math.max(...inDoi.map((b) => b.x + b.w)) - Math.min(...inDoi.map((b) => b.x))
      : 0;
    const slot = slots[slotIndex(d, 0)];
    occupiedByDoi[d] = boxes.filter(
      (b) => b.y < oy + slot.y + slot.h && b.y + b.h > oy + slot.y,
    ).length;
  }
  // Nhãn đời (lệnh 023): ô ngang một dòng "ĐỜI N", mọi đời cùng một cột
  // giữa làn 20mm (câu đối trái – vùng cây), tâm dọc theo dải đời. Chạm
  // ô/line thì dời lên từng 1mm như trước (nhận xét CL lần 3 mục 2).
  const allSegs = lines.flatMap((ln) => ln.segments);
  const labelFree = (cx: number, cy: number) => {
    const h = genLabelHits(cx, cy, boxes, allSegs);
    return h.box === 0 && h.line === 0;
  };
  const labels: PosterLabel[] = slots
    .filter((s) => s.foldRow === 0)
    .map((s) => {
      const bandY = s.y + oy;
      let cy = bandY + Math.min(s.h, 44) / 2;
      let cx = genLabelCx(cy);
      if (!labelFree(cx, cy)) {
        const floor = Math.max(POSTER_ZONES.titleH - GEN_LABEL.h / 2 - 2, bandY - 60);
        for (let y = bandY - GEN_LABEL.h / 2 - 1; y >= floor; y -= 1) {
          if (labelFree(genLabelCx(y), y)) { cy = y; cx = genLabelCx(y); break; }
        }
      }
      return { doi: s.doi, cx, cy, r: GEN_LABEL.w / 2, w: GEN_LABEL.w, h: GEN_LABEL.h };
    });

  const decidingDoi = Object.entries(occupiedByDoi)
    .sort((a, b) => b[1] - a[1] || (spanByDoi[Number(b[0])] ?? 0) - (spanByDoi[Number(a[0])] ?? 0))[0]?.[0];

  // Huy hiệu số đời: đúng một cái cho mỗi ô/khối (bổ sung 012).
  const badges: PosterBadge[] = boxes.map((b) => ({
    boxId: b.id,
    doi: b.doi,
    cx: b.x + POSTER_BADGE.cxFromLeftMm,
    cy: b.y - POSTER_BADGE.bottomGapMm - POSTER_BADGE.r,
    r: POSTER_BADGE.r,
  }));

  return {
    boxes, lines, labels, badges,
    bands: slots.map((s) => ({ doi: s.doi, foldRow: s.foldRow, y: s.y + oy, h: s.h })),
    zone, stdBoxW5: stdW,
    needW, haveW: zone.w, needH, haveH: zone.h, fits,
    minX: minX + ox, maxX: maxX + ox,
    colsByDoi, occupiedByDoi, spanByDoi,
    decidingDoi: Number(decidingDoi ?? minDoi), minXDoi, maxXDoi,
    blockCount: boxes.filter((b) => b.kind === 'block').length,
    maxBlockPersons: Math.max(0, ...boxes.map((b) => b.persons.length)),
    gapMm: gap, lineGapMm: lineGap,
    lineGapByDoi: Object.fromEntries(
      Array.from({ length: Math.max(0, maxDoi - minDoi) }, (_, i) => [minDoi + i, lineGapFor(minDoi + i)]),
    ),
    font: o.font ?? 'bevn',
    longestWord: longestStdWord(members, o),
    blocking: [...blockingMap.entries()]
      .map(([doi, v]) => ({ doi, count: v.count, mm: v.mm }))
      .sort((a, b) => b.mm - a.mm || b.count - a.count),
    edgeLeft: (() => { const b = boxes.reduce((a, x) => (x.x < a.x ? x : a), boxes[0]);
      return { doi: b.doi, kind: b.kind, w: b.w, persons: b.persons.length,
        hasChildren: b.persons.some((pp) => (childrenOf.get(pp.member.id)?.length ?? 0) > 0) }; })(),
    edgeRight: (() => { const b = boxes.reduce((a, x) => (x.x + x.w > a.x + a.w ? x : a), boxes[0]);
      return { doi: b.doi, kind: b.kind, w: b.w, persons: b.persons.length,
        hasChildren: b.persons.some((pp) => (childrenOf.get(pp.member.id)?.length ?? 0) > 0) }; })(),
  };
}

/**
 * Xếp cây phả đồ. Mặc định đo ở khe tối thiểu (needW thật).
 * stretch=true và đã vừa: dãn khe dọc rồi khe ngang cho kín khổ (bước 3.6),
 * không phóng chữ quá cỡ đã chọn.
 */
export function layoutPoster(members: Member[], o: PosterLayoutOptions = {}): PosterLayout {
  const base = layoutOnce(members, o);
  if (!o.stretch || !base.fits) return base;
  // Dãn khe dọc: giới hạn bởi đáy khối kéo xuống không vượt chân vùng cây.
  const slotsCount = base.bands.length;
  let lineGap = base.lineGapMm;
  if (slotsCount > 1 && base.needH < base.haveH) {
    let dg = (base.haveH - 30 - base.needH) / (slotsCount - 1); // chừa 30mm đáy
    for (const b of base.boxes) {
      const bandIdx = base.bands.findIndex((s) => s.doi === b.doi && s.foldRow === b.foldRow);
      if (bandIdx > 0) {
        const slack = base.zone.y + base.haveH - 30 - (b.y + b.h);
        dg = Math.min(dg, slack / bandIdx);
      }
    }
    if (dg > 0.1) lineGap += dg;
  }
  let cur = layoutOnce(members, { ...o, lineGapMm: lineGap });
  if (!cur.fits) cur = base;
  // Mục 3: chia lại khe dọc từng đời — khe nào có khối kéo đáy xuống sâu
  // thì nhận đủ để bus cách đáy khối ≥6mm và cách nóc hàng con ≥6mm,
  // phần còn lại chia đều (tổng chiều cao không đổi).
  {
    const dois = cur.bands.filter((b) => b.foldRow === 0).map((b) => b.doi);
    const gapDois = dois.slice(0, -1);
    if (gapDois.length && !o.foldDoi) {
      const budget = gapDois.length * cur.lineGapMm;
      const required = new Map<number, number>();
      for (const d of gapDois) {
        const band = cur.bands.find((b) => b.doi === d && b.foldRow === 0)!;
        const excess = Math.max(0, ...cur.boxes.filter((b) => b.doi === d)
          .map((b) => b.y + b.h - (band.y + band.h)));
        required.set(d, Math.max(20, excess + 12));
      }
      const reqTotal = [...required.values()].reduce((a, b) => a + b, 0);
      if (reqTotal <= budget + 0.01) {
        const share = (budget - reqTotal) / gapDois.length;
        const byDoi = Object.fromEntries(gapDois.map((d) => [d, required.get(d)! + share]));
        const redistributed = layoutOnce(members, { ...o, lineGapMm: cur.lineGapMm, lineGapByDoi: byDoi });
        if (redistributed.fits) cur = redistributed;
      }
    }
  }
  // Dãn khe ngang lặp vài vòng cho tới khi gần kín bề ngang có.
  let gap = cur.gapMm;
  for (let i = 0; i < 6 && cur.haveW - cur.needW > 2; i++) {
    const step = Math.max(0.2, (cur.haveW - cur.needW) / 60);
    const next = layoutOnce(members, { ...o, lineGapMm: cur.lineGapMm, lineGapByDoi: cur.lineGapByDoi, gapMm: gap + step });
    if (!next.fits) break;
    gap += step;
    cur = next;
  }
  return cur;
}

export interface PosterMeasure {
  total: number; mainByDoi: Record<number, number>; wivesByDoi: Record<number, number>;
  leafColsBefore: number; leafColsAfter: number;
  stdBoxW5: number; needW: number; haveW: number; needH: number; haveH: number;
  fits: boolean; shortWcm: number; shortHcm: number;
  colsByDoi: Record<number, number>;
  occupiedByDoi: Record<number, number>;
  spanByDoi: Record<number, number>;
  decidingDoi: number; minXDoi: number; maxXDoi: number;
  blockCount: number; maxBlockPersons: number;
  blocking: PosterLayout['blocking'];
  edgeLeft: PosterLayout['edgeLeft'];
  edgeRight: PosterLayout['edgeRight'];
  longestWord: { word: string; mm: number };
  font: PosterFontKey;
  /** Bảng 5 phương án lần 3 mục 5.3 (đo font thật + nới mục 4). */
  alternatives: {
    key: string;
    label: string;
    font: PosterFontKey;
    foldDoi: number | null;
    needWcm: number; haveWcm: number; fits: boolean; shortWcm: number; spareWcm: number;
    needHcm: number; haveHcm: number; spareHcm: number; stdBoxW5: number;
    longestWord: { word: string; mm: number };
    blocking: PosterLayout['blocking'];
  }[];
  /** Dòng VỪA đầu tiên theo thứ tự mục 5.3, null nếu cả 5 không vừa. */
  chosenKey: string | null;
}

export function measurePoster(members: Member[], o: PosterLayoutOptions = {}): PosterMeasure {
  const { main } = buildPosterTree(members);
  const mainByDoi: Record<number, number> = {}, wivesByDoi: Record<number, number> = {};
  for (const m of main) mainByDoi[m.doi] = (mainByDoi[m.doi] ?? 0) + 1;
  for (const m of members)
    if (m.vai_tro === 'vo_dau' && m.id_chong) wivesByDoi[m.doi] = (wivesByDoi[m.doi] ?? 0) + 1;
  const layout = layoutPoster(members, o);
  // Bảng 5 phương án (lần 3 mục 5.3): nới mục 4 đã là mặc định (khe 4mm,
  // đệm 1,5mm, làn nhãn 20mm); B gấp đời chặn nhiều nhất + khe line 20mm.
  const alternatives: PosterMeasure['alternatives'] = [];
  const rowDefs: { key: string; label: string; font: PosterFontKey; fold: boolean }[] = [
    { key: 'bevn', label: 'Be Vietnam Pro + nới mục 4', font: 'bevn', fold: false },
    { key: 'semi', label: 'Barlow Semi Condensed + nới mục 4', font: 'semi', fold: false },
    { key: 'semi+B', label: 'Barlow Semi Condensed + nới mục 4 + B (gấp đời chặn nhất)', font: 'semi', fold: true },
    { key: 'cond', label: 'Barlow Condensed + nới mục 4', font: 'cond', fold: false },
    { key: 'cond+B', label: 'Barlow Condensed + nới mục 4 + B (gấp đời chặn nhất)', font: 'cond', fold: true },
  ];
  const baseByFont = new Map<PosterFontKey, PosterLayout>();
  for (const d of rowDefs) {
    let l: PosterLayout;
    let foldDoi: number | null = null;
    if (!d.fold) {
      l = layoutPoster(members, { ...o, font: d.font, foldDoi: null });
      baseByFont.set(d.font, l);
    } else {
      const base = baseByFont.get(d.font) ?? layoutPoster(members, { ...o, font: d.font, foldDoi: null });
      foldDoi = base.blocking[0]?.doi ?? null;
      l = layoutPoster(members, { ...o, font: d.font, foldDoi, lineGapMm: 20 });
    }
    alternatives.push({
      key: d.key, label: d.label, font: d.font, foldDoi,
      needWcm: l.needW / 10, haveWcm: l.haveW / 10, fits: l.fits,
      shortWcm: Math.max(0, (l.needW - l.haveW) / 10),
      spareWcm: Math.max(0, (l.haveW - l.needW) / 10),
      needHcm: l.needH / 10, haveHcm: l.haveH / 10, spareHcm: (l.haveH - l.needH) / 10,
      stdBoxW5: l.stdBoxW5, longestWord: l.longestWord, blocking: l.blocking,
    });
  }
  const chosenKey = alternatives.find((a) => a.fits)?.key ?? null;
  return {
    total: members.length, mainByDoi, wivesByDoi,
    leafColsBefore: leafColumns(members, false),
    leafColsAfter: leafColumns(members, true),
    stdBoxW5: layout.stdBoxW5,
    needW: layout.needW, haveW: layout.haveW, needH: layout.needH, haveH: layout.haveH,
    fits: layout.fits,
    shortWcm: Math.max(0, (layout.needW - layout.haveW) / 10),
    shortHcm: Math.max(0, (layout.needH - layout.haveH) / 10),
    colsByDoi: layout.colsByDoi,
    occupiedByDoi: layout.occupiedByDoi,
    spanByDoi: layout.spanByDoi,
    decidingDoi: layout.decidingDoi, minXDoi: layout.minXDoi, maxXDoi: layout.maxXDoi,
    blockCount: layout.blockCount, maxBlockPersons: layout.maxBlockPersons,
    blocking: layout.blocking, edgeLeft: layout.edgeLeft, edgeRight: layout.edgeRight,
    longestWord: layout.longestWord, font: layout.font,
    alternatives, chosenKey,
  };
}

/** Lệnh 023 "cân đối, giữa khung": họ ít người thì cây chỉ chiếm giữa khổ,
 *  chữ nhỏ. Phóng chữ đều mọi đời (tối đa 2,5 lần) tới khi vừa sát khổ. */
export function growText<O extends PosterLayoutOptions>(
  members: Member[], o: O, layout: (m: Member[], o: O) => { fits: boolean },
): O {
  if (!layout(members, { ...o, textScale: 1.05 }).fits) return o;
  let lo = 1.05, hi = 2.5;
  if (layout(members, { ...o, textScale: hi }).fits) return { ...o, textScale: hi };
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    if (layout(members, { ...o, textScale: mid }).fits) lo = mid; else hi = mid;
  }
  return { ...o, textScale: Math.floor(lo * 100) / 100 };
}

const boxesOverlap = (boxes: PosterBox[]) => {
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      if (a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 &&
          a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01) return true;
    }
  return false;
};

/** Chọn phương án phả đồ: ưu tiên ô ngang (tên một dòng); họ đông thì
 *  ô ngang đời 1–4 + phóng chữ 4 đời đầu (earlyTextScale, chiều cao ô
 *  giữ nguyên), thử font hẹp dần tới khi vừa khổ. Không vừa thì giữ
 *  phương án cũ đầu tiên vừa (mục 5.3). Null nếu không phương án nào vừa. */
export function posterChosenOptions(members: Member[]): PosterLayoutOptions | null {
  const m = measurePoster(members);
  const row = m.alternatives.find((a) => a.key === m.chosenKey);
  if (!row) return null;
  const base: PosterLayoutOptions = {
    font: row.font, foldDoi: row.foldDoi, lineGapMm: row.foldDoi ? 20 : undefined,
  };
  for (const v of ['all', 'early'] as const) {
    if (layoutPoster(members, { ...base, oneLineNames: v }).fits)
      return { ...growText(members, { ...base, oneLineNames: v }, layoutPoster), stretch: true };
  }
  // Anh Hán 16/12: ô ngang đời 1–4, chữ 4 đời đầu to lên, cao ô không đổi.
  for (const font of ['cond', 'semi'] as const) {
    for (const earlyTextScale of [1.35, 1.3, 1.25, 1.2, 1.15, 1.1, 1]) {
      const o: PosterLayoutOptions = { font, oneLineNames: 'early', earlyTextScale };
      const l = layoutPoster(members, o);
      if (l.fits && !boxesOverlap(l.boxes)) return { ...o, stretch: true };
    }
  }
  return { ...base, stretch: true };
}
