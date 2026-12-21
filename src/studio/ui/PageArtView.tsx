import { memo } from 'react';
import { PT_TO_MM } from '../../model/geometry';
import { fontStack, LINE_HEIGHT } from '../../model/text';
import { pageArt } from '../pageArt';
import type { BookDoc, Size } from '../types';
import { measurer, useStudio } from './context';

/** The contents of a page as SVG, in millimetres, to be placed inside any drawing. */
export const PageArtView = memo(function PageArtView({ doc, page, size, id }: { doc: BookDoc; page: number; size: Size; id: string }) {
  const { lib } = useStudio();
  const { photo, text } = pageArt(doc, page, size, measurer());
  const clip = `clip-${id}`;
  return (
    <>
      <rect width={size.w} height={size.h} fill="#fff" />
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
  ctx.font = `400 ${px}px ${fontStack(text.font)}`;
  const m = ctx.measureText('Hg');
  const asc = (m.fontBoundingBoxAscent ?? 80) / px;
  const desc = (m.fontBoundingBoxDescent ?? 20) / px;
  const mm = text.sizePt * PT_TO_MM;
  const x = text.box.x + text.box.w / 2;
  return (
    <text fontFamily={fontStack(text.font)} fontSize={mm} fill={text.color} textAnchor="middle">
      {text.lines.map((line, i) => (
        <tspan key={i} x={x} y={text.box.y + text.offset + mm * (i * LINE_HEIGHT + (LINE_HEIGHT - asc - desc) / 2 + asc)}>
          {line}
        </tspan>
      ))}
    </text>
  );
}
