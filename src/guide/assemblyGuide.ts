import type { Project } from '../model/types';
import type { ImpositionPlan } from '../export/imposition';
import { innerLines, legendSvg, sideSvg } from './sheetSvg';
import { guideSteps } from './steps';
import { animSvg, buildAnim } from './anim2d/scenes';
import { SYMBOLS, symbolIcon } from './anim2d/draw';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** A self-contained HTML guide to follow while folding and binding (works offline, prints well). */
export function assemblyGuideHtml(project: Project, plan: ImpositionPlan): string {
  const t = plan.technique;
  const steps = guideSteps(project.production, plan);
  const kinds = plan.sheets.flatMap((s) => [...s.front.marks, ...innerLines(plan, s.index, false)].map((m) => m.kind));
  const sheetsHtml = plan.sheets
    .map((sh) => {
      const front = sideSvg(plan, sh.front, { width: 340, title: `${sh.label}: front`, showFoldLines: true, lines: innerLines(plan, sh.index, false) });
      const back = sh.back ? sideSvg(plan, sh.back, { width: 340, title: `${sh.label}: back`, showFoldLines: true, lines: innerLines(plan, sh.index, true) }) : '';
      const forms = sh.formIds.map((id) => plan.forms[id].label).join(', ');
      return `<section class="sheet"><h3>${esc(sh.label)}</h3><p class="muted">${esc(forms)}</p><div class="pair">${front}${back}</div></section>`;
    })
    .join('\n');
  // each step: the starting position with its symbols, and what you should have afterwards
  const stepsHtml = steps
    .map((st, i) => {
      const start = animSvg(st.scene, plan, { pfx: `s${i}a` }, 'still', st.repeat);
      const end = animSvg(st.scene, plan, { pfx: `s${i}b` }, 1);
      const legend = buildAnim(st.scene, plan, { pfx: `s${i}` }, st.repeat)
        .symbols.map((k) => `<span class="sym">${symbolIcon({ pfx: `s${i}` }, k)} ${esc(SYMBOLS[k])}</span>`)
        .join('');
      return `<li class="step"><div class="diagram">${start}${legend ? `<div class="legend">${legend}</div>` : ''}</div><div><h3>${i + 1}. ${esc(st.title)}</h3><p>${esc(st.text)}</p>${st.tip ? `<p class="tip">${esc(st.tip)}</p>` : ''}${st.check ? `<div class="check"><div class="diagram small">${end}</div><p><strong>You should now have:</strong> ${esc(st.check)}</p></div>` : ''}</div></li>`;
    })
    .join('\n');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(project.name)}: assembly guide</title>
<style>
:root{--ink:#1d1c1a;--muted:#6b675f;--line:#e3dfd6;--accent:#b07a2a;--bg:#fbfaf7}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){--ink:#ecebe8;--muted:#a3a19c;--line:#34343a;--bg:#18181a}}
body{font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink);background:var(--bg);margin:0;padding:24px 16px 60px}
main{max-width:920px;margin:0 auto}
h1{font-size:26px;margin:0 0 4px}h2{margin-top:36px;border-bottom:1px solid var(--line);padding-bottom:6px}h3{margin:0 0 4px;font-size:16px}
.muted{color:var(--muted)} .tip{color:var(--accent);font-size:14px}
ol{list-style:none;padding:0;margin:0} .step{display:grid;grid-template-columns:320px 1fr;gap:18px;padding:16px 0;border-bottom:1px solid var(--line);break-inside:avoid}
.diagram svg{width:100%;height:auto;background:#fff;border-radius:6px;border:1px solid var(--line)}
.legend{display:flex;flex-wrap:wrap;gap:4px 12px;margin-top:6px;font-size:12px;color:var(--muted)}.legend .sym{display:inline-flex;align-items:center;gap:4px}.legend svg{width:28px;height:18px;border:0;background:none}
.check{display:grid;grid-template-columns:160px 1fr;gap:12px;align-items:center;margin-top:10px;padding:8px;border:1px solid var(--line);border-radius:8px}.check p{margin:0;font-size:14px}
.pair{display:flex;gap:16px;flex-wrap:wrap} .pair svg{max-width:100%;height:auto;background:#fff;border-radius:4px}
.sheet{break-inside:avoid;margin:18px 0}
.facts{display:flex;gap:8px;flex-wrap:wrap;padding:0;list-style:none}.facts li{border:1px solid var(--line);border-radius:999px;padding:2px 10px;font-size:13px}
@media (max-width:640px){.step{grid-template-columns:1fr}}
@media print{body{background:#fff;color:#000}.step{grid-template-columns:200px 1fr}}
</style></head><body><main>
<h1>${esc(project.name)}</h1>
<p class="muted">${esc(t.name)}: ${esc(t.summary)}</p>
<ul class="facts">
<li>${plan.pages} pages</li><li>${plan.sheets.length} sheets of ${Math.round(plan.sheetW)} × ${Math.round(plan.sheetH)} mm</li><li>${plan.doubleSided ? `both sides, flip on ${plan.flip} edge` : 'one side'}</li><li>${esc(project.production.paper.name)}</li>
</ul>
${t.tools.length ? `<p><strong>Tools:</strong> ${esc(t.tools.join(', '))}<br><strong>Materials:</strong> ${esc(t.materials.join(', '))}</p>` : ''}
<h2>Steps</h2>
<ol>${stepsHtml}</ol>
<h2>Sheet maps</h2>
<p class="muted">Numbers are book pages; the small arrow on each page points to its top. Backs are drawn as seen after turning the sheet over left to right.</p>
<div>${legendSvg(kinds.length ? kinds : ['crop'])}</div>
${sheetsHtml}
</main></body></html>`;
}
