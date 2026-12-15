import type { ImpositionPlan } from '../export/imposition';
import type { Production } from '../model/types';
import type { GuideStep } from './steps';
import { sideSvg } from './sheetSvg';

/**
 * Small schematic SVG drawings for each step kind (240 × 150 units).
 * Kept deliberately simple: they explain the motion, the 3D view shows it.
 */

const INK = '#3b3934';
const PAPER = '#fbfaf7';
const EDGE = '#9c968a';
const ACCENT = '#d0453a';
const BLUE = '#2f6fdf';
const GLUE = '#e8b23a';

const wrap = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 150" width="240" height="150"><rect width="240" height="150" fill="#fff"/>${body}</svg>`;
const arrow = (d: string, color = ACCENT) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="2" marker-end="url(#ah)"/>`;
const defs = `<defs><marker id="ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="${ACCENT}"/></marker></defs>`;
const sheet = (x: number, y: number, w: number, h: number, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${PAPER}" stroke="${EDGE}" stroke-width="1.2" ${extra}/>`;
const text = (x: number, y: number, s: string, size = 11, color = INK, anchor = 'middle') => `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" text-anchor="${anchor}" font-family="Inter, sans-serif">${s}</text>`;

export function stepDiagram(step: GuideStep, plan: ImpositionPlan, prod: Production): string {
  switch (step.kind) {
    case 'print': {
      const first = plan.sheets[0];
      if (!first) return wrap('');
      const h = Math.min(72, (150 * plan.sheetH) / plan.sheetW);
      const w = (h * plan.sheetW) / plan.sheetH;
      const nested = sideSvg(plan, first.front, { width: 150 }).replace(/ width="\d+" height="\d+"/, ` x="${120 - w / 2}" y="72" width="${w}" height="${h}"`);
      return wrap(`<rect x="20" y="28" width="200" height="40" rx="6" fill="#e6e2d8" stroke="${EDGE}"/>${text(120, 53, 'printer', 11, '#6b675f')}${nested}`);
    }
    case 'test':
      return wrap(`<g stroke="${INK}" stroke-width="1.5"><line x1="100" y1="75" x2="140" y2="75"/><line x1="120" y1="55" x2="120" y2="95"/></g><g stroke="${BLUE}" stroke-width="1.5" opacity="0.8"><line x1="104" y1="79" x2="144" y2="79"/><line x1="124" y1="59" x2="124" y2="99"/></g>${text(120, 130, 'front (black) vs back (blue) seen against the light', 10)}`);
    case 'cut':
      return wrap(`${sheet(30, 25, 180, 100)}<g stroke="${INK}" stroke-dasharray="5 3" stroke-width="1.2"><line x1="120" y1="15" x2="120" y2="135"/><line x1="20" y1="75" x2="220" y2="75"/></g>${text(120, 146, 'cut on the crop marks', 10)}`);
    case 'score':
      return wrap(`${sheet(40, 30, 160, 90)}<line x1="120" y1="30" x2="120" y2="120" stroke="${BLUE}" stroke-dasharray="4 3" stroke-width="1.5"/><rect x="112" y="40" width="16" height="50" rx="8" fill="#d9cdb0" stroke="${EDGE}"/>${text(120, 140, 'run a bone folder along a ruler', 10)}`);
    case 'fold':
      return wrap(`${defs}${sheet(30, 40, 90, 80)}<path d="M120 40 L190 25 L190 105 L120 120 Z" fill="${PAPER}" stroke="${EDGE}" stroke-width="1.2"/>${arrow('M185 70 C 160 20, 110 20, 80 60')}<line x1="120" y1="40" x2="120" y2="120" stroke="${BLUE}" stroke-dasharray="4 3" stroke-width="1.5"/>${text(120, 140, prod.techniqueId === 'japanese-fold' ? 'fold printed side OUT' : prod.techniqueId === 'drum-leaf' ? 'fold image INSIDE' : 'fold on the fold line', 10)}`);
    case 'nest': {
      const n = Math.min(6, Math.max(2, Math.round(plan.forms.length / Math.max(1, plan.sections.length || 1))));
      let body = '';
      for (let i = 0; i < n; i++) {
        const o = i * 7;
        body += `<path d="M ${200 - o} ${30 + o * 0.6} L ${60 + o} 75 L ${200 - o} ${120 - o * 0.6}" fill="none" stroke="${i === 0 ? INK : EDGE}" stroke-width="${i === 0 ? 2 : 1.4}"/>`;
      }
      return wrap(`${body}${text(52, 79, 'spine', 10, BLUE, 'end')}${text(150, 145, 'sheet 1 outside, the rest nested inside', 10)}`);
    }
    case 'stack': {
      let body = '';
      for (let i = 0; i < 8; i++) body += `<rect x="40" y="${40 + i * 7}" width="160" height="4" fill="${PAPER}" stroke="${EDGE}"/>`;
      return wrap(`${body}<line x1="40" y1="36" x2="40" y2="100" stroke="${BLUE}" stroke-width="3"/>${text(120, 125, 'page 1 on top, spine edges aligned', 10)}`);
    }
    case 'mount':
      return wrap(`${defs}${sheet(30, 30, 80, 90)}${sheet(130, 30, 80, 90)}<rect x="30" y="30" width="80" height="90" fill="${GLUE}" opacity="0.25"/>${arrow('M115 75 L128 75', INK)}${text(70, 140, 'back of front', 10)}${text(170, 140, 'back of back', 10)}`);
    case 'punch':
    case 'sew':
    case 'staple':
    case 'screw':
    case 'coil': {
      const fold = prod.techniqueId === 'saddle' || prod.techniqueId === 'signatures';
      const n = Math.max(2, Math.min(8, prod.sewingStations));
      const ys = Array.from({ length: n }, (_, i) => 25 + (100 * i) / (n - 1));
      const x = fold ? 120 : 60;
      let body = fold ? `${sheet(40, 20, 160, 110)}<line x1="120" y1="20" x2="120" y2="130" stroke="${BLUE}" stroke-dasharray="4 3"/>` : `${sheet(40, 20, 160, 110)}`;
      if (step.kind === 'punch') body += ys.map((y) => `<circle cx="${x}" cy="${y}" r="3" fill="${INK}"/>`).join('');
      if (step.kind === 'sew') body += `<polyline points="${ys.map((y, i) => `${x + (i % 2 ? -10 : 10)},${y}`).join(' ')}" fill="none" stroke="${ACCENT}" stroke-width="2"/>` + ys.map((y) => `<circle cx="${x}" cy="${y}" r="2.5" fill="${INK}"/>`).join('');
      if (step.kind === 'staple') body += [45, 105].map((y) => `<rect x="${x - 2}" y="${y - 10}" width="4" height="20" fill="${INK}"/>`).join('');
      if (step.kind === 'screw') body += [45, 105].map((y) => `<circle cx="${x}" cy="${y}" r="7" fill="#c9c2b2" stroke="${INK}"/><line x1="${x - 4}" y1="${y}" x2="${x + 4}" y2="${y}" stroke="${INK}"/>`).join('');
      if (step.kind === 'coil') body += Array.from({ length: 12 }, (_, i) => `<ellipse cx="${x - 12}" cy="${26 + i * 9}" rx="14" ry="4" fill="none" stroke="${INK}"/>`).join('');
      return wrap(body + text(120, 146, step.kind === 'punch' ? 'pierce through the template' : step.kind === 'sew' ? 'sew through the holes' : '', 10));
    }
    case 'glue-spine':
      return wrap(`${Array.from({ length: 8 }, (_, i) => `<rect x="60" y="${35 + i * 8}" width="150" height="5" fill="${PAPER}" stroke="${EDGE}"/>`).join('')}<rect x="52" y="32" width="10" height="66" fill="${GLUE}"/>${text(120, 125, 'glue the spine edge', 10)}`);
    case 'glue-sheets':
      return wrap(`${[0, 1, 2].map((i) => `<path d="M ${60} ${40 + i * 22} L 190 ${40 + i * 22} L 190 ${52 + i * 22} L 60 ${52 + i * 22}" fill="${PAPER}" stroke="${EDGE}"/>`).join('')}<rect x="56" y="48" width="8" height="50" fill="${GLUE}"/><rect x="186" y="48" width="8" height="50" fill="${GLUE}"/>${text(120, 125, prod.variant === 'boards' ? 'glue the whole backs' : 'glue at spine and fore-edge', 10)}`);
    case 'slit':
      return wrap(`${sheet(20, 35, 200, 90)}<g stroke="${EDGE}" stroke-dasharray="3 3"><line x1="70" y1="35" x2="70" y2="125"/><line x1="120" y1="35" x2="120" y2="125"/><line x1="170" y1="35" x2="170" y2="125"/><line x1="20" y1="80" x2="220" y2="80"/></g>${prod.techniqueId === 'mini-zine-8' ? `<line x1="70" y1="80" x2="170" y2="80" stroke="${ACCENT}" stroke-width="3"/>` : `<line x1="120" y1="80" x2="120" y2="125" stroke="${ACCENT}" stroke-width="3"/>`}${text(120, 145, 'cut only the red line', 10)}`);
    case 'collapse':
      return wrap(`${defs}<path d="M120 30 L160 75 L120 120 L80 75 Z" fill="${PAPER}" stroke="${EDGE}" stroke-width="1.5"/><line x1="80" y1="75" x2="160" y2="75" stroke="${EDGE}" stroke-dasharray="3 3"/>${arrow('M30 75 L70 75', INK)}${arrow('M210 75 L170 75', INK)}${text(120, 140, 'push the ends together', 10)}`);
    case 'accordion':
      return wrap(`<polyline points="20,100 55,50 90,100 125,50 160,100 195,50 225,100" fill="none" stroke="${INK}" stroke-width="2"/>${text(120, 130, 'alternate valley and mountain folds', 10)}`);
    case 'join':
      return wrap(`${sheet(20, 50, 110, 50)}<rect x="120" y="50" width="16" height="50" fill="${GLUE}" opacity="0.6"/>${sheet(122, 46, 100, 50, 'opacity="0.95"')}${text(120, 130, 'next strip over the glue tab', 10)}`);
    case 'flags':
      return wrap(`<polyline points="30,40 50,110 70,40 90,110 110,40 130,110 150,40 170,110 190,40" fill="none" stroke="${INK}" stroke-width="2"/>${[50, 90, 130, 170].map((x, i) => `<rect x="${x}" y="${i % 2 ? 48 : 70}" width="50" height="18" fill="${PAPER}" stroke="${EDGE}"/>`).join('')}${text(120, 135, 'flags in alternating rows', 10)}`);
    case 'cover':
      return wrap(`<rect x="60" y="25" width="120" height="100" rx="3" fill="#d9cdb0" stroke="${EDGE}"/><rect x="60" y="25" width="10" height="100" fill="#bfae8a"/>${text(120, 145, 'cover', 10)}`);
    case 'trim':
      return wrap(`${Array.from({ length: 6 }, (_, i) => `<rect x="50" y="${40 + i * 10}" width="${150 + i * 2}" height="6" fill="${PAPER}" stroke="${EDGE}"/>`).join('')}<line x1="198" y1="25" x2="198" y2="125" stroke="${ACCENT}" stroke-width="2"/>${text(120, 140, 'trim the fore-edge flush', 10)}`);
    case 'press':
      return wrap(`<rect x="60" y="80" width="120" height="30" fill="#d9cdb0" stroke="${EDGE}"/><rect x="85" y="45" width="70" height="35" fill="#8f8a80"/>${text(120, 68, 'weight', 10, '#fff')}${text(120, 135, 'press flat', 10)}`);
  }
}
