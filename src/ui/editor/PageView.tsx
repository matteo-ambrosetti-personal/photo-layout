import { memo } from 'react';
import type { AlbumFormat, PaperSpec, Photo, Project, Sheet } from '../../model/types';
import type { PageMap } from '../../model/bookPages';
import { sheetSizeMm } from '../../model/geometry';
import { SheetView } from './SheetView';

/** A strip of a design sheet (one page, or the front of a cover), drawn without bleed at a pixel width. */
export const SheetCrop = memo(function SheetCrop({
  sheet,
  format,
  photos,
  xMm,
  wMm,
  widthPx,
  paper,
  quality = 'thumb',
}: {
  sheet: Sheet;
  format: AlbumFormat;
  photos: Record<string, Photo>;
  xMm: number;
  wMm: number;
  widthPx: number;
  paper?: PaperSpec | null;
  quality?: 'thumb' | 'proxy';
}) {
  const scale = widthPx / wMm;
  const { h } = sheetSizeMm(format, sheet);
  const b = format.bleedMm;
  return (
    <div className="page-crop" style={{ width: widthPx, height: h * scale }}>
      <div
        style={{
          position: 'absolute',
          left: -(b + xMm) * scale,
          top: -b * scale,
        }}
      >
        <SheetView sheet={sheet} format={format} scale={scale} photos={photos} interactive={false} quality={quality} paper={paper} />
      </div>
    </div>
  );
});

export type Face = { kind: 'page'; n: number } | { kind: 'cover'; which: 'front' | 'back' };

/** A book page (by number) or a cover face, as it looks once printed and trimmed. */
export function FaceView({ project, photos, map, face, widthPx, quality }: { project: Project; photos: Record<string, Photo>; map: PageMap; face: Face; widthPx: number; quality?: 'thumb' | 'proxy' }) {
  const f = project.format;
  const paper = project.production.preview ? project.production.paper : null;
  if (face.kind === 'cover') {
    const sheet = project.sheets.find((s) => s.kind === 'cover');
    if (!sheet) return <BlankPage w={widthPx} h={(widthPx * f.heightMm) / f.widthMm} />;
    const xMm = face.which === 'front' ? f.widthMm + f.spineMm : 0;
    return <SheetCrop sheet={sheet} format={f} photos={photos} xMm={xMm} wMm={f.widthMm} widthPx={widthPx} paper={paper} quality={quality} />;
  }
  const page = map.pages.find((p) => p.number === face.n);
  if (!page) return <BlankPage w={widthPx} h={(widthPx * f.heightMm) / f.widthMm} />;
  const sheet = project.sheets[page.sheetIndex];
  const xMm = page.half === 'R' ? f.widthMm : 0;
  return <SheetCrop sheet={sheet} format={f} photos={photos} xMm={xMm} wMm={f.widthMm} widthPx={widthPx} paper={paper} quality={quality} />;
}

export function BlankPage({ w, h }: { w: number; h: number }) {
  return <div className="page-crop blank" style={{ width: w, height: h }} />;
}
