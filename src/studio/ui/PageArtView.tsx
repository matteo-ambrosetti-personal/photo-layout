import { memo } from 'react';
import { PT_TO_MM } from '../../model/geometry';
import { fontCss, fontStack, LINE_HEIGHT } from '../../model/text';
import { contentOf } from '../book';
import { pageArt } from '../pageArt';
import type { TextArt } from '../textArt';
import type { Shift } from '../thickness';
import type { BookDoc, Size } from '../types';
import { measurer, useStudio } from './context';

/** The contents of a page as SVG, in millimetres, to be placed inside any drawing. `hints` marks the empty places. */
export const PageArtView = memo(function PageArtView({ doc, page, size, id, shift, hints, wordHints }: { doc: BookDoc; page: number; size: Size; id: string; shift?: Shift; hints?: boolean; wordHints?: boolean }) {
  const { lib } = useStudio();
  const { background, frames, gaps, photos, shapes, texts } = pageArt(doc, page, size, measurer(), shift);
  const u = Math.min(size.w, size.h) / 100;
  return (
    <>
      <rect width={size.w} height={size.h} fill={background} />
      {photos.map((p) => (
        <g key={p.index}>
          <clipPath id={`clip-${id}-${p.index}`}>
            <rect x={p.clip.x} y={p.clip.y} width={p.clip.w} height={p.clip.h} />
          </clipPath>
          <g clipPath={`url(#clip-${id}-${p.index})`}>
            <Picture url={lib.urls.get(p.info.id)} box={p.display} turn={p.turn} />
          </g>
        </g>
      ))}
      {hints &&
        frames
          .filter((f) => !photos.some((p) => p.index === f.index))
          .map(({ index, box: b }) => {
            const [x, y] = [b.x + b.w / 2, b.y + b.h / 2];
            return (
              <g key={index} className="empty-place" strokeWidth={u * 0.5}>
                <rect x={b.x} y={b.y} width={b.w} height={b.h} strokeDasharray={`${u * 2} ${u * 1.6}`} />
                <path d={`M${x - 4 * u} ${y}h${8 * u}M${x} ${y - 4 * u}v${8 * u}`} />
              </g>
            );
          })}
      {wordHints &&
        contentOf(doc, page).place === 'gaps' &&
        gaps.map((b, i) => {
          const c = contentOf(doc, page);
          if ((i ? c.more[i - 1] : c.text)?.trim()) return null;
          const [x, y] = [b.x + b.w / 2, b.y + b.h / 2];
          return (
            <g key={i} className="empty-place" strokeWidth={u * 0.5}>
              <rect x={b.x} y={b.y} width={b.w} height={b.h} strokeDasharray={`${u * 2} ${u * 1.6}`} />
              <path d={`M${x - 4 * u} ${y - 2.5 * u}v${-2 * u}h${8 * u}v${2 * u}M${x} ${y - 4.5 * u}v${9 * u}M${x - 1.5 * u} ${y + 4.5 * u}h${3 * u}`} />
            </g>
          );
        })}
      {shapes.map((s, i) => (
        <rect key={i} x={s.box.x} y={s.box.y} width={s.box.w} height={s.box.h} fill={s.fill ?? 'none'} stroke={s.stroke ?? undefined} strokeWidth={s.widthMm} />
      ))}
      {texts.map((t, i) => (
        <Words key={i} text={t} />
      ))}
    </>
  );
});

function Picture({ url, box, turn }: { url?: string; box: { x: number; y: number; w: number; h: number }; turn: number }) {
  const side = turn % 180 !== 0;
  const w = side ? box.h : box.w;
  const h = side ? box.w : box.h;
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  return <image href={url} x={cx - w / 2} y={cy - h / 2} width={w} height={h} preserveAspectRatio="none" transform={turn ? `rotate(${turn} ${cx} ${cy})` : undefined} />;
}

function Words({ text: t }: { text: TextArt }) {
  // Baselines are worked out as the print renderer does, from the font's own ascent and descent.
  const px = 100;
  const ctx = measurer();
  ctx.font = fontCss({ italic: t.italic, weight: t.weight, fontFamily: t.font }, px);
  const m = ctx.measureText('Hg');
  const asc = (m.fontBoundingBoxAscent ?? 80) / px;
  const desc = (m.fontBoundingBoxDescent ?? 20) / px;
  const mm = t.sizePt * PT_TO_MM;
  // Words that read upwards are set across the box's height, then turned about its middle.
  const [cx, cy] = [t.box.x + t.box.w / 2, t.box.y + t.box.h / 2];
  const [w, h] = t.rotation ? [t.box.h, t.box.w] : [t.box.w, t.box.h];
  const x = cx - w / 2 + w * { left: 0, center: 0.5, right: 1 }[t.align];
  return (
    <text
      fontFamily={fontStack(t.font)}
      fontSize={mm}
      fontWeight={t.weight}
      fontStyle={t.italic ? 'italic' : undefined}
      fill={t.color}
      textAnchor={({ left: 'start', center: 'middle', right: 'end' } as const)[t.align]}
      transform={t.rotation ? `rotate(${t.rotation} ${cx} ${cy})` : undefined}
    >
      {t.lines.map((line, i) => (
        <tspan key={i} x={x} y={cy - h / 2 + t.offset + mm * (i * LINE_HEIGHT + (LINE_HEIGHT - asc - desc) / 2 + asc)}>
          {line}
        </tspan>
      ))}
    </text>
  );
}
