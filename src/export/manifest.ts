import { effectiveDpi, frameBoxMm, layoutPlacement, rectToBox, regionBoxMm } from '../model/geometry';
import { sheetLabel } from '../model/ops';
import type { Photo, Project } from '../model/types';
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
      }[];
      texts: { text: string; font: string; sizePt: number; xMm: number; yMm: number; widthMm: number; heightMm: number }[];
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
            dpi = Math.round(effectiveDpi(box.w, box.h, photo.width, photo.height, p));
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
          };
        }),
        texts: region.texts.map((t) => {
          const b = rectToBox(t.rect, regionBoxMm(project.format, sheet, region.side));
          return { text: t.text, font: t.fontFamily, sizePt: t.fontSizePt, xMm: r1(b.x), yMm: r1(b.y), widthMm: r1(b.w), heightMm: r1(b.h) };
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
