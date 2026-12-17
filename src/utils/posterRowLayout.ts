// Lệnh CL 012 — "Xuất bản in gia phả" hàng ngang treo nhà thờ họ, khổ
// 120×240 (mm). Hàm thuần: mỗi đời một hàng, thứ tự duyệt cây theo thu_tu,
// vị trí nhóm con gần dưới cha nhất (PAVA có ràng buộc), line mỗi nhà một
// tầng ngang riêng trong khe đời, màu đỏ/xanh xen kẽ. Dùng lại đo font thật,
// vùng cấm và nội dung ô của lệnh 011 (posterLayout/posterFonts).
// Anh Hán 16/12 (học bố trí line bản Vr5 họ gửi xác nhận): đời 5+ anh chị
// em kề nhau chung một khung, vạch dọc đỏ chia từng người thành cột riêng
// (khe anh em 0mm), line thả xuống đúng tâm từng cột, bus ngang ngắn lại;
// đời 1–4 ô ngang vẫn tách ô như cũ. Phả đồ trực quan (posterLayout) giữ
// nguyên, không đổi theo Vr5.
import type { Member } from '../types/genealogy';
import {
  POSTER_ZONES, POSTER_TITLE_ZONE, POSTER_COUPLET_ZONE, PAD_MM, boxHeightMm, boxWidthMm, buildPosterTree,
  fontMainMm, fontSubMm, isStandaloneDau, personTextLines, stdBoxWidth5,
  textWidthMm, treeZone, GEN_LABEL, genLabelHits, genLabelCx, KHUNG_IN_CO_SAN_CHU, POSTER_KHUNG_GEMINI_CAM, growText,
  type PosterBox, type PosterLabel, type PosterLayoutOptions, type PosterTextLine,
} from './posterLayout';
import { POSTER_FONTS, type PosterFontKey } from './posterFonts';

export { textWidthMm, POSTER_ZONES, POSTER_TITLE_ZONE, POSTER_COUPLET_ZONE, KHUNG_IN_CO_SAN_CHU, POSTER_KHUNG_GEMINI_CAM, genLabelHits, genLabelCx, growText };

export interface RowLayoutOptions extends PosterLayoutOptions {
  /** Phương án 4 bước 5: gom anh em liền nhau không con ở hàng không vừa. */
  groupLeafRows?: boolean;
  /** Dãn khe dọc cho kín chiều cao khi đã vừa. Đo thì tắt. */
  stretch?: boolean;
  /** Cộng thêm vào mỗi khe đời (mm) khi dãn dọc. Nội bộ. */
  extraGapMm?: number;
  /** Nhận xét CL 012 điểm 1: trần bề ngang hàng gom (mm), mặc định vùng cây − 20. */
  ungroupCapMm?: number;
  /** Số mũ trọng số lệch khi lặp xếp (0 = bình phương đều). Nội bộ/thử. */
  deviationWeightPower?: number;
}

export const ROW_GAPS = {
  sibling: 3, // giữa anh em cùng nhà đời 1–4 (ô ngang tách ô)
  house: 6, // giữa hai nhà khác nhau
  // Anh Hán 16/12 17:24 (ảnh Vr5): bus ngang gom phía dưới khe, đoạn dọc
  // phía con ngắn cho line gọn; 17:39 anh phản hồi các đường ngang sát
  // nhau quá nên nới bước tầng 5mm, 17:54 anh chọn giãn thêm nữa nên
  // bước tầng 7mm, tầng thấp nhất cách nóc ô con 5mm — vẫn gom dưới
  // khe, phần thừa dồn lên đoạn dọc phía bố mẹ.
  tierStep: 7, // tầng line cách tầng (thoáng, không dính khi in)
  tierMargin: 6, // tầng cao nhất cách đáy hàng bố mẹ tối thiểu
  tierMarginBottom: 5, // tầng thấp nhất cách nóc hàng con
  // Nhận xét CL 012 mục 0b: đầu mút cách line nhà khác ≥3mm nên khoảng
  // cách đoạn dọc / đầu đường ngang cùng tầng lấy 3,2mm (lệnh 012 gốc ≥2).
  verticalSep: 3.2, // hai đoạn dọc chồng khoảng cao
  dropEdge: 3, // điểm thả cách mép ô
  lineWidth: 0.9,
} as const;

/** Khe giữa anh em cùng nhà theo đời: đời 5+ chung khung chia cột (Vr5)
 *  nên 0mm — viền đỏ hai ô kề trùng nhau thành vạch dọc chia từng người;
 *  đời 1–4 ô ngang giữ khe 3mm. */
export const rowSiblingGapMm = (doi: number) => (doi >= 5 ? 0 : ROW_GAPS.sibling);

// Đỏ/xanh lá xen kẽ giữa hai nhà kề, sắc thuần như Vr5 (anh Hán 16/12).
// Hai sắc trong mỗi họ màu để chỗ cắt của hai nhà cùng họ màu (cách nhau
// 2 nhà) vẫn khác màu khi dữ liệu khác có cắt không tránh được; sắc thứ
// hai vẫn gần họ màu chính để line nhìn gọn, không loè.
export const ROW_LINE_COLORS = {
  red: ['#e60000', '#c2185b'],
  green: ['#009444', '#00838f'],
  mother: ['#ea580c', '#795548'],
} as const;

export interface RowLine {
  parentId: string;
  childIds: string[];
  segments: { x1: number; y1: number; x2: number; y2: number }[];
  busY: number;
  busX0: number;
  busX1: number;
  motherLink: boolean;
  /** Khe đời: từ đời gapDoi xuống gapDoi+1. */
  gapDoi: number;
  tier: number;
  color: string;
  colorFamily: 'red' | 'green' | 'mother';
  parentDropX: number;
  childDropXs: number[];
}

export interface RowLayout {
  boxes: PosterBox[];
  lines: RowLine[];
  bands: { doi: number; foldRow: number; y: number; h: number }[];
  labels: PosterLabel[];
  zone: ReturnType<typeof treeZone>;
  stdBoxW5: number;
  /** Bề ngang hàng rộng nhất (mm) và chiều cao cần (mm). */
  needW: number;
  haveW: number;
  needH: number;
  haveH: number;
  fits: boolean;
  rowWidths: Record<number, number>;
  rowCounts: Record<number, number>;
  /** Độ lệch tâm nhóm con − tâm cha theo đời con (mm). */
  deviation: Record<number, { avg: number; max: number; count: number }>;
  tiersByGap: Record<number, number>;
  crossings: number;
  crossingsByGap: Record<number, number>;
  font: PosterFontKey;
  /** Cỡ chữ nhỏ nhất thực tế đời 5+ (mm em + chiều cao chữ hoa mm). */
  minMainEm: number;
  minSubEm: number;
  minMainCap: number;
  minSubCap: number;
  longestWord: { word: string; mm: number };
  groupedRows: number[];
  /** Nhận xét CL 012 điểm 1: khối gom còn lại sau bỏ gom dần tới sát trần. */
  groupedBlocks: { count: number; persons: number; sizes: number[]; allLeaf: boolean; initialCount: number; initialPersons: number };
  /** Khoảng cách giữa hai nhà thực dùng (mm), 6–10. */
  houseGapMm: number;
  /** Độ lệch sau lượt xếp trên→dưới đầu tiên, trước lặp dưới-lên/trên-xuống. */
  deviationBefore: Record<number, { avg: number; max: number; count: number }>;
  /** Chỗ cắt đếm đúng trước/sau khi thử đổi thứ tự tầng (điểm 3). */
  crossingsBeforeTierOrder: number;
  crossingsBeforeTierOrderByGap: Record<number, number>;
  /** Chiều cao từng khe đời sau chia lại (nhận xét CL 012 lần 2 mục 1a). */
  gapHeights: Record<number, number>;
  /** Cặp nhà không tránh được cắt (cả hai chiều đều cắt); rỗng = 0 chỗ cắt. */
  unavoidableCrossPairs: { gapDoi: number; a: string; b: string }[];
}

