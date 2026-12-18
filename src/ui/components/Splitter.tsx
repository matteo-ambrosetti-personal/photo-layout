import { useRef, useState, type CSSProperties, type RefObject } from 'react';
import { readPref, writePref } from '../../store/uiStore';

/** A panel size the user dragged, remembered per browser; null means the layout's own size. */
export function usePanelSize(key: string, min: number, max: number) {
  const [size, setSize] = useState<number | null>(() => {
    const v = readPref<number>(`panel.${key}`, -1, (s) => Number(s) >= min && Number(s) <= max);
    return v < 0 ? null : v;
  });
  const set = (v: number | null, save = true) => {
    const c = v === null ? null : Math.round(Math.min(max, Math.max(min, v)));
    setSize(c);
    if (save) writePref(`panel.${key}`, c ?? '');
  };
  return [size, set] as const;
}

/**
 * A handle on the edge of a panel: drag it, or focus it and use the arrow keys, to make the
 * panel wider or taller. A double-click gives the panel its usual size back.
 */
export function Splitter({
  label,
  axis,
  grow,
  panel,
  container,
  size,
  min,
  max,
  onSize,
  style,
}: {
  label: string;
  /** 'x': a vertical bar that changes a width; 'y': a horizontal bar that changes a height. */
  axis: 'x' | 'y';
  /** Which way the pointer moves to make the panel bigger. */
  grow: 1 | -1;
  /** Selector of the panel inside the container, measured when a drag starts. */
  panel: string;
  container: RefObject<HTMLElement | null>;
  size: number | null;
  min: number;
  max: number;
  onSize(v: number | null, save?: boolean): void;
  style?: CSSProperties;
}) {
  const drag = useRef<{ from: number; at: number } | null>(null);
  const measure = () => {
    const el = container.current?.querySelector<HTMLElement>(panel);
    if (!el) return size ?? min;
    const r = el.getBoundingClientRect();
    return axis === 'x' ? r.width : r.height;
  };
  const now = Math.round(size ?? measure());
  return (
    <div
      className={`splitter ${axis}`}
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation={axis === 'x' ? 'vertical' : 'horizontal'}
      aria-valuenow={now}
      aria-valuemin={min}
      aria-valuemax={max}
      title={`${label}: drag to resize, double-click for the usual size`}
      style={style}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { from: measure(), at: axis === 'x' ? e.clientX : e.clientY };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const moved = (axis === 'x' ? e.clientX : e.clientY) - d.at;
        onSize(d.from + grow * moved, false);
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        if (!d) return;
        drag.current = null;
        const moved = (axis === 'x' ? e.clientX : e.clientY) - d.at;
        if (moved !== 0) onSize(d.from + grow * moved);
      }}
      onDoubleClick={() => onSize(null)}
      onKeyDown={(e) => {
        const keys = axis === 'x' ? { ArrowRight: 1, ArrowLeft: -1 } : { ArrowDown: 1, ArrowUp: -1 };
        const dir = keys[e.key as keyof typeof keys];
        if (dir) {
          e.preventDefault();
          e.stopPropagation();
          onSize(measure() + grow * dir * (e.shiftKey ? 64 : 16));
        } else if (e.key === 'Home' || e.key === 'End') {
          e.preventDefault();
          onSize(e.key === 'Home' ? min : max);
        }
      }}
    />
  );
}
