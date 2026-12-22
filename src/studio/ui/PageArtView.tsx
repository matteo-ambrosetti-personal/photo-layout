import { memo, useId } from 'react';
import { PT_TO_MM } from '../../model/geometry';
import { fontCss, fontStack, LINE_HEIGHT } from '../../model/text';
import { contentOf } from '../book';
import { pageArt } from '../pageArt';
import type { FineArt, PathArt, PieceArt } from '../extras';
import type { TextArt } from '../textArt';
import type { Shift } from '../thickness';
import type { BookDoc, Size } from '../types';
import { measurer, useStudio } from './context';

/** The contents of a page as SVG, in millimetres, to be placed inside any drawing. `hints` marks the empty places. */
export const PageArtView = memo(function PageArtView({ doc, page, size, id, shift, hints, wordHints, fine: letters }: { doc: BookDoc; page: number; size: Size; id: string; shift?: Shift; hints?: boolean; wordHints?: boolean; /** Draw the tiny words themselves, not only the line they make. */ fine?: boolean }) {
  const { lib } = useStudio();
  const { background, frames, gaps, photos, shapes, pieces, reveal, paths, texts, fine } = pageArt(doc, page, size, measurer(), shift);
  const u = Math.min(size.w, size.h) / 100;
  return (
    <g style={{ isolation: 'isolate' }}>
      <rect width={size.w} height={size.h} fill={background} />
      <g id={`photos-${id}`}>
      {photos.map((p) => (
        <g key={p.index}>
          <clipPath id={`clip-${id}-${p.index}`}>
            <rect x={p.clip.x} y={p.clip.y} width={p.clip.w} height={p.clip.h} />
          </clipPath>
          <g clipPath={`url(#clip-${id}-${p.index})`}>
            {p.tone && <OneInk id={`ink-${id}-${p.index}`} ink={p.tone} />}
            <Picture url={lib.urls.get(p.info.id)} box={p.display} turn={p.turn} filter={p.tone ? `url(#ink-${id}-${p.index})` : undefined} />
            {p.tone && reveal.length > 0 && (
              <>
                <mask id={`reveal-${id}-${p.index}`} maskUnits="userSpaceOnUse" x={0} y={0} width={size.w} height={size.h}>
                  <Lines paths={reveal} />
                </mask>
                <g mask={`url(#reveal-${id}-${p.index})`}>
                  <Picture url={lib.urls.get(p.info.id)} box={p.display} turn={p.turn} />
                </g>
              </>
            )}
          </g>
        </g>
      ))}
      </g>
      <Pieces pieces={pieces} of={id} />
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
      {paths.length > 0 && (
        <>
          <clipPath id={`page-${id}`}>
            <rect width={size.w} height={size.h} />
          </clipPath>
          <Lines paths={paths} clip={`url(#page-${id})`} />
        </>
      )}
      {texts.map((t, i) => (
        <Words key={i} text={t} />
      ))}
      {fine.map((f, i) => (
        <Fine key={i} art={f} letters={letters} />
      ))}
    </g>
  );
});

/** The photo in one ink: its light and dark from that ink to white, as the print renderer does it. */
function OneInk({ id, ink }: { id: string; ink: string }) {
  const rows = [1, 3, 5].map((i) => {
    const c = parseInt(ink.slice(i, i + 2), 16) / 255;
    return [0.299, 0.587, 0.114].map((k) => (k * (1 - c)).toFixed(4)).join(' ') + ` 0 ${c.toFixed(4)}`;
  });
  return (
    <filter id={id} colorInterpolationFilters="sRGB" x="0" y="0" width="1" height="1">
      <feColorMatrix values={`${rows.join(' ')} 0 0 0 1 0`} />
    </filter>
  );
}

/** Parts of a page's photos drawn again. `of` is the id the page was drawn with. */
export function Pieces({ pieces, of }: { pieces: PieceArt[]; of: string }) {
  const id = useId();
  return pieces.map((p, i) => (
    <g key={i} opacity={p.opacity} clipPath={`url(#${id}-${i})`}>
      <clipPath id={`${id}-${i}`}>
        <path d={p.d} />
      </clipPath>
      <use href={`#photos-${of}`} transform={`matrix(${p.move.join(' ')})`} />
    </g>
  ));
}

/** Each line is clipped by itself: a group with a clip would keep see-through ink from reaching the photo. */
export const Lines = ({ paths, clip }: { paths: PathArt[]; clip?: string }) => (
  <>
    {paths.map((p, i) =>
      p.over?.length ? (
        <g key={i} opacity={p.opacity} clipPath={clip}>
          <Lines paths={[{ ...p, opacity: undefined, over: undefined }, ...p.over]} />
        </g>
      ) : (
      <path key={i} d={p.d} clipPath={clip} opacity={p.opacity} fill={p.fill ?? 'none'} stroke={p.stroke ?? undefined} strokeWidth={p.widthMm} strokeLinecap={p.cap} strokeLinejoin="round" strokeDasharray={p.dash?.join(' ')} style={p.blend ? { mixBlendMode: p.blend } : undefined} />
      ),
    )}
  </>
);

/** Tiny words. In small pictures of the page they are only the line or the speck they look like from afar. */
export function Fine({ art: f, letters }: { art: FineArt; letters?: boolean }) {
  const mm = f.sizePt * PT_TO_MM;
  if (!letters && f.trail) return <path d={f.trail} fill="none" stroke={f.color} strokeWidth={mm * 0.4} opacity={0.6} />;
  return (
    <g fontFamily={fontStack(f.font)} fontSize={mm} fill={f.color}>
      {f.runs.map((r, i) => (
        <text key={i} transform={`translate(${r.x.toFixed(4)} ${r.y.toFixed(4)})${r.angle ? ` rotate(${((r.angle * 180) / Math.PI).toFixed(2)})` : ''}`}>
          {r.text}
        </text>
      ))}
    </g>
  );
}

function Picture({ url, box, turn, filter }: { url?: string; filter?: string; box: { x: number; y: number; w: number; h: number }; turn: number }) {
  const side = turn % 180 !== 0;
  const w = side ? box.h : box.w;
  const h = side ? box.w : box.h;
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  return <image href={url} filter={filter} x={cx - w / 2} y={cy - h / 2} width={w} height={h} preserveAspectRatio="none" transform={turn ? `rotate(${turn} ${cx} ${cy})` : undefined} />;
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