interface Unit {
  persons: { member: Member; wives: Member[] }[];
  kind: 'box' | 'block';
  doi: number;
  w: number;
  h: number; // chiều cao tự nhiên
  parentId: string | null;
  x: number;
}
interface Group {
  parentId: string | null;
  units: Unit[];
  w: number;
  idealCx: number;
  cx: number;
  weight: number;
}

/** PAVA: min Σ(cx−ideal)² với cx tăng cách nhau ≥ sep và nằm trong [lo,hi] theo tâm. */
function pava(groups: Group[], zoneX: number, zoneW: number, houseGap: number = ROW_GAPS.house) {
  const n = groups.length;
  if (!n) return;
  const prefix = [0];
  for (let i = 1; i < n; i++)
    prefix.push(prefix[i - 1] + (groups[i - 1].w + groups[i].w) / 2 + houseGap);
  // y_i = cx_i − prefix_i không giảm; biên theo từng nhóm.
  const lo = groups.map((g, i) => zoneX + g.w / 2 - prefix[i]);
  const hi = groups.map((g, i) => zoneX + zoneW - g.w / 2 - prefix[i]);
  interface Block { idx: number[]; value: number }
  const blocks: Block[] = [];
  const blockValue = (idx: number[]) => {
    const avg = idx.reduce((s, i) => s + groups[i].weight * (groups[i].idealCx - prefix[i]), 0)
      / idx.reduce((s, i) => s + groups[i].weight, 0);
    const bLo = Math.max(...idx.map((i) => lo[i]));
    const bHi = Math.min(...idx.map((i) => hi[i]));
    return bLo <= bHi ? Math.max(bLo, Math.min(bHi, avg)) : avg;
  };
  for (let i = 0; i < n; i++) {
    blocks.push({ idx: [i], value: blockValue([i]) });
    while (blocks.length > 1 && blocks[blocks.length - 2].value > blocks[blocks.length - 1].value + 1e-9) {
      const b = blocks.pop()!;
      const a = blocks.pop()!;
      const idx = [...a.idx, ...b.idx];
      blocks.push({ idx, value: blockValue(idx) });
    }
  }
  for (const b of blocks) for (const i of b.idx) groups[i].cx = b.value + prefix[i];
}

