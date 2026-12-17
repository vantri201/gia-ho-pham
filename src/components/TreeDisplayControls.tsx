import React from 'react';

/** Ba thao tác mở/thu cây — trạng thái nằm trong OrgChartCanvas, App gọi qua đây. */
export type TreeDisplayMode = 'default' | 'all' | 'collapsed' | 'single';

export interface TreeControlActions {
  expandDefault: () => void;
  expandAll: () => void;
  collapseTop: () => void;
  /** Chỉ hiển thị đúng một đời được chọn. */
  showSingleGeneration?: (doi: number) => void;
  /** Các đời có trong dữ liệu để chọn (1–9). */
  generations?: number[];
  /** Số người từng đời, hiện kèm nút để kiểm chứng đủ người. */
  generationCounts?: Record<number, number>;
  /** Đời đang xem riêng khi activeMode='single'. */
  singleDoi?: number | null;
  /** Thao tác vừa bấm — một nguồn duy nhất để highlight đúng nút ở mọi breakpoint. */
  activeMode?: TreeDisplayMode;
}

interface TreeDisplayControlsProps {
  actions: TreeControlActions | null;
  /** header: chữ sáng trên nền đỏ của thanh tiêu đề; panel: nền sáng (điện thoại / tab Sửa). */
  variant?: 'header' | 'panel';
  /** Gọi sau khi bấm một nút (vd đóng panel xổ xuống trên điện thoại). */
  onAction?: () => void;
}

/**
 * Chú giải màu + nút Đời 1–4 / Mở hết / Thu gọn / chọn xem chỉ 1 đời.
 * Một component duy nhất cho mọi breakpoint để không nhân đôi logic.
 */
export const TreeDisplayControls: React.FC<TreeDisplayControlsProps> = ({
  actions,
  variant = 'panel',
  onAction,
}) => {
  const onHeader = variant === 'header';
  const run = (fn?: () => void) => () => {
    fn?.();
    onAction?.();
  };

  const legendText = onHeader ? 'text-amber-50' : '';
  const dot = onHeader ? 'text-amber-300/50' : 'text-stone-300';
  const btnBase =
    'px-2 py-0.5 rounded-md font-medium transition cursor-pointer whitespace-nowrap';
  const btnPrimary = onHeader
    ? 'bg-amber-400 hover:bg-amber-300 text-amber-950 font-bold'
    : 'bg-red-50 hover:bg-red-100 text-red-900 border border-red-200';
  const btnPlain = onHeader
    ? 'bg-white/10 hover:bg-white/20 text-amber-50 border border-white/15'
    : 'bg-stone-100 hover:bg-stone-200 text-stone-800';
  const activeMode = actions?.activeMode ?? 'default';
  const btnClass = (mode: TreeDisplayMode) =>
    `${btnBase} ${activeMode === mode ? btnPrimary : btnPlain}`;
  // Đủ mọi đời 1..max (tối thiểu 1–9): không phụ thuộc danh sách truyền vào
  // có bị thiếu đời nào không. Hiện nút bấm từng đời thay ô xổ xuống —
  // danh sách xổ trên điện thoại/tablet bị cắt, người dùng không thấy đủ các đời.
  const maxDoi = Math.max(9, ...(actions?.generations ?? []));
  const generations = Array.from({ length: maxDoi }, (_, i) => i + 1);

  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <span
        className={`inline-flex items-center gap-1 font-medium ${onHeader ? legendText : 'text-red-800'}`}
      >
        <span
          className={`w-2.5 h-2.5 rounded-sm bg-red-700 inline-block ${onHeader ? 'ring-1 ring-amber-200/70' : ''}`}
        />{' '}
        Suất đinh
      </span>
      <span className={dot}>•</span>
      <span
        className={`inline-flex items-center gap-1 font-medium ${onHeader ? legendText : 'text-stone-800'}`}
      >
        <span
          className={`w-2.5 h-2.5 rounded-sm bg-stone-800 inline-block ${onHeader ? 'ring-1 ring-amber-200/70' : ''}`}
        />{' '}
        Vợ/Dâu
      </span>
      <span className={dot}>•</span>
      <span
        className={`inline-flex items-center gap-1 font-medium ${onHeader ? legendText : 'text-sky-800'}`}
      >
        <span
          className={`w-2.5 h-2.5 rounded-sm bg-sky-700 inline-block ${onHeader ? 'ring-1 ring-amber-200/70' : ''}`}
        />{' '}
        Con gái
      </span>
      <span className={`hidden sm:inline ${dot}`}>|</span>
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={run(actions?.expandDefault)}
          aria-pressed={activeMode === 'default'}
          className={btnClass('default')}
          title="Mặc định mở Đời 1–4, thu gọn từ Đời 5"
        >
          Đời 1–4
        </button>
        <button
          type="button"
          onClick={run(actions?.expandAll)}
          aria-pressed={activeMode === 'all'}
          className={btnClass('all')}
          title="Mở toàn bộ các đời"
        >
          Mở hết
        </button>
        <span className={`font-bold ${onHeader ? legendText : 'text-red-900'}`}>1 đời:</span>
        {generations.map((d) => {
          const active = activeMode === 'single' && actions?.singleDoi === d;
          return (
            <button
              key={d}
              type="button"
              aria-pressed={active}
              aria-label={`Chỉ hiển thị Đời ${d}`}
              title={`Chỉ hiển thị Đời ${d}`}
              onClick={() => {
                actions?.showSingleGeneration?.(d);
                onAction?.();
              }}
              className={`${btnBase} ${active ? btnPrimary : btnPlain} ${onHeader ? 'min-h-8 px-2.5' : 'min-h-11 px-3'}`}
            >
              Đời {d}{actions?.generationCounts?.[d] ? ` (${actions.generationCounts[d]})` : ''}
            </button>
          );
        })}
        <button
          type="button"
          onClick={run(actions?.collapseTop)}
          aria-pressed={activeMode === 'collapsed'}
          className={btnClass('collapsed')}
          title="Thu gọn"
        >
          Thu gọn
        </button>
      </div>
    </div>
  );
};
