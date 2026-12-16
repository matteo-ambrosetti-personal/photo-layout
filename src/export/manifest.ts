import { frameBoxMm, frameDpi, layoutPlacement, rectToBox, regionBoxMm } from '../model/geometry';
import { sheetLabel } from '../model/ops';
import type { Dash, FrameBorder, Gradient, Photo, Project } from '../model/types';
import { lineEnds } from '../model/graphics';
import { printRef } from '../files/linker';

/**
 * A plain description of the layout: where each photo goes, which high-res
 * file it is and how it is cropped (in original pixels). Useful to hand the
 * job to a print lab or to rebuild it in InDesign / Affinity Publisher.
 */
export interface Manifest {
  album: string;
  generatedAt: string;
  format: Project['format'];
  sheets: {
    index: number;
    label: string;
    kind: string;
    regions: {
      side: string;
      background: string;
      gradient: Gradient | null;
      frames: {
        frame: number;
        xMm: number;
        yMm: number;
        widthMm: number;
        heightMm: number;
        photo: string | null;
        highResFolder: string | null;
        highResPath: string | null;
        printSource: string | null;
        cropPx: { x: number; y: number; width: number; height: number } | null;
        rotation: number;
        mirrored: boolean;
        tone: string;
        effectiveDpi: number | null;
        border: FrameBorder | null;
      }[];
      texts: { text: string; font: string; sizePt: number; align: string; valign: string; xMm: number; yMm: number; widthMm: number; heightMm: number }[];
      /** Lines (from x1, y1 to x2, y2) and boxes, in mm on the sheet. */
      shapes: { kind: 'line' | 'box'; x1Mm: number; y1Mm: number; x2Mm: number; y2Mm: number; stroke: string; strokePt: number; dash: Dash; fill: string | null }[];
    }[];
  }[];
}

const r1 = (v: number) => Math.round(v * 10) / 10;

export function buildManifest(project: Project, photos: Record<string, Photo>, folderNames: Record<string, string>): Manifest {
  return {
    album: project.name,
    generatedAt: new Date().toISOString(),
    format: project.format,
    sheets: project.sheets.map((sheet, index) => ({
      index: index + 1,
      label: sheetLabel(project, index),
      kind: sheet.kind,
      regions: sheet.regions.map((region) => ({
        side: region.side,
        background: region.background,
        gradient: region.fill ?? null,
        frames: region.frames.map((f, fi) => {
          const box = frameBoxMm(project.format, sheet, region.side, f.rect);
          const p = f.placement;
          const photo = p ? photos[p.photoId] : undefined;
          const ref = photo ? printRef(photo) : null;
          let crop = null;
          let dpi = null;
          if (p && photo) {
            const l = layoutPlacement(box.w, box.h, photo.width, photo.height, p);
            // Crop in pixels of the upright original (EXIF orientation applied), before the album rotation.
            crop = { x: Math.round(l.src.x * photo.width), y: Math.round(l.src.y * photo.height), width: Math.round(l.src.w * photo.width), height: Math.round(l.src.h * photo.height) };
            dpi = Math.round(frameDpi(project.format, sheet, region.side, f, photo) ?? 0);
          }
          return {
            frame: fi + 1,
            xMm: r1(box.x),
            yMm: r1(box.y),
            widthMm: r1(box.w),
            heightMm: r1(box.h),
            photo: photo?.fileName ?? null,
            highResFolder: ref ? folderNames[ref.folderId] ?? null : null,
            highResPath: ref?.relativePath ?? null,
            printSource: photo?.printSource ?? null,
            cropPx: crop,
            rotation: p?.rotation ?? 0,
            mirrored: p?.flipH ?? false,
            tone: p?.tone ?? 'colour',
            effectiveDpi: dpi,
            border: f.border && f.border.widthPt > 0 ? f.border : null,
          };
        }),
        texts: region.texts.map((t) => {
          const b = rectToBox(t.rect, regionBoxMm(project.format, sheet, region.side));
          return { text: t.text, font: t.fontFamily, sizePt: t.fontSizePt, align: t.align, valign: t.valign ?? 'top', xMm: r1(b.x), yMm: r1(b.y), widthMm: r1(b.w), heightMm: r1(b.h) };
        }),
        shapes: (region.shapes ?? []).map((sh) => {
          const e = lineEnds(sh.rect, regionBoxMm(project.format, sheet, region.side));
          return { kind: sh.kind, x1Mm: r1(e.x1), y1Mm: r1(e.y1), x2Mm: r1(e.x2), y2Mm: r1(e.y2), stroke: sh.stroke, strokePt: sh.strokePt, dash: sh.dash, fill: sh.fill };
        }),
      })),
    })),
  };
}

export function manifestCsv(m: Manifest): string {
  const rows = [['sheet', 'label', 'side', 'frame', 'x_mm', 'y_mm', 'width_mm', 'height_mm', 'photo', 'highres_folder', 'highres_path', 'print_source', 'crop_x_px', 'crop_y_px', 'crop_w_px', 'crop_h_px', 'rotation', 'mirrored', 'tone', 'effective_dpi']];
  for (const s of m.sheets)
    for (const r of s.regions)
      for (const f of r.frames)
        rows.push([s.index, s.label, r.side, f.frame, f.xMm, f.yMm, f.widthMm, f.heightMm, f.photo ?? '', f.highResFolder ?? '', f.highResPath ?? '', f.printSource ?? '', f.cropPx?.x ?? '', f.cropPx?.y ?? '', f.cropPx?.width ?? '', f.cropPx?.height ?? '', f.rotation, f.mirrored, f.tone, f.effectiveDpi ?? ''].map(String));
  return rows.map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\n') + '\n';
}
