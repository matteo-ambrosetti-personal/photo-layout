import { crossesFold, dpiLevel, effectiveDpi, frameBoxMm, textInSafeArea } from '../model/geometry';
import { sheetLabel } from '../model/ops';
import type { Id, LinkStatus, Photo, Project } from '../model/types';
import { isSrgbName } from '../imaging/icc';

export type Severity = 'error' | 'warning' | 'info';

export interface Issue {
  severity: Severity;
  message: string;
  sheetIndex?: number;
  regionId?: Id;
  frameId?: Id;
  textId?: Id;
}

/** Checks the album before printing. */
export function preflight(project: Project, photos: Record<Id, Photo>, linkStatus: Record<Id, LinkStatus>): Issue[] {
  const issues: Issue[] = [];
  const seenPhoto = new Set<Id>();
  const emptySheets: number[] = [];
  project.sheets.forEach((sheet, sheetIndex) => {
    const where = sheetLabel(project, sheetIndex);
    let emptyFrames = 0;
    for (const region of sheet.regions) {
      for (const frame of region.frames) {
        const p = frame.placement;
        if (!p) {
          emptyFrames++;
          continue;
        }
        const photo = photos[p.photoId];
        const at = { sheetIndex, regionId: region.id, frameId: frame.id };
        if (!photo) {
          issues.push({ severity: 'error', message: `${where}: a frame refers to a photo that was removed`, ...at });
          continue;
        }
        const box = frameBoxMm(project.format, sheet, region.side, frame.rect);
        const dpi = effectiveDpi(box.w, box.h, photo.width, photo.height, p);
        const lvl = dpiLevel(dpi);
        if (lvl === 'low') issues.push({ severity: 'error', message: `${where}: ${photo.fileName} prints at only ${Math.round(dpi)} dpi (zoom out or make the frame smaller)`, ...at });
        else if (lvl === 'fair') issues.push({ severity: 'warning', message: `${where}: ${photo.fileName} prints at ${Math.round(dpi)} dpi`, ...at });
        if (crossesFold(project.format, sheet, region.side, frame.rect)) issues.push({ severity: 'info', message: `${where}: ${photo.fileName} crosses the fold. Keep faces and key details away from the centre.`, ...at });
        if (seenPhoto.has(photo.id)) continue;
        seenPhoto.add(photo.id);
        const st = linkStatus[photo.id] ?? 'unknown';
        if (photo.printSource === 'proxy-only') issues.push({ severity: 'error', message: `${photo.fileName}: only a low-res copy is linked. Use Links > Find originals.`, ...at });
        else if (st === 'missing') issues.push({ severity: 'error', message: `${photo.fileName}: original not found. Use Links > Relink missing.`, ...at });
        else if (st === 'modified') issues.push({ severity: 'warning', message: `${photo.fileName}: original changed since import. Use Links > Refresh changed to update the preview.`, ...at });
        else if (st === 'offline' || st === 'no-permission') issues.push({ severity: 'warning', message: `${photo.fileName}: drive not connected or access not confirmed.`, ...at });
        if (photo.printSource === 'embedded-preview') issues.push({ severity: 'warning', message: `${photo.fileName}: RAW printed from its embedded camera preview. Link a developed TIFF/JPEG for best results.`, ...at });
        if (!isSrgbName(photo.colorProfile)) issues.push({ severity: 'warning', message: `${photo.fileName}: colour profile "${photo.colorProfile}". Export the master in sRGB for accurate colours.`, ...at });
      }
      for (const t of region.texts) {
        if (!textInSafeArea(project.format, sheet, region.side, t)) issues.push({ severity: 'warning', message: `${where}: text "${t.text.slice(0, 24)}" is outside the safe area and may be trimmed`, sheetIndex, regionId: region.id, textId: t.id });
      }
    }
    if (emptyFrames) emptySheets.push(sheetIndex);
  });
  if (emptySheets.length === 1) issues.push({ severity: 'info', message: `${sheetLabel(project, emptySheets[0])} has empty frames (they export as the background colour)`, sheetIndex: emptySheets[0] });
  else if (emptySheets.length > 1)
    issues.push({ severity: 'info', message: `${emptySheets.length} pages or spreads have empty frames, starting with ${sheetLabel(project, emptySheets[0])} (they export as the background colour)`, sheetIndex: emptySheets[0] });
  if (Object.values(linkStatus).length === 0 && Object.keys(photos).length) issues.unshift({ severity: 'info', message: 'Links have not been checked yet in this session. Open Links > Check links with the drive connected.' });
  const order: Record<Severity, number> = { error: 0, warning: 1, info: 2 };
  return issues.sort((a, b) => order[a.severity] - order[b.severity]);
}
