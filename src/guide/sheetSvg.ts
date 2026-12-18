import type { ImpositionPlan, Mark, Side, Slot } from '../export/imposition';

/**
 * Pure SVG drawings of printed sheets, used by the Print & bind preview, the
 * technique guide and the offline assembly guide.
 */

export const MARK_STYLE: Record<Mark['kind'], { stroke: string; dash?: string; width: number; label: string }> = {
  crop: { stroke: '#111', width: 0.35, label: 'Cut (crop mark)' },
  cut: { stroke: '#111', width: 0.5, label: 'Cut' },
  'fold-valley': { stroke: '#2f6fdf', dash: '4 2', width: 0.6, label: 'Valley fold (folds towards you)' },
  'fold-mountain': { stroke: '#d0453a', dash: '5 2 1 2', width: 0.6, label: 'Mountain fold (folds away)' },
  slit: { stroke: '#d0453a', width: 1.4, label: 'Cut slit' },
  glue: { stroke: '#c98a00', width: 0.5, label: 'Glue' },
  staple: { stroke: '#555', width: 1.2, label: 'Staple' },
};

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export interface SvgOptions {
  /** Pixel width of the drawing. */
  width: number;
  /** Page thumbnails by page number (object URLs or data URLs). */
  thumbs?: Record<number, string>;
  title?: string;
  showPrintable?: boolean;
  printerMarginMm?: number;
  /** Draw folds inside forms (not only margin ticks). */
  showFoldLines?: boolean;
  lines?: Mark[];
  /** Page numbers to outline (the pages being edited). */
  highlight?: number[];
}

function slotSvg(s: Slot, opts: SvgOptions, scale: number): string {
  const fs = Math.min(s.w, s.h) * 0.32;
  const cx = s.x + s.w / 2;
  const cy = s.y + s.h / 2;
  const rot = s.rotation === 180 ? ` transform="rotate(180 ${cx} ${cy})"` : '';
  if (s.kind === 'glue-tab') return `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" fill="url(#glue)" stroke="#c98a00" stroke-width="${0.4}"/><text x="${cx}" y="${cy}" font-size="${Math.min(6, s.w * 0.4)}" text-anchor="middle" dominant-baseline="middle" fill="#8a5d00" transform="rotate(-90 ${cx} ${cy})">glue</text>`;
  if (s.kind === 'spine') return `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" fill="#e9e4d8" stroke="#999" stroke-width="0.3"/>`;
  const thumb = s.page !== null ? opts.thumbs?.[s.page] : undefined;
  const nudge = s.nudgeMm ?? 0;
  let out = `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" fill="${s.page === null ? '#ececec' : '#fbfaf7'}" stroke="#b9b5ac" stroke-width="0.3"/>`;
  // a zine page moved sideways (page shift) draws its content moved
  out += `<g${nudge ? ` transform="translate(${nudge} 0)"` : ''}><g${rot}>`;
  if (thumb) out += `<image href="${esc(thumb)}" x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" preserveAspectRatio="xMidYMid slice" opacity="0.92"/>`;
  const label = s.page === null ? 'blank' : String(s.page);
  out += `<text x="${cx}" y="${cy}" font-size="${s.page === null ? fs * 0.45 : fs}" font-family="Inter, sans-serif" font-weight="700" text-anchor="middle" dominant-baseline="central" fill="${thumb ? '#fff' : '#6d685e'}" ${thumb ? 'stroke="#000" stroke-opacity="0.55" stroke-width="' + fs * 0.04 + '"' : ''}>${label}</text>`;
  // spine side: a thick bar
  if (s.spine && s.page !== null) {
    const t = Math.max(1, 1.4 / scale);
    const bar = { left: [s.x, s.y, t, s.h], right: [s.x + s.w - t, s.y, t, s.h], top: [s.x, s.y, s.w, t], bottom: [s.x, s.y + s.h - t, s.w, t] }[s.spine];
    out += `<rect x="${bar[0]}" y="${bar[1]}" width="${bar[2]}" height="${bar[3]}" fill="#2f6fdf" opacity="0.7"/>`;
  }
  // "top" arrow so upside-down panels are obvious
  out += `<path d="M ${cx} ${s.y + s.h * 0.1} l ${-s.w * 0.05} ${s.h * 0.06} h ${s.w * 0.1} z" fill="${thumb ? '#fff' : '#a29d92'}"/>`;
  out += `</g></g>`;
  if (s.page !== null && opts.highlight?.includes(s.page)) {
    const t = Math.max(0.8, 2.2 / scale);
    out += `<rect x="${s.x + t / 2}" y="${s.y + t / 2}" width="${s.w - t}" height="${s.h - t}" fill="#e7a83c" fill-opacity="0.18" stroke="#e7a83c" stroke-width="${t}"/>`;
  }
  if (s.creepMm > 0.01 && s.spine) out += `<text x="${s.x + 2}" y="${s.y + s.h - 2}" font-size="${Math.max(3, fs * 0.16)}" fill="#2f6fdf">creep ${s.creepMm.toFixed(2)} mm</text>`;
  return out;
}

