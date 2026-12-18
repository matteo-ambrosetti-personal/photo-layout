import { bindingZone, crossesFold, dpiLevel, frameDpi, rectToBox, regionBoxMm, textInSafeArea } from '../model/geometry';
import { layoutCtx, sheetLabel } from '../model/ops';
import { bookPages, isUnprinted } from '../model/bookPages';
import { technique } from '../model/techniques';
import { isDiy } from '../model/production';
import { impose } from './imposition';
import type { Id, LinkStatus, Photo, Project } from '../model/types';
import { isSrgbName } from '../imaging/icc';
import { DEFAULT_FONT } from '../model/text';

export type Severity = 'error' | 'warning' | 'info';

export interface Issue {
  severity: Severity;
  message: string;
  sheetIndex?: number;
  regionId?: Id;
  frameId?: Id;
  textId?: Id;
}

export interface PreflightOptions {
  /** Whether a text font prints as designed on this computer (fonts on the computer need permission). */
  fontAvailable?(family: string, source: 'bundled' | 'local' | undefined): boolean;
}

/** Checks the album before printing. */
export function preflight(project: Project, photos: Record<Id, Photo>, linkStatus: Record<Id, LinkStatus>, opts: PreflightOptions = {}): Issue[] {
  const issues: Issue[] = [];
  const seenPhoto = new Set<Id>();
  const emptySheets: number[] = [];
  const missingFonts = new Set<string>();
  const map = bookPages(project);
  project.sheets.forEach((sheet, sheetIndex) => {
    const where = sheetLabel(project, sheetIndex);
    let emptyFrames = 0;
    for (const region of sheet.regions) {
      // The inside of a cover does not print: its frames are neither empty nor checked (bindingIssues warns about content there).
      if (sheet.kind === 'page' && isUnprinted(map, sheetIndex, region.side)) continue;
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
        const dpi = frameDpi(project.format, sheet, region.side, frame, photo) ?? 0;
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
        if (opts.fontAvailable && !opts.fontAvailable(t.fontFamily, t.fontSource) && !missingFonts.has(t.fontFamily)) {
          missingFonts.add(t.fontFamily);
          issues.push({
            severity: 'warning',
            message: `${where}: text "${t.text.slice(0, 24)}" uses ${t.fontFamily}, a font on this computer that the app cannot read yet. Open the text's Font list and click "Use fonts on this computer", or it may print in ${DEFAULT_FONT}.`,
            sheetIndex,
            regionId: region.id,
            textId: t.id,
          });
        }
      }
    }
    if (emptyFrames) emptySheets.push(sheetIndex);
  });
  issues.push(...bindingIssues(project));
  if (emptySheets.length === 1) issues.push({ severity: 'info', message: `${sheetLabel(project, emptySheets[0])} has empty frames (they export as the background colour)`, sheetIndex: emptySheets[0] });
  else if (emptySheets.length > 1)
    issues.push({ severity: 'info', message: `${emptySheets.length} pages or spreads have empty frames, starting with ${sheetLabel(project, emptySheets[0])} (they export as the background colour)`, sheetIndex: emptySheets[0] });
  if (Object.values(linkStatus).length === 0 && Object.keys(photos).length) issues.unshift({ severity: 'info', message: 'Links have not been checked yet in this session. Open Links > Check links with the drive connected.' });
  const order: Record<Severity, number> = { error: 0, warning: 1, info: 2 };
  return issues.sort((a, b) => order[a.severity] - order[b.severity]);
}

/** Checks that depend on the chosen technique, paper and printed sheet. */
export function bindingIssues(project: Project): Issue[] {
  const out: Issue[] = [];
  const prod = project.production;
  if (!isDiy(prod)) return out;
  const t = technique(prod.techniqueId);
  const map = bookPages(project);
  // Photos or text hidden in the binding (holes, glue, coil).
  const hidden = ['stab', 'screw-post', 'glue', 'coil', 'japanese-fold', 'back-to-back'].includes(t.id);
  project.sheets.forEach((sheet, sheetIndex) => {
    const where = sheetLabel(project, sheetIndex);
    for (const region of sheet.regions) {
      if (isUnprinted(map, sheetIndex, region.side) && (region.frames.some((f) => f.placement) || region.texts.length))
        out.push({ severity: 'warning', message: `${where}: content on the inside of the cover is not printed`, sheetIndex, regionId: region.id });
      if (!hidden) continue;
      const ctx = layoutCtx(project, sheetIndex, region, map);
      const rb = regionBoxMm(project.format, sheet, region.side);
      const zone = bindingZone({ w: rb.w, h: rb.h }, ctx);
      if (!zone) continue;
      const hits = (r: { x: number; y: number; w: number; h: number }) => {
        const b = rectToBox(r, { x: 0, y: 0, w: rb.w, h: rb.h });
        return b.x < zone.x + zone.w - 0.5 && b.x + b.w > zone.x + 0.5;
      };
      for (const f of region.frames)
        if (f.placement && hits(f.rect)) out.push({ severity: 'warning', message: `${where}: a photo reaches into the ${ctx.bindingMm} mm binding margin, where ${t.holes === 'edge' ? 'holes are punched' : 'the binding hides it'}`, sheetIndex, regionId: region.id, frameId: f.id });
      for (const tx of region.texts) if (hits(tx.rect)) out.push({ severity: 'warning', message: `${where}: text reaches into the binding margin`, sheetIndex, regionId: region.id, textId: tx.id });
    }
  });
  const plan = impose({ pageCount: map.pages.length, trimW: project.format.widthMm, trimH: project.format.heightMm, bleed: project.format.bleedMm, prod });
  for (const w of plan.warnings) out.push({ severity: /do not fit|cannot be printed/.test(w) ? 'error' : 'warning', message: w });
  if (plan.blanksAdded) out.push({ severity: 'info', message: `${t.name} needs a multiple of ${t.pageMultiple} pages: ${plan.blanksAdded} blank page(s) will be added at the end.` });
  if (t.fixedPages && map.pages.length < t.fixedPages) out.push({ severity: 'info', message: `${t.name}: ${t.fixedPages - map.pages.length} page(s) of the ${t.fixedPages} are still empty.` });
  if (prod.paper.finish === 'gloss' && (t.id === 'glue' || t.id === 'drum-leaf' || t.id === 'back-to-back')) out.push({ severity: 'warning', message: `Glue holds poorly on glossy paper: test a sample, or choose a matte paper for ${t.name}.` });
  if (prod.paper.sides === 'one' && prod.sides === 'double') out.push({ severity: 'error', message: `${prod.paper.name} cannot be printed on both sides. Choose one-sided printing in Book > Printing.` });
  if (prod.colour.mode === 'cmyk' && !prod.colour.profileId) out.push({ severity: 'error', message: 'CMYK output needs the printer\'s ICC profile (Book > Printing > Colour).' });
  return out;
}