function layoutOnce(members: Member[], o: RowLayoutOptions): RowLayout {
  const zone = treeZone();
  const { main, wivesOf, childrenOf, roots } = buildPosterTree(members);
  const stdW = stdBoxWidth5(members, o);
  const dois = [...new Set(main.map((m) => m.doi))].sort((a, b) => a - b);
  const hasKids = (m: Member) => (childrenOf.get(m.id)?.length ?? 0) > 0;
  const personW = new Map<string, number>();
  const personH = new Map<string, number>();
  for (const m of main) {
    const wives = wivesOf.get(m.id) ?? [];
    const w = boxWidthMm(m, wives, stdW, o);
    personW.set(m.id, w);
    personH.set(m.id, boxHeightMm(m, wives, w, o));
  }

  // Bước 1: thứ tự hàng = duyệt cây: con của người thứ nhất hàng trên, rồi
  // người thứ hai... Người không nối được vào hàng trên xếp cuối hàng.
  const orderByDoi = new Map<number, Member[]>();
  const placed = new Set<string>();
  for (const doi of dois) {
    const row: Member[] = [];
    const prev = orderByDoi.get(doi - 1) ?? (doi === dois[0] ? [] : []);
    if (doi === dois[0]) {
      for (const r of roots.filter((r) => r.doi === doi)) { row.push(r); placed.add(r.id); }
    } else {
      for (const p of prev)
        for (const c of childrenOf.get(p.id) ?? [])
          if (c.doi === doi && !placed.has(c.id)) { row.push(c); placed.add(c.id); }
    }
    for (const m of main.filter((x) => x.doi === doi && !placed.has(x.id))
      .sort((a, b) => Number(isStandaloneDau(a)) - Number(isStandaloneDau(b)) || a.thu_tu - b.thu_tu || a.id.localeCompare(b.id))) {
      row.push(m); placed.add(m.id);
    }
    orderByDoi.set(doi, row);
  }

  const makeUnit = (persons: Member[]): Unit => ({
    persons: persons.map((m) => ({ member: m, wives: wivesOf.get(m.id) ?? [] })),
    kind: persons.length > 1 ? 'block' : 'box',
    doi: persons[0].doi,
    w: Math.max(...persons.map((m) => personW.get(m.id)!)),
    h: persons.reduce((s, m) => s + personH.get(m.id)!, 0) + (persons.length - 1) * 2,
    parentId: persons[0].id_bo && main.some((x) => x.id === persons[0].id_bo) ? persons[0].id_bo : null,
    x: 0,
  });

  // Nhóm con theo cha, giữ thứ tự hàng; gom khối dọc chỉ khi phương án 4 và
  // hàng đó không vừa nếu mỗi người một ô. Chỉ gom anh em KHÔNG có con.
  const groupedRows: number[] = [];
  const widthOf = (units: Unit[][], houseGap: number = ROW_GAPS.house) => {
    const doi = units.flat()[0]?.doi ?? 1;
    return units.reduce((s, us) => s + us.reduce((t, u) => t + u.w, 0) + (us.length - 1) * rowSiblingGapMm(doi), 0)
      + Math.max(0, units.length - 1) * houseGap;
  };
  const unitGroupsByDoi = new Map<number, Unit[][]>();
  let initialBlockCount = 0;
  let initialBlockPersons = 0;
  for (const doi of dois) {
    const row = orderByDoi.get(doi)!;
    const rawGroups: Member[][] = [];
    for (const m of row) {
      const pid = m.id_bo && main.some((x) => x.id === m.id_bo) ? m.id_bo : null;
      const last = rawGroups[rawGroups.length - 1];
      if (last && pid && (last[0].id_bo || null) === pid) last.push(m);
      else rawGroups.push([m]);
    }
    let unitGroups = rawGroups.map((g) => g.map((m) => makeUnit([m])));
    if (o.groupLeafRows && widthOf(unitGroups) > zone.w) {
      groupedRows.push(doi);
      // Khối cột dọc quá dài thì chia thành nhiều cột cạnh nhau như 011
      // (splitGroup): mỗi cột cao không quá 2 lần ô đơn cao nhất của hàng,
      // giữ nguyên thứ tự anh em.
      const singleMaxH = Math.max(...row.map((m) => personH.get(m.id)!));
      unitGroups = rawGroups.map((g) => {
        const units: Unit[] = [];
        let i = 0;
        while (i < g.length) {
          // Hàng gom là đời đông (7): giữ gom anh em không con như chuẩn
          // 012; suất đinh đời trên không ở hàng này. Con dâu chưa rõ
          // chồng không gom: ô riêng cuối (chuẩn 13/12).
          if (!isStandaloneDau(g[i]) && !hasKids(g[i])) {
            let j = i;
            while (j < g.length && !isStandaloneDau(g[j]) && !hasKids(g[j])) j++;
            let chunk: Member[] = [];
            let chunkH = 0;
            for (const m of g.slice(i, j)) {
              const h = personH.get(m.id)!;
              if (chunk.length && chunkH + 2 + h > 2 * singleMaxH) {
                units.push(makeUnit(chunk));
                chunk = []; chunkH = 0;
              }
              chunkH += (chunk.length ? 2 : 0) + h;
              chunk.push(m);
            }
            if (chunk.length) units.push(makeUnit(chunk));
            i = j;
          } else { units.push(makeUnit([g[i]])); i++; }
        }
        return units;
      });
      for (const us of unitGroups) for (const u of us)
        if (u.persons.length > 1) { initialBlockCount++; initialBlockPersons += u.persons.length; }
      // Nhận xét CL 012 điểm 1: bỏ gom dần từng khối, khối dài nhất trước,
      // đo lại sau mỗi khối; khối nào bỏ ra vượt trần (vùng cây − 2cm,
      // tức 214cm) thì giữ khối đó và thử khối ngắn hơn, tới sát trần.
      const cap = o.ungroupCapMm ?? zone.w - 20;
      const blocks: { gi: number; unit: Unit }[] = [];
      unitGroups.forEach((us, gi) => us.forEach((unit) => {
        if (unit.persons.length > 1) blocks.push({ gi, unit });
      }));
      blocks.sort((a, b) => b.unit.persons.length - a.unit.persons.length
        || b.unit.h - a.unit.h);
      for (const { gi, unit } of blocks) {
        const us = unitGroups[gi];
        const at = us.indexOf(unit);
        if (at < 0) continue;
        const singles = unit.persons.map((p) => makeUnit([p.member]));
        const trial = unitGroups.map((g, i) =>
          i === gi ? [...g.slice(0, at), ...singles, ...g.slice(at + 1)] : g);
        if (widthOf(trial) <= cap + 0.01) unitGroups = trial;
      }
    }
    unitGroupsByDoi.set(doi, unitGroups);
  }
  // Điểm 1 (tiếp): sau bỏ gom mà vẫn dư trên 10cm thì nới khoảng cách
  // giữa các nhà từ 6mm lên tối đa 10mm, không tăng cỡ chữ. Mức nới bị
  // chặn bởi hàng chật nhất để không hàng nào vượt vùng cây.
  let houseGapMm: number = ROW_GAPS.house;
  {
    const baseWidths = dois.map((doi) => widthOf(unitGroupsByDoi.get(doi)!));
    const spare = zone.w - Math.max(0, ...baseWidths);
    if (spare > 100) {
      let allow = 10;
      dois.forEach((doi, i) => {
        const gaps = unitGroupsByDoi.get(doi)!.length - 1;
        if (gaps > 0) allow = Math.min(allow, ROW_GAPS.house + (zone.w - baseWidths[i]) / gaps);
      });
      houseGapMm = Math.max(ROW_GAPS.house, Math.min(10, allow));
    }
  }
  const groupsByDoi = new Map<number, Group[]>();
  const rowWidths: Record<number, number> = {};
  for (const doi of dois) {
    const unitGroups = unitGroupsByDoi.get(doi)!;
    rowWidths[doi] = widthOf(unitGroups, houseGapMm);
    groupsByDoi.set(doi, unitGroups.map((units) => ({
      parentId: units[0].parentId,
      units,
      w: units.reduce((t, u) => t + u.w, 0) + (units.length - 1) * rowSiblingGapMm(doi),
      idealCx: zone.x + zone.w / 2,
      cx: 0,
      weight: 1,
    })));
  }
  const groupedBlockSizes: number[] = [];
  let groupedAllLeaf = true;
  for (const doi of dois) for (const g of groupsByDoi.get(doi)!) for (const u of g.units)
    if (u.persons.length > 1) {
      groupedBlockSizes.push(u.persons.length);
      if (u.persons.some((p) => hasKids(p.member))) groupedAllLeaf = false;
    }

  // Chiều cao hàng: ô cao nhất hàng (ô cùng hàng cao bằng nhau khi vẽ).
  const rowH = new Map<number, number>();
  for (const doi of dois)
    rowH.set(doi, Math.max(10, ...groupsByDoi.get(doi)!.flatMap((g) => g.units.map((u) => u.h))));

  // Xếp ngang từng hàng từ trên xuống (PAVA), ghi độ lệch cha–con.
  const unitByPerson = new Map<string, Unit>();
  for (const doi of dois) {
    const groups = groupsByDoi.get(doi)!;
    for (const g of groups) {
      if (g.parentId && unitByPerson.has(g.parentId)) {
        const p = unitByPerson.get(g.parentId)!;
        g.idealCx = p.x + p.w / 2;
      }
    }
    pava(groups, zone.x, zone.w, houseGapMm);
    for (const g of groups) {
      let x = g.cx - g.w / 2;
      for (const u of g.units) {
        u.x = x;
        x += u.w + rowSiblingGapMm(doi);
        for (const p of u.persons) unitByPerson.set(p.member.id, u);
      }
    }
  }
  // Độ lệch theo đời con tại vị trí hiện tại.
  const computeDeviation = (): RowLayout['deviation'] => {
    const dev: RowLayout['deviation'] = {};
    for (const doi of dois) {
      if (doi === dois[0]) continue;
      for (const g of groupsByDoi.get(doi)!) {
        if (!g.parentId || !unitByPerson.has(g.parentId)) continue;
        const p = unitByPerson.get(g.parentId)!;
        const d = Math.abs(g.cx - (p.x + p.w / 2));
        const cur = dev[doi] ?? { avg: 0, max: 0, count: 0 };
        cur.avg += d; cur.max = Math.max(cur.max, d); cur.count += 1;
        dev[doi] = cur;
      }
    }
    for (const d of Object.values(dev)) d.avg = d.count ? d.avg / d.count : 0;
    return dev;
  };
  // Nhận xét CL 012 điểm 2: bảng lệch TRƯỚC lặp = sau lượt trên→dưới đầu.
  const deviationBefore = computeDeviation();
  // Lượt từ dưới lên + lặp lại (bước 3.4 lệnh 012, điểm 2 nhận xét): dời
  // nhóm về giữa cha và các nhóm con cháu để giảm tổng độ lệch, giữ thứ
  // tự/khoảng cách/biên (PAVA mỗi hàng), lặp tới khi không giảm nữa.
  // Trọng số nhà lệch lớn tăng theo deviationWeightPower để kéo các nhà
  // lệch xa (vd con D4_015) về gần cha hơn.
  const childGroupOf = new Map<string, Group>();
  for (const doi of dois) for (const g of groupsByDoi.get(doi)!)
    if (g.parentId) childGroupOf.set(g.parentId, g);
  const wPower = o.deviationWeightPower ?? 0;
  const houseWeight = (dev: number) => 1 + Math.pow(dev / 100, wPower);
  const repositionRow = (doi: number) => {
    const groups = groupsByDoi.get(doi)!;
    for (const g of groups) {
      const anchors: { x: number; w: number }[] = [];
      if (g.parentId && unitByPerson.has(g.parentId)) {
        const p = unitByPerson.get(g.parentId)!;
        const pcx = p.x + p.w / 2;
        anchors.push({ x: pcx, w: wPower ? houseWeight(Math.abs(g.cx - pcx)) : 1 });
      }
      for (const u of g.units) {
        const cg = childGroupOf.get(u.persons[0].member.id);
        if (cg && u.persons.length === 1) {
          const ucx = u.x + u.w / 2;
          anchors.push({
            x: cg.cx - (ucx - g.cx),
            w: wPower ? houseWeight(Math.abs(cg.cx - ucx)) : 1,
          });
        }
      }
      if (anchors.length) {
        const tw = anchors.reduce((a, b) => a + b.w, 0);
        g.idealCx = anchors.reduce((a, b) => a + b.w * b.x, 0) / tw;
        g.weight = tw;
      }
    }
    pava(groups, zone.x, zone.w, houseGapMm);
    for (const g of groups) {
      let x = g.cx - g.w / 2;
      for (const u of g.units) { u.x = x; x += u.w + rowSiblingGapMm(doi); }
    }
  };
  const totalSqDev = () => {
    let t = 0;
    for (const doi of dois) {
      if (doi === dois[0]) continue;
      for (const g of groupsByDoi.get(doi)!) {
        if (!g.parentId || !unitByPerson.has(g.parentId)) continue;
        const p = unitByPerson.get(g.parentId)!;
        const d = g.cx - (p.x + p.w / 2);
        t += wPower ? Math.pow(Math.abs(d), 2 + wPower) : d * d;
      }
    }
    return t;
  };
  let prevObjective = totalSqDev();
  for (let iter = 0; iter < 80; iter++) {
    for (const doi of [...dois].reverse()) repositionRow(doi);
    for (const doi of dois) repositionRow(doi);
    const obj = totalSqDev();
    if (prevObjective - obj < 0.01) { prevObjective = obj; break; }
    prevObjective = obj;
  }
  // Cụ Tổ căn giữa hẳn; các đời khác cân tâm từng hàng
  // về giữa vùng cây — dịch cứng cả hàng (giữ thứ tự/khoảng cách trong
  // hàng), kẹp trong vùng cây. Line/tầng tính sau bước này nên tự nối
  // theo vị trí mới và vẫn xếp tầng tô-pô giữ 0 chỗ cắt.
  // Chỉ đời 1–5 (hàng lệch phải nhiều): dịch cả hàng đời 6–7 tương đối
  // nhau làm ràng buộc tầng line bùng lên (23 tầng khe 6→7, vượt chiều
  // cao khổ); tâm hàng đời 6+ vốn đã lệch không quá ~31mm.
  for (const doi of dois.filter((d) => d <= dois[0] + 4 || d === dois[dois.length - 1])) {
    const units = groupsByDoi.get(doi)!.flatMap((g) => g.units);
    if (!units.length) continue;
    const lo = Math.min(...units.map((u) => u.x));
    const hi = Math.max(...units.map((u) => u.x + u.w));
    const dx = Math.max(zone.x - lo, Math.min(zone.x + zone.w - hi, zone.x + zone.w / 2 - (lo + hi) / 2));
    for (const u of units) u.x += dx;
    for (const g of groupsByDoi.get(doi)!) g.cx += dx;
  }
  const deviation = computeDeviation();

  // Line từng khe: cấp tầng bằng tô màu khoảng, màu đỏ/xanh xen kẽ.
  interface House {
    parent: Unit; parentMember: Member; childUnits: Unit[];
    parentDropX: number; childDropXs: number[];
    busX0: number; busX1: number; tier: number; index: number;
    motherLink: boolean;
  }
  const housesByGap = new Map<number, House[]>();
  const crossingsBeforeTierOrderByGap: Record<number, number> = {};
  const unavoidableAll: RowLayout['unavoidableCrossPairs'] = [];
  const tiersByGap: Record<number, number> = {};
  const clampDrop = (u: Unit, toward: number) =>
    Math.max(u.x + ROW_GAPS.dropEdge, Math.min(u.x + u.w - ROW_GAPS.dropEdge, toward));
  for (let gi = 0; gi < dois.length - 1; gi++) {
    const doi = dois[gi];
    if (dois[gi + 1] !== doi + 1) continue;
    const houses: House[] = [];
    for (const g of groupsByDoi.get(doi + 1)!) {
      if (!g.parentId) continue;
      const parent = unitByPerson.get(g.parentId)!;
      const parentMember = parent.persons.find((p) => p.member.id === g.parentId)!.member;
      const childCenter = g.cx;
      // Nhà của Cụ Tổ: thả line từ đúng tâm ô đã căn giữa (không kẹp về
      // phía nhóm con lệch phải như các nhà thường).
      const parentDropX = doi === dois[0]
        ? parent.x + parent.w / 2
        : clampDrop(parent, childCenter);
      const childDropXs = g.units.map((u) => clampDrop(u, parentDropX));
      houses.push({
        parent, parentMember, childUnits: g.units, parentDropX, childDropXs,
        busX0: Math.min(parentDropX, ...childDropXs),
        busX1: Math.max(parentDropX, ...childDropXs),
        tier: 0, index: houses.length,
        motherLink: parentMember.vai_tro === 'con_gai',
      });
    }
    // Tầng cũ (tô màu khoảng) chỉ để ghi số cắt "trước" cho báo cáo.
    const assignTiersInterval = () => {
      const tierEnds: number[] = [];
      for (const h of [...houses].sort((a, b) => a.busX0 - b.busX0 || a.index - b.index)) {
        let t = tierEnds.findIndex((end) => end < h.busX0 - ROW_GAPS.verticalSep);
        if (t < 0) { t = tierEnds.length; tierEnds.push(h.busX1); }
        else tierEnds[t] = h.busX1;
        h.tier = t;
      }
      return tierEnds.length;
    };
    let tierCount = assignTiersInterval();
    // Nhận xét CL 012 lần 2 mục 1: xếp tầng theo ràng buộc tô-pô đưa cắt
    // về 0. costA_tren = số nét của nhà B/A sẽ cắt bus kia nếu A ở trên B;
    // một chiều bằng 0 thì chiều kia bắt buộc ở trên. Gán tầng thấp nhất
    // (gần hàng cha nhất) thoả: dưới mọi nhà bắt buộc ở trên, khác tầng
    // mọi nhà span chồng/sát đã gán.
    const unavoidable: { gapDoi: number; a: string; b: string }[] = [];
    const assignTiersTopo = () => {
      unavoidable.length = 0;
      const n = houses.length;
      const inside = (x: number, h: House) => x > h.busX0 + 0.01 && x < h.busX1 - 0.01;
      const costAbove = (a: House, b: House) =>
        (inside(b.parentDropX, a) ? 1 : 0)
        + a.childDropXs.filter((x) => inside(x, b)).length;
      const near = (a: House, b: House) =>
        Math.min(a.busX1, b.busX1) - Math.max(a.busX0, b.busX0) > -ROW_GAPS.verticalSep;
      const preds: Set<number>[] = houses.map(() => new Set<number>());
      const succs: Set<number>[] = houses.map(() => new Set<number>());
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const a = houses[i], b = houses[j];
        const ca = costAbove(a, b), cb = costAbove(b, a);
        if (!near(a, b) && ca === 0 && cb === 0) continue;
        if (ca > 0 && cb === 0) { preds[i].add(j); succs[j].add(i); }
        else if (cb > 0 && ca === 0) { preds[j].add(i); succs[i].add(j); }
        else if (ca > 0 && cb > 0)
          unavoidable.push({ gapDoi: doi, a: a.parentMember.id, b: b.parentMember.id });
      }
      // Sắp tô-pô (Kahn, hoà theo thứ tự nhà); vòng lặp ràng buộc (không
      // xảy ra với dữ liệu hiện tại) thì phá vòng theo thứ tự nhà.
      const indeg = preds.map((s) => s.size);
      const order: number[] = [];
      const done = new Array(n).fill(false);
      while (order.length < n) {
        let pick = -1;
        for (let i = 0; i < n; i++) if (!done[i] && indeg[i] === 0) { pick = i; break; }
        if (pick < 0) for (let i = 0; i < n; i++) if (!done[i]) { pick = i; break; }
        done[pick] = true;
        order.push(pick);
        for (const m of succs[pick]) indeg[m]--;
      }
      const assigned = new Array(n).fill(false);
      for (const i of order) {
        let t = 0;
        for (const pre of preds[i]) if (assigned[pre]) t = Math.max(t, houses[pre].tier + 1);
        const used = new Set<number>();
        for (let j = 0; j < n; j++)
          if (assigned[j] && near(houses[i], houses[j])) used.add(houses[j].tier);
        while (used.has(t)) t++;
        houses[i].tier = t;
        assigned[i] = true;
      }
      return n ? Math.max(...houses.map((h) => h.tier)) + 1 : 0;
    };
    // Điểm thả: dời được trong phạm vi mép ô, cách mép ≥3mm (bước 4.3).
    interface Drop { house: House; kind: 'parent' | 'child'; idx: number; lo: number; hi: number }
    const dropsOf = (h: House): Drop[] => [
      { house: h, kind: 'parent', idx: -1, lo: h.parent.x + ROW_GAPS.dropEdge, hi: h.parent.x + h.parent.w - ROW_GAPS.dropEdge },
      ...h.childUnits.map((u, idx) => ({
        house: h, kind: 'child' as const, idx,
        lo: u.x + ROW_GAPS.dropEdge, hi: u.x + u.w - ROW_GAPS.dropEdge,
      })),
    ];
    const dropX = (d: Drop) => d.kind === 'parent' ? d.house.parentDropX : d.house.childDropXs[d.idx];
    const setDropX = (d: Drop, x: number) => {
      if (d.kind === 'parent') d.house.parentDropX = x;
      else d.house.childDropXs[d.idx] = x;
      d.house.busX0 = Math.min(d.house.parentDropX, ...d.house.childDropXs);
      d.house.busX1 = Math.max(d.house.parentDropX, ...d.house.childDropXs);
    };
    const yRange = (d: Drop): [number, number] =>
      d.kind === 'parent' ? [-1, d.house.tier] : [d.house.tier, 99];
    // Đếm cắt ĐÚNG (nhận xét CL 012 mục 0b/điểm 3): đoạn dọc chỉ cắt
    // đường ngang nhà khác khi thật sự đi qua cao độ của nó — đoạn cha
    // (đáy ô cha → tầng nhà mình) chỉ qua các tầng TRÊN tầng mình, đoạn
    // thả con (tầng nhà mình → nóc ô con) chỉ qua các tầng DƯỚI. Cách cũ
    // đếm mọi đoạn dọc của nhà khác tầng nên thổi phồng 109 so với 53.
    const evalGap = () => {
      let crossings = 0;
      let endpointViol = 0;
      let vertViol = 0;
      for (const a of houses) for (const b of houses) {
        if (a === b) continue;
        const verts: { x: number; crosses: boolean }[] = [
          { x: a.parentDropX, crosses: b.tier < a.tier },
          ...a.childDropXs.map((x) => ({ x, crosses: b.tier > a.tier })),
        ];
        for (const v of verts) {
          if (!v.crosses) continue;
          if (v.x > b.busX0 + 0.01 && v.x < b.busX1 - 0.01) {
            crossings++;
            if (Math.min(v.x - b.busX0, b.busX1 - v.x) < 3 - 0.01) endpointViol++;
          }
        }
      }
      const drops = houses.flatMap(dropsOf);
      for (let i = 0; i < drops.length; i++) for (let j = i + 1; j < drops.length; j++) {
        const a = drops[i], b = drops[j];
        if (a.house === b.house) continue;
        const [a0, a1] = yRange(a), [b0, b1] = yRange(b);
        if (Math.min(a1, b1) - Math.max(a0, b0) <= 0) continue;
        if (Math.abs(dropX(a) - dropX(b)) < ROW_GAPS.verticalSep - 0.01) vertViol++;
      }
      return { crossings, endpointViol, vertViol, score: crossings + 20 * endpointViol + 20 * vertViol };
    };
    const countCrossings = () => {
      let c = 0;
      for (const a of houses) for (const b of houses) {
        if (a === b) continue;
        const verts = [
          { x: a.parentDropX, crosses: b.tier < a.tier },
          ...a.childDropXs.map((x) => ({ x, crosses: b.tier > a.tier })),
        ];
        for (const v of verts)
          if (v.crosses && v.x > b.busX0 + 0.01 && v.x < b.busX1 - 0.01) c++;
      }
      return c;
    };
    const sameTierClear = () => {
      for (let i = 0; i < houses.length; i++) for (let j = i + 1; j < houses.length; j++) {
        const a = houses[i], b = houses[j];
        if (a.tier !== b.tier) continue;
        const gap = Math.max(b.busX0 - a.busX1, a.busX0 - b.busX1);
        if (gap < ROW_GAPS.verticalSep - 0.01) return false;
      }
      return true;
    };
    // Sửa vi phạm khoảng cách đoạn dọc + cắt sát đầu mút (<3mm) bằng cách
    // dời điểm thả trong ô. allowReassign: cấp lại tầng sau mỗi lần dời
    // (giai đoạn đầu); sau khi đổi thứ tự tầng thì giữ tầng, chỉ nhận lần
    // dời không phá khoảng cách đường ngang cùng tầng.
    const fixDrops = (allowReassign: boolean) => {
      for (let iter = 0; iter < 80; iter++) {
        const drops = houses.flatMap(dropsOf);
        let acted = false;
        const tryShift = (d: Drop, candidates: number[]): boolean => {
          const sorted = candidates
            .filter((x) => x >= d.lo - 0.01 && x <= d.hi + 0.01)
            .map((x) => Math.max(d.lo, Math.min(d.hi, x)))
            .sort((x, y) => Math.abs(x - dropX(d)) - Math.abs(y - dropX(d)));
          for (const x of sorted) {
            if (Math.abs(x - dropX(d)) < 0.01) continue;
            const old = dropX(d);
            const crossBefore = countCrossings();
            setDropX(d, x);
            // Dời điểm thả không được tạo thêm chỗ cắt (mục 1: giữ 0 cắt).
            if (countCrossings() > crossBefore) { setDropX(d, old); continue; }
            if (!allowReassign && !sameTierClear()) { setDropX(d, old); continue; }
            return true;
          }
          return false;
        };
        outer: for (let i = 0; i < drops.length; i++) for (let j = i + 1; j < drops.length; j++) {
          const a = drops[i], b = drops[j];
          if (a.house === b.house) continue;
          const [a0, a1] = yRange(a), [b0, b1] = yRange(b);
          if (Math.min(a1, b1) - Math.max(a0, b0) <= 0) continue;
          if (Math.abs(dropX(a) - dropX(b)) >= ROW_GAPS.verticalSep) continue;
          for (const d of [b, a]) {
            const other = d === b ? a : b;
            if (tryShift(d, [dropX(other) - ROW_GAPS.verticalSep - 0.1, dropX(other) + ROW_GAPS.verticalSep + 0.1])) {
              acted = true; break outer;
            }
          }
        }
        if (!acted) {
          // Cắt sát đầu mút đường ngang nhà khác: dời đoạn dọc cắt, hoặc
          // dời điểm thả ở đầu mút đó, để cách đầu mút ≥3,3mm.
          outer2: for (const a of houses) for (const b of houses) {
            if (a === b) continue;
            for (const d of dropsOf(a)) {
              const crosses = d.kind === 'parent' ? b.tier < a.tier : b.tier > a.tier;
              if (!crosses) continue;
              const x = dropX(d);
              if (!(x > b.busX0 + 0.01 && x < b.busX1 - 0.01)) continue;
              if (Math.min(x - b.busX0, b.busX1 - x) >= 3.2) continue;
              if (tryShift(d, [b.busX0 - 3.3, b.busX1 + 3.3, b.busX0 + 3.3, b.busX1 - 3.3])) {
                acted = true; break outer2;
              }
              const endDrop = dropsOf(b).find((e) => Math.abs(dropX(e) - (x - b.busX0 < b.busX1 - x ? b.busX0 : b.busX1)) < 0.01);
              if (endDrop && tryShift(endDrop, [x - 3.3, x + 3.3])) { acted = true; break outer2; }
            }
          }
        }
        if (!acted) break;
        if (allowReassign) tierCount = assignTiersInterval();
      }
    };
    // Số cắt "trước" theo cách cũ (tô màu khoảng + đảo tầng lần 2: 70;
    // ở đây ghi số của tô màu khoảng thuần trước khi xếp tô-pô).
    fixDrops(true);
    crossingsBeforeTierOrderByGap[doi] = evalGap().crossings;
    // Trả điểm thả về tâm tự nhiên trước khi xếp tô-pô: lần dời điểm thả
    // theo tầng cũ có thể làm hai đoạn dọc sát nhau mà không dời lại được
    // nếu giữ nguyên (vd khe 4→5 nhà D4_013/D4_014 sát 0,77mm).
    for (const h of houses) {
      // Tâm ô cha/con (đúng span CL tính ở mục 1), không kẹp về phía nhau.
      h.parentDropX = h.parent.x + h.parent.w / 2;
      h.childDropXs = h.childUnits.map((u) => u.x + u.w / 2);
      h.busX0 = Math.min(h.parentDropX, ...h.childDropXs);
      h.busX1 = Math.max(h.parentDropX, ...h.childDropXs);
    }
    // Mục 1: xếp tầng tô-pô -> sửa điểm thả giữ 0 cắt -> xếp lại nếu điểm
    // thả đã dời, lặp tới khi 0 cắt và hết vi phạm khoảng cách.
    for (let iter = 0; iter < 20; iter++) {
      tierCount = assignTiersTopo();
      fixDrops(false);
      const ev = evalGap();
      if (ev.vertViol === 0 && ev.endpointViol === 0
        && (ev.crossings === 0 || unavoidable.length > 0)) break;
    }
    tierCount = assignTiersTopo();
    fixDrops(false);
    unavoidableAll.push(...unavoidable);
    tierCount = houses.length ? Math.max(...houses.map((h) => h.tier)) + 1 : 0;
    tiersByGap[doi] = tierCount;
    housesByGap.set(doi, houses);
  }

  // Mục 1a: mỗi khe nhận trước phần cần cho đủ tầng
  // (2*tierMargin + (tầng-1)*tierStep), phần dư chiều cao chia đều các khe.
  const gapNeed = (doi: number) => {
    const tiers = tiersByGap[doi] ?? 0;
    return ROW_GAPS.tierMargin + ROW_GAPS.tierMarginBottom
      + Math.max(0, tiers - 1) * ROW_GAPS.tierStep;
  };
  const gapDois = dois.slice(0, -1);
  const rowsTotalH = dois.reduce((sum, d) => sum + rowH.get(d)!, 0);
  const gapsNeedTotal = gapDois.reduce((sum, d) => sum + gapNeed(d), 0);
  const surplusPerGap = o.stretch && gapDois.length
    ? Math.max(0, zone.h - 30 - rowsTotalH - gapsNeedTotal) / gapDois.length : 0; // chừa 30mm đáy, hàng cuối không đè viền/chân trang
  const gapHeights: Record<number, number> = {};
  for (const d of gapDois) gapHeights[d] = gapNeed(d) + surplusPerGap;
  const gapH = (doi: number) => gapHeights[doi] ?? gapNeed(doi);
  const bands: RowLayout['bands'] = [];
  {
    let y = zone.y;
    dois.forEach((doi, i) => {
      bands.push({ doi, foldRow: 0, y, h: rowH.get(doi)! });
      y += rowH.get(doi)!;
      if (i < dois.length - 1) y += gapH(doi);
    });
  }
  const needH = bands.length ? bands[bands.length - 1].y + bands[bands.length - 1].h - zone.y : 0;
  const needW = Math.max(0, ...Object.values(rowWidths));
  const bandY = new Map(bands.map((b) => [b.doi, b.y]));

  // Chỗ cắt dọc×ngang giữa hai nhà (đếm đúng mục 0b) + đồ thị màu.
  const crossingsOf = (houses: House[]) => {
    const pairs: [number, number][] = [];
    let count = 0;
    for (const a of houses) for (const b of houses) {
      if (a === b) continue;
      const verticals = [
        { x: a.parentDropX, crosses: b.tier < a.tier },
        ...a.childDropXs.map((x) => ({ x, crosses: b.tier > a.tier })),
      ];
      let hit = 0;
      for (const v of verticals)
        if (v.crosses && v.x > b.busX0 + 0.01 && v.x < b.busX1 - 0.01) hit++;
      if (hit) { count += hit; pairs.push([a.index, b.index]); }
    }
    return { count, pairs };
  };

  const lines: RowLine[] = [];
  const crossingsByGap: Record<number, number> = {};
  let crossings = 0;
  for (const [doi, houses] of housesByGap) {
    const { count, pairs } = crossingsOf(houses);
    crossingsByGap[doi] = count;
    crossings += count;
    // Màu: họ màu xen kẽ theo thứ tự nhà kề; sắc trong họ chọn để hai nhà
    // cắt nhau không trùng màu (đồ thị con cùng họ màu tô 2 sắc).
    const familyOf = houses.map((h) => h.motherLink ? 'mother' as const : h.index % 2 === 0 ? 'red' as const : 'green' as const);
    const shade = new Array(houses.length).fill(-1);
    const adj = houses.map(() => new Set<number>());
    for (const [a, b] of pairs) { adj[a].add(b); adj[b].add(a); }
    for (let i = 0; i < houses.length; i++) {
      if (shade[i] >= 0) continue;
      shade[i] = 0;
      const queue = [i];
      while (queue.length) {
        const cur = queue.shift()!;
        for (const nb of adj[cur]) {
          if (familyOf[nb] !== familyOf[cur]) continue;
          if (shade[nb] < 0) { shade[nb] = 1 - shade[cur]; queue.push(nb); }
        }
      }
    }
    const top = bandY.get(doi)! + rowH.get(doi)!;
    for (const h of houses) {
      const tiers = tiersByGap[doi];
      const childTop = bandY.get(doi + 1)!;
      // Vr5 (anh Hán 16/12 17:24, nới thoáng 17:39 + 17:54): các tầng bus gom
      // phía dưới khe — tầng cuối cách nóc ô con tierMarginBottom, tầng
      // trên cách nhau tierStep; đoạn dọc phía con vẫn ngắn, khe thừa
      // nằm ở đoạn dọc phía bố mẹ. Thứ tự tầng giữ nguyên nên 0 chỗ cắt.
      const busY = childTop - ROW_GAPS.tierMarginBottom
        - Math.max(0, tiers - 1 - h.tier) * ROW_GAPS.tierStep;
      lines.push({
        parentId: h.parentMember.id,
        childIds: h.childUnits.map((u) => u.persons[0].member.id),
        segments: [
          { x1: h.parentDropX, y1: top, x2: h.parentDropX, y2: busY },
          { x1: h.busX0, y1: busY, x2: h.busX1, y2: busY },
          ...h.childDropXs.map((x) => ({ x1: x, y1: busY, x2: x, y2: childTop })),
        ],
        busY, busX0: h.busX0, busX1: h.busX1,
        motherLink: h.motherLink, gapDoi: doi, tier: h.tier,
        color: ROW_LINE_COLORS[familyOf[h.index]][shade[h.index]],
        colorFamily: familyOf[h.index],
        parentDropX: h.parentDropX, childDropXs: h.childDropXs,
      });
    }
  }

  // Ô vẽ: cao bằng hàng, chữ từ trên xuống như 011.
  const boxes: PosterBox[] = [];
  for (const doi of dois) {
    for (const g of groupsByDoi.get(doi)!) {
      for (const u of g.units) {
        const textLines: PosterTextLine[] = [];
        const personTops: number[] = [];
        let cursor = bandY.get(doi)!;
        u.persons.forEach((p, i) => {
          if (i > 0) cursor += 2;
          personTops.push(cursor);
          const ls = personTextLines(p.member, p.wives, u.w - 2 * PAD_MM, o);
          textLines.push(...ls);
          cursor += 4 + ls.reduce((s, l) => s + (l.lineHeightMm ?? l.fontMm * 1.25) + l.gapBeforeMm, 0);
        });
        boxes.push({
          id: u.persons[0].member.id,
          member: u.persons[0].member,
          wives: u.persons[0].wives,
          persons: u.persons,
          kind: u.kind,
          x: u.x, y: bandY.get(doi)!, w: u.w, h: rowH.get(doi)!, doi, foldRow: 0,
          parentId: u.parentId, textLines, personTops,
        });
      }
    }
  }

  // Nhãn đời (lệnh 023): ô ngang một dòng "ĐỜI N", mọi đời cùng một cột
  // giữa làn trái, căn giữa dải đời. Chạm ô/line thì dời lên.
  const allSegs = lines.flatMap((ln) => ln.segments);
  const labelFree = (cx: number, cy: number) => {
    const h = genLabelHits(cx, cy, boxes, allSegs);
    return h.box === 0 && h.line === 0;
  };
  const labels: PosterLabel[] = bands.map((b) => {
    let cy = b.y + b.h / 2;
    let cx = genLabelCx(cy);
    if (!labelFree(cx, cy)) {
      for (let y = b.y - GEN_LABEL.h / 2 - 1; y >= Math.max(POSTER_ZONES.titleH - GEN_LABEL.h / 2 - 2, b.y - 60); y -= 1)
        if (labelFree(genLabelCx(y), y)) { cy = y; cx = genLabelCx(y); break; }
    }
    return { doi: b.doi, cx, cy, r: GEN_LABEL.w / 2, w: GEN_LABEL.w, h: GEN_LABEL.h };
  });

  const cap = POSTER_FONTS[o.font ?? 'bevn'].capHeightEm;
  const minMainEm = fontMainMm(5, o);
  const minSubEm = fontSubMm(5, o);
  // Từ dài nhất quyết định ô chuẩn (đo font thật, như 011).
  let longestWord = { word: '', mm: 0 };
  for (const m of members) {
    if (m.doi < 5) continue;
    const f = m.vai_tro === 'vo_dau' && !isStandaloneDau(m) ? minSubEm : minMainEm;
    for (const w of m.ho_ten.toUpperCase().split(/\s+/)) {
      const mm = textWidthMm(w, f, o);
      if (mm > longestWord.mm) longestWord = { word: w, mm };
    }
  }
  const rowCounts: Record<number, number> = {};
  for (const doi of dois) rowCounts[doi] = orderByDoi.get(doi)!.length;

  return {
    boxes, lines, bands, labels, zone, stdBoxW5: stdW,
    needW, haveW: zone.w, needH, haveH: zone.h,
    fits: needW <= zone.w + 0.01 && needH <= zone.h + 0.01,
    rowWidths, rowCounts, deviation, tiersByGap, crossings, crossingsByGap,
    font: o.font ?? 'bevn',
    minMainEm, minSubEm, minMainCap: minMainEm * cap, minSubCap: minSubEm * cap,
    longestWord, groupedRows,
    groupedBlocks: {
      count: groupedBlockSizes.length,
      persons: groupedBlockSizes.reduce((a, b) => a + b, 0),
      sizes: groupedBlockSizes,
      allLeaf: groupedAllLeaf,
      initialCount: initialBlockCount,
      initialPersons: initialBlockPersons,
    },
    houseGapMm,
    deviationBefore,
    crossingsBeforeTierOrder: Object.values(crossingsBeforeTierOrderByGap).reduce((a, b) => a + b, 0),
    crossingsBeforeTierOrderByGap,
    gapHeights,
    unavoidableCrossPairs: unavoidableAll,
  };
}

