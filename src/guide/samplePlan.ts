import { technique } from '../model/techniques';
import { defaultProduction, paperById, withTechnique } from '../model/production';
import { impose, type ImpositionPlan } from '../export/imposition';
import { bookPages } from '../model/bookPages';
import type { Production, Project, TechniqueId } from '../model/types';

/** A sample book (or the user's album) imposed with the given technique. */
export function samplePlan(id: TechniqueId): { plan: ImpositionPlan; prod: Production } {
  const t = technique(id);
  let prod = withTechnique({ ...defaultProduction(), paper: { ...paperById(t.sides === 'one' ? 'lustre-260' : 'silk-150')! } }, id);
  prod = { ...prod, sheet: { presetId: t.family === 'zine' ? 'A4' : 'A3', widthMm: t.family === 'zine' ? 210 : 297, heightMm: t.family === 'zine' ? 297 : 420 } };
  if (t.id === 'flag-book') prod.sheet = { presetId: 'A3', widthMm: 297, heightMm: 420 };
  const pages = t.fixedPages ?? (t.structure === 'flag' ? 9 : t.structure === 'accordion' ? 8 : 16);
  let W = t.structure === 'flag' ? 110 : t.structure === 'accordion' ? 100 : 140;
  let H = t.structure === 'flag' ? 45 : t.structure === 'accordion' ? 140 : 200;
  let plan = impose({ pageCount: pages, trimW: W, trimH: H, bleed: 3, prod });
  if (!plan.fits && plan.maxPage) {
    W = plan.maxPage.w;
    H = plan.maxPage.h;
    plan = impose({ pageCount: pages, trimW: W, trimH: H, bleed: 3, prod });
  }
  return { plan, prod };
}

/** The album imposed with its own technique, or with another one to compare. */
export function projectPlan(project: Project, id: TechniqueId = project.production.techniqueId): { plan: ImpositionPlan; prod: Production } {
  const prod = project.production.techniqueId === id ? project.production : withTechnique(project.production, id);
  const preview = { ...project, production: prod };
  const plan = impose({ pageCount: bookPages(preview).pages.length, trimW: project.format.widthMm, trimH: project.format.heightMm, bleed: project.format.bleedMm, prod });
  return { plan, prod };
}