function markSvg(m: Mark): string {
  const st = MARK_STYLE[m.kind];
  return `<line x1="${m.x1}" y1="${m.y1}" x2="${m.x2}" y2="${m.y2}" stroke="${st.stroke}" stroke-width="${st.width}"${st.dash ? ` stroke-dasharray="${st.dash}"` : ''}/>`;
}

export function sideSvg(plan: Pick<ImpositionPlan, 'sheetW' | 'sheetH'>, side: Side, opts: SvgOptions): string {
  const { sheetW: W, sheetH: H } = plan;
  const scale = opts.width / W;
  const height = Math.round(H * scale);
  let body = `<defs><pattern id="glue" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="3" fill="#fff4d6"/><line x1="0" y1="0" x2="0" y2="3" stroke="#e0b54a" stroke-width="1"/></pattern></defs>`;
  body += `<rect x="0" y="0" width="${W}" height="${H}" fill="#fff" stroke="#888" stroke-width="0.5"/>`;
  if (opts.showPrintable && opts.printerMarginMm) {
    const m = opts.printerMarginMm;
    body += `<rect x="${m}" y="${m}" width="${W - 2 * m}" height="${H - 2 * m}" fill="none" stroke="#9aa" stroke-width="0.3" stroke-dasharray="2 2"/>`;
  }
  for (const s of side.slots) body += slotSvg(s, opts, scale);
  if (opts.showFoldLines && opts.lines) for (const l of opts.lines) body += markSvg(l);
  for (const m of side.marks) body += markSvg(m);
  if (opts.title) body += `<text x="${W / 2}" y="${H - 1.5}" font-size="${Math.max(3, 9 / scale)}" text-anchor="middle" fill="#666" font-family="Inter, sans-serif">${esc(opts.title)}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${opts.width}" height="${height}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.title ?? 'Printed sheet')}">${body}</svg>`;
}

/** Folds and cuts inside the forms placed on a sheet (for diagrams; the PDF only prints margin ticks). */
export function innerLines(plan: ImpositionPlan, sheetIndex: number, back: boolean): Mark[] {
  const sheet = plan.sheets[sheetIndex];
  const side = back ? sheet.back : sheet.front;
  if (!side) return [];
  const out: Mark[] = [];
  // A form printed more than once (copies) is located by its first slot, in order of appearance.
  const seen = new Map<number, number>();
  for (const fid of sheet.formIds) {
    const form = plan.forms[fid];
    const slots = (back ? form.back : form.front) ?? [];
    if (!slots.length) continue;
    const nth = seen.get(fid) ?? 0;
    seen.set(fid, nth + 1);
    const placed = side.slots.filter((s) => s.page === slots[0].page && s.kind === slots[0].kind && Math.abs(s.w - slots[0].w * plan.scale) < 1e-6)[nth];
    if (!placed) continue;
    const ox = placed.x - slots[0].x * plan.scale;
    const oy = placed.y - slots[0].y * plan.scale;
    for (const l of form.lines) {
      const mirrored = back ? { ...l, x1: form.w - l.x1, x2: form.w - l.x2, kind: l.kind === 'fold-valley' ? ('fold-mountain' as const) : l.kind === 'fold-mountain' ? ('fold-valley' as const) : l.kind } : l;
      out.push({ ...mirrored, x1: ox + mirrored.x1 * plan.scale, x2: ox + mirrored.x2 * plan.scale, y1: oy + mirrored.y1 * plan.scale, y2: oy + mirrored.y2 * plan.scale });
    }
  }
  return out;
}

export function legendSvg(kinds: Mark['kind'][]): string {
  const rows = [...new Set(kinds)].map((k, i) => {
    const st = MARK_STYLE[k];
    return `<g transform="translate(0 ${i * 16})"><line x1="0" y1="8" x2="28" y2="8" stroke="${st.stroke}" stroke-width="${st.width * 3}"${st.dash ? ` stroke-dasharray="${st.dash.split(' ').map((v) => Number(v) * 2).join(' ')}"` : ''}/><text x="36" y="12" font-size="11" fill="currentColor" font-family="Inter, sans-serif">${esc(st.label)}</text></g>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="${rows.length * 16 + 4}">${rows.join('')}</svg>`;
}

/** Only the marks and folds of a sheet side, to lay over pages drawn some other way. */
export function marksSvg(plan: Pick<ImpositionPlan, 'sheetW' | 'sheetH'>, side: Side, lines: Mark[], width: number): string {
  const { sheetW: W, sheetH: H } = plan;
  let body = '';
  for (const l of lines) body += markSvg(l);
  for (const m of side.marks) body += markSvg(m);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${Math.round((H * width) / W)}" viewBox="0 0 ${W} ${H}" aria-hidden="true">${body}</svg>`;
}