/** Xếp hàng ngang; stretch + vừa thì dãn khe dọc kín chiều cao vùng cây. */
export function layoutRowPoster(members: Member[], o: RowLayoutOptions = {}): RowLayout {
  // stretch: layoutOnce tự chia phần dư chiều cao đều cho các khe (mục 1a).
  return layoutOnce(members, o);
}

export interface RowMeasureRow {
  key: string;
  label: string;
  font: PosterFontKey;
  mainFont5?: number;
  subFont5?: number;
  groupLeafRows: boolean;
  needWcm: number;
  haveWcm: number;
  needHcm: number;
  haveHcm: number;
  fits: boolean;
  stdBoxW5: number;
  minMainCap: number;
  minSubCap: number;
  crossings: number;
}
export interface RowMeasure {
  rows: RowMeasureRow[];
  chosenKey: string | null;
  chosen: RowLayoutOptions | null;
}

// Sàn cỡ chữ phương án 3: chữ hoa tên 3,4mm, phụ 2,8mm (Barlow cap 0,70em).
// mainFont5/subFont5 tính theo thang BeVN rồi nhân 0,74/0,70 trong fontMainMm.
const FLOOR_MAIN5 = (3.4 / 0.7) * (0.7 / 0.74);
const FLOOR_SUB5 = (2.8 / 0.7) * (0.7 / 0.74);

