import type { Project } from '../model/types';
import { technique } from '../model/techniques';
import { bookPages } from '../model/bookPages';
import { safeName } from './archive';
import type { ExportKind } from './exportJob';
import { planFor } from './printExports';

/** What an export will write, said before it runs: the file names, and the zip a browser without folder access downloads. */
export interface PlannedFiles {
  files: string[];
  /** Files that come one per page or spread (JPEG): how many and an example name. */
  each?: { count: number; example: string };
  zip: string;
}

/** The files an export of this kind writes, matching the names used by runExport and runPrintExport. */
export function plannedFiles(project: Project, kind: ExportKind | 'archive', sheetIndices: number[]): PlannedFiles {
  const base = safeName(project.name);
  const prod = project.production;
  const t = technique(prod.techniqueId);
  if (kind === 'archive') return { files: [`${base}.album`], zip: base };
  if (kind === 'manifest') return { files: [`${base}-layout.json`, `${base}-layout.csv`], zip: `${base}-layout` };
  if (kind === 'templates') return { files: [`${base}-templates.pdf`, ...(t.structure === 'zine-grid' ? [`${base}-page-shift-test.pdf`] : [])], zip: `${base}-print` };
  if (kind === 'shift-test') return { files: [`${base}-page-shift-test.pdf`], zip: `${base}-print` };
  if (kind === 'pages') return { files: [`${base}-pages.pdf`, 'PRINT-INSTRUCTIONS.txt'], zip: `${base}-print` };
  if (kind === 'imposed' || kind === 'dummy') {
    const plan = planFor(project);
    const suffix = kind === 'dummy' ? '-dummy' : '-sheets';
    const pdfs = plan.doubleSided && prod.duplex === 'manual' ? [`${base}${suffix}-1-fronts.pdf`, `${base}${suffix}-2-backs.pdf`] : [`${base}${suffix}.pdf`];
    return { files: [...pdfs, kind === 'dummy' ? 'PRINT-INSTRUCTIONS-dummy.txt' : 'PRINT-INSTRUCTIONS.txt', ...(kind === 'dummy' ? [] : ['assembly-guide.html'])], zip: `${base}-print` };
  }
  const covers = sheetIndices.filter((i) => project.sheets[i]?.kind === 'cover');
  const pages = sheetIndices.filter((i) => project.sheets[i] && project.sheets[i].kind !== 'cover');
  if (kind === 'jpeg') {
    const map = bookPages(project);
    const first = pages[0] ?? covers[0];
    const nums = first === undefined ? [] : map.pages.filter((p) => p.sheetIndex === first).map((p) => p.number);
    const p3 = (n: number) => String(n).padStart(3, '0');
    const example =
      first === undefined ? 'page-001.jpg' : project.sheets[first].kind === 'cover' ? 'cover.jpg' : nums.length === 2 ? `spread-${String(first + 1).padStart(2, '0')}_pages-${p3(nums[0])}-${p3(nums[1])}.jpg` : `page-${p3(nums[0] ?? 1)}.jpg`;
    return { files: [], each: { count: sheetIndices.length, example }, zip: base };
  }
  const suffix = kind === 'proof' ? '-proof' : '';
  return { files: [...(pages.length ? [`${base}${suffix}.pdf`] : []), ...(covers.length ? [`${base}${suffix}-cover.pdf`] : [])], zip: kind === 'proof' ? `${base}-proof` : base };
}
