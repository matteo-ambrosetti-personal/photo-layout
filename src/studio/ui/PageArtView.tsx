import { memo } from 'react';
import { PT_TO_MM } from '../../model/geometry';
import { fontCss, fontStack, LINE_HEIGHT } from '../../model/text';
import { pageArt } from '../pageArt';
import type { Shift } from '../thickness';
import type { BookDoc, Size } from '../types';
import { measurer, useStudio } from './context';

/** The contents of a page as SVG, in millimetres, to be placed inside any drawing. */
export const PageArtView = memo(function PageArtView({ doc, page, size, id, shift }: { doc: BookDoc; page: number; size: Size; id: string; shift?: Shift }) {
  const { lib } = useStudio();
  const { background, photo, text } = pageArt(doc, page, size, measurer(), shift);
  const clip = `clip-${id}`;
  return (
    <>
      <rect width={size.w} height={size.h} fill={background} />
      {photo && (
        <>
          <clipPath id={clip}>
            <rect x={photo.clip.x} y={photo.clip.y} width={photo.clip.w} height={photo.clip.h} />
          </clipPath>
          <g clipPath={`url(#${clip})`}>
            <Picture url={lib.urls.get(photo.info.id)} box={photo.display} turn={photo.turn} />
          </g>
        </>
      )}
      {text && <Words text={text} />}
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

function Words({ text }: { text: NonNullable<ReturnType<typeof pageArt>['text']> }) {
  // Baselines are worked out as the print renderer does, from the font's own ascent and descent.
  const px = 100;
  const ctx = measurer();
  ctx.font = fontCss({ italic: text.italic, weight: text.weight, fontFamily: text.font }, px);
  const m = ctx.measureText('Hg');
  const asc = (m.fontBoundingBoxAscent ?? 80) / px;
  const desc = (m.fontBoundingBoxDescent ?? 20) / px;
  const mm = text.sizePt * PT_TO_MM;
  const x = text.box.x + text.box.w * { left: 0, center: 0.5, right: 1 }[text.align];
  return (
    <text fontFamily={fontStack(text.font)} fontSize={mm} fontWeight={text.weight} fontStyle={text.italic ? 'italic' : undefined} fill={text.color} textAnchor={({ left: 'start', center: 'middle', right: 'end' } as const)[text.align]}>
      {text.lines.map((line, i) => (
        <tspan key={i} x={x} y={text.box.y + text.offset + mm * (i * LINE_HEIGHT + (LINE_HEIGHT - asc - desc) / 2 + asc)}>
          {line}
        </tspan>
      ))}
    </text>
  );
}