/** Bảng bước 5 lệnh 012: thử theo thứ tự, dừng ở dòng VỪA đầu tiên. */
function measureRowPosterBase(members: Member[]): RowMeasure {
  const rows: RowMeasureRow[] = [];
  const toRow = (key: string, label: string, o: RowLayoutOptions, l: RowLayout): RowMeasureRow => ({
    key, label, font: o.font ?? 'bevn', mainFont5: o.mainFont5, subFont5: o.subFont5,
    groupLeafRows: Boolean(o.groupLeafRows),
    needWcm: l.needW / 10, haveWcm: l.haveW / 10, needHcm: l.needH / 10, haveHcm: l.haveH / 10,
    fits: l.fits, stdBoxW5: l.stdBoxW5, minMainCap: l.minMainCap, minSubCap: l.minSubCap,
    crossings: l.crossings,
  });
  const defs: { key: string; label: string; o: RowLayoutOptions }[] = [
    { key: 'semi', label: 'Barlow Semi Condensed, chữ cao như 011, mỗi người một ô', o: { font: 'semi' } },
    { key: 'cond', label: 'Barlow Condensed, chữ cao như 011, mỗi người một ô', o: { font: 'cond' } },
  ];
  for (const d of defs) {
    const l = layoutRowPoster(members, d.o);
    rows.push(toRow(d.key, d.label, d.o, l));
    if (l.fits) return { rows, chosenKey: d.key, chosen: { ...d.o, stretch: true } };
  }
  // Phương án 3: hạ dần chữ đời 5+ tới sàn, lấy cỡ lớn nhất còn vừa.
  let lo = 0, hi = 1, best: { o: RowLayoutOptions; l: RowLayout } | null = null;
  const at = (t: number): RowLayoutOptions => ({
    font: 'cond',
    mainFont5: 5.6 + (FLOOR_MAIN5 - 5.6) * t,
    subFont5: 4.2 + (FLOOR_SUB5 - 4.2) * t,
  });
  const floorLayout = layoutRowPoster(members, at(1));
  let haChu: { o: RowLayoutOptions; l: RowLayout } | null = null;
  if (floorLayout.fits) {
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      const l = layoutRowPoster(members, at(mid));
      if (l.fits) { hi = mid; best = { o: at(mid), l }; } else lo = mid;
    }
    haChu = best ?? { o: at(1), l: floorLayout };
    rows.push(toRow('cond-ha-chu', 'Barlow Condensed, hạ chữ đời 5+ (không dưới sàn cap tên 3,4 / phụ 2,8mm), mỗi người một ô', haChu.o, haChu.l));
  } else {
    rows.push(toRow('cond-ha-chu', 'Barlow Condensed, hạ chữ tới sàn cap tên 3,4 / phụ 2,8mm, mỗi người một ô', at(1), floorLayout));
  }
  // Phương án 4: Condensed chữ cao như 011, gom cột dọc ở hàng không vừa.
  const o4: RowLayoutOptions = { font: 'cond', groupLeafRows: true };
  const l4 = layoutRowPoster(members, o4);
  rows.push(toRow('cond-gom', 'Barlow Condensed, chữ cao như 011, gom anh em không con thành cột dọc ở hàng không vừa', o4, l4));
  // Anh Hán 16/12 (Vr5): chung khung chia cột làm hàng hẹp lại, hạ chữ
  // cũng vừa — nhưng không đánh đổi cỡ chữ lấy line gọn. Phương án nào
  // chữ tên đời 5+ to hơn thì chọn; bằng nhau giữ mỗi người một ô.
  if (l4.fits && (!haChu || l4.minMainCap > haChu.l.minMainCap + 0.01))
    return { rows, chosenKey: 'cond-gom', chosen: { ...o4, stretch: true } };
  if (haChu) return { rows, chosenKey: 'cond-ha-chu', chosen: { ...haChu.o, stretch: true } };
  return { rows, chosenKey: l4.fits ? 'cond-gom' : null, chosen: l4.fits ? { ...o4, stretch: true } : null };
}

