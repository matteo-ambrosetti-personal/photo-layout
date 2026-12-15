import type { ImpositionPlan, Slot } from '../export/imposition';

/**
 * Exploded cross-sections: how the folded or cut pieces sit in the finished
 * book, seen from the head (top edge) with the spine on the left.
 */

const INK = '#3b3934';
const EDGE = '#8f897d';
const BLUE = '#2f6fdf';
const GLUE = '#e8b23a';
const ACCENT = '#d0453a';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const label = (x: number, y: number, s: string, anchor = 'start', size = 10, color = INK) => `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" text-anchor="${anchor}" font-family="Inter, sans-serif">${esc(s)}</text>`;
const pages = (slots: Slot[] | null | undefined) => (slots ?? []).filter((s) => s.kind === 'page').map((s) => (s.page === null ? '–' : String(s.page)));

export function explodedSvg(plan: ImpositionPlan, width = 640): string {
  const t = plan.technique;
  const forms = plan.forms;
  let body = '';
  let height = 200;
  switch (t.structure) {
    case 'folio-sections': {
      const sections = plan.sections.length ? plan.sections : [forms.map((f) => f.id)];
      const per = Math.max(...sections.map((s) => s.length));
      const gap = 22;
      height = Math.max(180, per * 2 * gap + 80);
      const secW = Math.min(560, (width - 40) / sections.length);
      sections.forEach((ids, si) => {
        const x0 = 30 + si * secW;
        const cy = height / 2;
        body += label(x0, 18, sections.length > 1 ? `Section ${si + 1}` : 'Single section', 'start', 11, BLUE);
        ids.forEach((id, i) => {
          const f = forms[id];
          const spread = (ids.length - i) * gap;
          const tipX = x0 + 6 + i * 3;
          const endX = x0 + secW - 30;
          // folded sheet: spine at the left, open towards the fore-edge
          body += `<path d="M ${endX} ${cy - spread} L ${tipX + 10} ${cy - spread} Q ${tipX} ${cy - spread} ${tipX} ${cy} Q ${tipX} ${cy + spread} ${tipX + 10} ${cy + spread} L ${endX} ${cy + spread}" fill="none" stroke="${i === 0 ? INK : EDGE}" stroke-width="${i === 0 ? 2 : 1.4}"/>`;
          const [outL, outR] = pages(f.front);
          const [inL, inR] = pages(f.back);
          body += label(endX + 3, cy - spread + 4, `${outR}·${inL}`, 'start', 9);
          body += label(endX + 3, cy + spread + 4, `${inR}·${outL}`, 'start', 9);
        });
        if (t.id === 'signatures' || t.id === 'saddle') body += `<line x1="${x0 + 4}" y1="${height / 2 - per * gap - 8}" x2="${x0 + 4}" y2="${height / 2 + per * gap + 8}" stroke="${ACCENT}" stroke-dasharray="3 3" stroke-width="1.5"/>`;
      });
      body += label(width / 2, height - 8, 'Seen from the head: spine on the left, numbers are the pages on each side of each leaf', 'middle', 10, EDGE);
      break;
    }
    case 'leaves':
    case 'mounted-leaves': {
      const leaves = forms.filter((f) => f.kind !== 'mount-back');
      const n = Math.min(leaves.length, 14);
      height = n * 14 + 60;
      for (let i = 0; i < n; i++) {
        const f = leaves[i];
        const y = 30 + i * 14;
        const mounted = f.kind === 'mount-front';
        const pair = mounted ? forms[f.id + 1] : null;
        body += `<line x1="40" y1="${y}" x2="${width - 90}" y2="${y}" stroke="${INK}" stroke-width="1.6"/>`;
        if (mounted) body += `<line x1="40" y1="${y + 4}" x2="${width - 90}" y2="${y + 4}" stroke="${EDGE}" stroke-width="1.6"/><rect x="40" y="${y + 1}" width="${width - 130}" height="2" fill="${GLUE}"/>`;
        const p = mounted ? `${pages(f.front)[0]} / ${pages(pair?.front)[0]}` : `${pages(f.front)[0]} / ${pages(f.back)[0] ?? 'blank'}`;
        body += label(width - 84, y + 4, `leaf ${i + 1}: ${p}`, 'start', 9);
      }
      if (leaves.length > n) body += label(40, 30 + n * 14 + 4, `… ${leaves.length - n} more leaves`, 'start', 9, EDGE);
      body += `<rect x="30" y="20" width="10" height="${n * 14 + 6}" fill="${BLUE}" opacity="0.25"/>`;
      body += label(width / 2, height - 6, 'Stack of leaves seen from the head, spine (binding) on the left', 'middle', 10, EDGE);
      break;
    }
    case 'fore-edge-fold': {
      const n = Math.min(forms.length, 12);
      height = n * 18 + 60;
      for (let i = 0; i < n; i++) {
        const y = 28 + i * 18;
        const f = forms[i];
        const [a, b] = pages(f.front);
        body += `<path d="M 40 ${y} L ${width - 110} ${y} Q ${width - 100} ${y} ${width - 100} ${y + 5} Q ${width - 100} ${y + 10} ${width - 110} ${y + 10} L 40 ${y + 10}" fill="none" stroke="${INK}" stroke-width="1.5"/>`;
        body += label(width - 92, y + 9, `${a} outside top, ${b} outside bottom`, 'start', 9);
      }
      body += `<rect x="30" y="22" width="10" height="${n * 18}" fill="${BLUE}" opacity="0.25"/>`;
      body += label(width / 2, height - 6, 'Each sheet folded print-out at the fore-edge (right); open edges bound at the spine (left)', 'middle', 10, EDGE);
      break;
    }
    case 'spread-sheets': {
      const n = Math.min(forms.length, 10);
      height = n * 22 + 60;
      for (let i = 0; i < n; i++) {
        const y = 26 + i * 22;
        const [a, b] = pages(forms[i].front);
        body += `<path d="M ${width - 120} ${y} L 52 ${y} Q 40 ${y} 40 ${y + 6} Q 40 ${y + 12} 52 ${y + 12} L ${width - 120} ${y + 12}" fill="none" stroke="${INK}" stroke-width="1.5"/>`;
        body += label(width - 112, y + 10, `spread ${i + 1}: ${a} | ${b} inside`, 'start', 9);
        if (i < n - 1) body += `<rect x="50" y="${y + 13}" width="14" height="8" fill="${GLUE}"/><rect x="${width - 140}" y="${y + 13}" width="14" height="8" fill="${GLUE}"/>`;
      }
      body += label(width / 2, height - 6, 'Folded sheets (image inside), glued to each other at spine and fore-edge', 'middle', 10, EDGE);
      break;
    }
    case 'accordion':
    case 'flag': {
      const panels = forms.filter((f) => f.kind === 'strip').flatMap((f) => pages(f.front));
      const n = Math.max(2, panels.length || 6);
      const step = Math.min(50, (width - 60) / n);
      height = 170;
      let pts = '';
      for (let i = 0; i <= n; i++) pts += `${30 + i * step},${i % 2 ? 50 : 110} `;
      body += `<polyline points="${pts}" fill="none" stroke="${INK}" stroke-width="2"/>`;
      panels.forEach((p, i) => (body += label(30 + (i + 0.5) * step, 84, p, 'middle', 9)));
      if (t.structure === 'flag') {
        const flags = forms.filter((f) => f.kind === 'card').length;
        body += label(width / 2, 140, `${flags} flags glued to the folds in three rows, alternating direction`, 'middle', 10);
      }
      body += label(width / 2, height - 6, 'Seen from the head: the strip folds back and forth', 'middle', 10, EDGE);
      break;
    }
    case 'zine-grid': {
      height = 150;
      body += `<path d="M 60 40 L 60 110" stroke="${INK}" stroke-width="2"/>`;
      for (let i = 0; i < 4; i++) body += `<path d="M 60 ${75 - i * 8} Q ${70 + i * 6} ${75 - i * 8 - 4} ${width - 120 - i * 10} ${70 - i * 10}" fill="none" stroke="${EDGE}" stroke-width="1.4"/><path d="M 60 ${75 + i * 8} Q ${70 + i * 6} ${75 + i * 8 + 4} ${width - 120 - i * 10} ${80 + i * 10}" fill="none" stroke="${EDGE}" stroke-width="1.4"/>`;
      body += label(width / 2, height - 6, 'The single sheet folds into stacked leaves around the spine fold', 'middle', 10, EDGE);
      break;
    }
    default:
      body = label(20, 40, 'Pages are printed and bound by the lab.');
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Exploded cross-section"><rect width="${width}" height="${height}" fill="#fff"/>${body}</svg>`;
}
