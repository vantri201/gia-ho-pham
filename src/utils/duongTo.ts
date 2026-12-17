/**
 * Lệnh 030: "đường về cụ tổ" trên cây màn hình.
 *
 * Rê chuột vào một ô (hoặc vừa xem chi tiết một ô) thì sáng ánh kim vàng các ô
 * tổ tiên từ đời 1 xuống tới ô đó cùng các đoạn đường nối giữa chúng.
 * Hàm thuần, chỉ đọc kết quả buildOrgTreeLayout — KHÔNG đụng bản in/phả đồ.
 */

export interface DuongToCard {
  member: { id: string };
  /** id người chính của ô cha (undefined = ô gốc của cây đang hiện). */
  parentCardId?: string;
}

export interface DuongToLine {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/**
 * Danh sách id người chính của các ô trên đường từ ô gốc (cụ tổ) xuống ô chứa
 * `memberId` (vợ / con gái gộp ô thì lấy ô gia đình). Trả [] khi không có ô,
 * hoặc ô không có ô cha nào (đứng một mình thì không cần sáng đường).
 */
export function duongToIds(
  cardById: Map<string, DuongToCard>,
  memberId: string | null | undefined,
): string[] {
  if (!memberId) return [];
  const start = cardById.get(memberId);
  if (!start) return [];
  const chain: string[] = [];
  const seen = new Set<string>();
  let card: DuongToCard | undefined = start;
  while (card && !seen.has(card.member.id)) {
    seen.add(card.member.id);
    chain.push(card.member.id);
    card = card.parentCardId ? cardById.get(card.parentCardId) : undefined;
  }
  if (chain.length < 2) return [];
  return chain.reverse();
}

/**
 * Các đoạn đường nối cần tô vàng cho chuỗi ô (từ trên xuống): với mỗi cặp
 * cha → con là đoạn rơi dưới ô cha, phần thanh ngang từ giữa ô cha tới giữa
 * ô con, và đoạn rơi vào ô con.
 */
export function duongToLines(
  ids: string[],
  connectorById: Map<string, DuongToLine>,
): DuongToLine[] {
  const out: DuongToLine[] = [];
  for (let i = 0; i + 1 < ids.length; i++) {
    const p = ids[i];
    const c = ids[i + 1];
    const drop = connectorById.get(`pdrop-${p}`);
    const childDrop = connectorById.get(`cdrop-${p}-${c}`);
    if (!drop || !childDrop) continue;
    out.push({ ...drop, id: `dt-p-${p}` });
    if (Math.abs(childDrop.x1 - drop.x1) > 0.5) {
      out.push({
        id: `dt-b-${p}-${c}`,
        x1: Math.min(drop.x1, childDrop.x1),
        y1: drop.y2,
        x2: Math.max(drop.x1, childDrop.x1),
        y2: drop.y2,
      });
    }
    out.push({ ...childDrop, id: `dt-c-${p}-${c}` });
  }
  return out;
}