/** Lệnh 023 "ô dọc sang ô ngang": sau khi chọn phương án như cũ, thử tên
 *  một dòng (ô ngang) mọi đời, rồi đời 1–4; vẫn vừa khổ thì dùng, không thì
 *  giữ ô cũ. Họ đông (vd 381 người) thường chỉ đời 1–4 được ô ngang. */
export function measureRowPoster(members: Member[]): RowMeasure {
  const base = measureRowPosterBase(members);
  if (!base.chosen) return base;
  const rows = [...base.rows];
  const { stretch: _s, ...o } = base.chosen;
  const variants: { key: string; label: string; v: 'all' | 'early' }[] = [
    { key: '-ngang', label: ', ô ngang mọi đời (tên một dòng)', v: 'all' },
    { key: '-ngang-dau', label: ', ô ngang đời 1–4 (tên một dòng)', v: 'early' },
  ];
  const baseRow = rows.find((r) => r.key === base.chosenKey)!;
  for (const x of variants) {
    const ov: RowLayoutOptions = { ...o, oneLineNames: x.v };
    const l = layoutRowPoster(members, ov);
    rows.push({
      ...baseRow, key: base.chosenKey + x.key, label: baseRow.label + x.label,
      needWcm: l.needW / 10, haveWcm: l.haveW / 10, needHcm: l.needH / 10, haveHcm: l.haveH / 10,
      fits: l.fits, stdBoxW5: l.stdBoxW5, minMainCap: l.minMainCap, minSubCap: l.minSubCap, crossings: l.crossings,
    });
    if (l.fits) {
      // Chỉ phóng chữ mọi đời khi khổ còn rộng (chưa phải gom cột hay hạ chữ);
      // họ đông mà phóng thì hàng gom đổi, đời dưới lệch tâm (thử 381 người: 80mm).
      if (!(ov.groupLeafRows || ov.mainFont5 !== undefined))
        return { rows, chosenKey: base.chosenKey + x.key, chosen: { ...growText(members, ov, layoutRowPoster), stretch: true } };
      // Anh Hán 16/12: ô ngang đời 1–4, tận dụng bề ngang phóng chữ riêng
      // 4 đời đầu, chiều cao ô giữ nguyên (khoảng cách dòng không đổi).
      // Thử từ lớn xuống, vừa khổ và ô không chồng nhau mới dùng.
      for (const earlyTextScale of [1.35, 1.3, 1.25, 1.2, 1.15, 1.1]) {
        const oe: RowLayoutOptions = { ...ov, earlyTextScale };
        const le = layoutRowPoster(members, oe);
        if (!le.fits) continue;
        let overlap = false;
        for (let i = 0; i < le.boxes.length && !overlap; i++)
          for (let j = i + 1; j < le.boxes.length; j++) {
            const a = le.boxes[i], b = le.boxes[j];
            if (a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 &&
                a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01) { overlap = true; break; }
          }
        if (!overlap) return { rows, chosenKey: base.chosenKey + x.key, chosen: { ...oe, stretch: true } };
      }
      return { rows, chosenKey: base.chosenKey + x.key, chosen: { ...ov, stretch: true } };
    }
  }
  return { ...base, rows };
}
