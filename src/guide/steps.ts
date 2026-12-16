import type { Production } from '../model/types';
import { technique } from '../model/techniques';
import { creepPerSheetMm, needsScoring, spineWidthMm } from '../model/production';
import type { Form, ImpositionPlan } from '../export/imposition';
import { chooseFolds, flat, fold, formPanels, middle, turnOver, upFace, type Fold, type Panel } from './anim2d/paper';
import type { CoverKind, Scene, SewPattern } from './anim2d/scenes';

/**
 * Step-by-step instructions for a technique, built from the real imposition
 * (sheets, page numbers, sections). One action per step, in short sentences,
 * each with the 2D animation it shows and, where it helps, what you should
 * have once it is done.
 */

export type StepKind =
  | 'print'
  | 'test'
  | 'cut'
  | 'score'
  | 'fold'
  | 'crease'
  | 'nest'
  | 'stack'
  | 'mount'
  | 'punch'
  | 'sew'
  | 'staple'
  | 'glue-spine'
  | 'glue-sheets'
  | 'screw'
  | 'coil'
  | 'slit'
  | 'collapse'
  | 'accordion'
  | 'join'
  | 'flags'
  | 'cover'
  | 'trim'
  | 'press';

export interface GuideStep {
  id: string;
  kind: StepKind;
  title: string;
  text: string;
  tip?: string;
  /** What you should have once the step is done. */
  check?: string;
  scene: Scene;
  /** Do the same for this many sheets or pairs. */
  repeat?: number;
}

type Draft = Omit<GuideStep, 'id'>;

const list = (ns: (number | null)[]) => {
  const v = ns.filter((n): n is number => n !== null);
  return v.length <= 1 ? String(v[0] ?? '') : `${v.slice(0, -1).join(', ')} and ${v[v.length - 1]}`;
};
const pagesWord = (ns: (number | null)[]) => (ns.filter((n) => n !== null).length > 1 ? 'pages' : 'page');

/** Pages of a row of slots, left to right. */
const rowPages = (slots: Form['front']) => [...slots].sort((a, b) => a.x - b.x).map((s) => (s.kind === 'page' ? s.page : null));

function pageSize(plan: ImpositionPlan) {
  const s = plan.forms[0]?.front.find((x) => x.kind === 'page');
  return { w: s?.w ?? 140, h: s?.h ?? 200 };
}

/** The face on top of a folded stack. */
function topPage(panels: Panel[]): number | null {
  const top = flat(panels).at(-1);
  return top ? (upFace(top).face?.page ?? null) : null;
}

/** A fold in plain words. */
export function foldWords(f: Fold): string {
  const part = f.axis === 'x' ? (f.move === 'low' ? 'left' : 'right') : f.move === 'low' ? 'top' : 'bottom';
  const other = f.axis === 'x' ? (f.move === 'low' ? 'right' : 'left') : f.move === 'low' ? 'bottom' : 'top';
  if (!f.valley) return `Fold the ${part} half behind`;
  return f.axis === 'x' ? `Fold the ${part} half over onto the ${other} half` : `Fold the ${part} half ${f.move === 'low' ? 'down' : 'up'} over the ${other} half`;
}

export function guideSteps(prod: Production, plan: ImpositionPlan): GuideStep[] {
  const t = technique(prod.techniqueId);
  const variant = t.variants?.find((v) => v.id === prod.variant);
  const steps: Draft[] = [];
  const sheets = plan.sheets.length;
  const forms = plan.forms;
  const size = pageSize(plan);
  const score = needsScoring(prod.paper);
  const first = plan.sheets[0];

  if (plan.doubleSided && prod.duplex === 'manual')
    steps.push({
      kind: 'test',
      title: 'Test front and back alignment',
      text: 'Print the alignment test on plain paper. Hold it against a window: the two crosses should sit on top of each other. Enter any gap in the print settings.',
      tip: 'Most printers shift the back by 0.5 to 2 mm.',
      scene: { type: 'test' },
    });
  if (first) {
    const how = plan.doubleSided
      ? prod.duplex === 'manual'
        ? ' Print the fronts file, put the pile back in the tray as the test showed, then print the backs file.'
        : ` Set the printer to print on both sides, turning on the ${plan.flip} edge.`
      : '';
    // With copies each page appears more than once: name it once.
    const front = [...new Set(first.front.slots.filter((s) => s.kind === 'page').map((s) => s.page))];
    const back = [...new Set(first.back?.slots.filter((s) => s.kind === 'page').map((s) => s.page) ?? [])];
    steps.push({
      kind: 'print',
      title: sheets > 1 ? `Print the ${sheets} sheets` : 'Print the sheet',
      text: `Print ${sheets} sheet${sheets > 1 ? 's' : ''} on ${plan.doubleSided ? 'both sides' : 'one side'} at 100 % (actual size).${how}`,
      tip: t.structure === 'zine-grid' || t.structure === 'folio-sections' ? 'Try the folding dummy on plain paper first: it shows the order before you print photos.' : undefined,
      check: `${sheets > 1 ? 'Sheet 1 has' : 'The sheet has'} ${pagesWord(front)} ${list(front)} on the front${back.length ? ` and ${list(back)} on the back` : ''}.${t.id === 'mini-zine-8' ? ' The top row is upside down: that is right.' : ''}`,
      scene: { type: 'print', sheet: 0 },
      repeat: sheets,
    });
  }

  // Several pieces printed side by side (copies, or folded sheets two to a sheet): books folded from
  // a whole piece need the pieces cut apart first. Books cut into leaves or strips anyway say so
  // in their own cutting step.
  const placed = first?.formIds.length ?? 0;
  if (placed > 1 && (t.structure === 'zine-grid' || t.structure === 'folio-sections')) {
    const what = plan.copies > 1 ? 'copies' : t.structure === 'zine-grid' ? 'zines' : 'folding sheets';
    steps.push({
      kind: 'cut',
      title: placed === 2 ? 'Cut each sheet in half' : `Cut each sheet into ${placed}`,
      text: `Each printed sheet carries ${placed} ${what}. Cut between them with a knife and a metal ruler${plan.copies > 1 ? ', then make each copy the same way' : ''}.`,
      check: plan.copies > 1 ? `${placed} pieces from each sheet; copies have the same pages.` : `${placed} pieces from each sheet.`,
      scene: { type: 'cut', sheet: 0, copies: true },
      repeat: sheets,
    });
  }

  switch (t.structure) {
    case 'zine-grid':
      zineSteps(t.id, plan, steps);
      break;

    case 'folio-sections': {
      const f0 = forms[0];
      if (score)
        steps.push({
          kind: 'score',
          title: 'Score the fold',
          text: `Run a bone folder along a ruler on the fold line of every sheet. ${prod.paper.name} cracks if you fold it without scoring.`,
          scene: { type: 'score', form: 0 },
          repeat: forms.length,
        });
      const half = f0.w / 2;
      const inside = f0.back ? rowPages(f0.back) : [];
      const folded = fold(turnOver(formPanels(f0)), { axis: 'x', at: half, move: 'low', valley: true });
      steps.push({
        kind: 'fold',
        title: 'Fold each sheet in half',
        text: `Lay sheet 1 with ${pagesWord(inside)} ${list(inside)} facing up. Fold the left half over onto the right half and crease well.`,
        check: `Page ${topPage(folded)} is on top, with the fold on its left. Fold every sheet the same way.`,
        scene: { type: 'fold', form: 0, turned: true, before: [], folds: [{ axis: 'x', at: half, move: 'low', valley: true }] },
        repeat: forms.length,
      });
      const section = plan.sections[0] ?? forms.map((f) => f.id);
      const many = plan.sections.length > 1;
      steps.push({
        kind: 'nest',
        title: many ? 'Make the sections' : 'Put the sheets inside each other',
        text: many
          ? `Make ${plan.sections.length} sections. In each one, slide the second sheet inside the first, the third inside the second, following the labels "Section n, sheet m".`
          : `Slide sheet 2 inside sheet 1, sheet 3 inside sheet 2, and so on. Sheet 1 stays outside, sheet ${section.length} in the centre.`,
        check: many ? `Each section reads in order; section 1 starts with page 1.` : `Turning the pages you read 1, 2, 3 and so on to ${plan.pages}.`,
        scene: { type: 'nest', forms: section },
      });
      const inner = forms[section[section.length - 1]];
      const centre: [number | null, number | null] = inner.back ? (rowPages(inner.back) as [number | null, number | null]) : [null, null];
      if (t.id === 'saddle' && prod.variant === 'staples') {
        const outside = rowPages(f0.front) as [number | null, number | null];
        steps.push({
          kind: 'staple',
          title: 'Staple the fold',
          text: `Open the booklet face down, so pages ${list(outside)} face you. Put two staples through the fold, a quarter of the way in from the top and from the bottom.`,
          tip: 'A long-reach stapler reaches the middle of the fold. Fold the staple legs flat inside.',
          check: 'Two staples on the fold, their legs flat in the centre pages.',
          scene: { type: 'staple', pages: outside, ...size },
        });
      } else {
        const holes = t.id === 'saddle' ? (prod.variant === 'pamphlet-5' ? 5 : 3) : Math.max(2, prod.sewingStations);
        steps.push({
          kind: 'punch',
          title: 'Pierce the holes',
          text: `Open ${many ? 'each section' : 'the booklet'} at the centre${many ? '' : `, pages ${list(centre)}`}. Lay the template in the fold and pierce ${holes} holes through all the sheets with an awl.`,
          tip: 'A cradle (or an opened book) holds the fold steady while you pierce.',
          scene: { type: 'punch', where: 'fold', holes, pages: centre, ...size },
          repeat: plan.sections.length > 1 ? plan.sections.length : undefined,
        });
        if (t.id === 'saddle') {
          const five = holes === 5;
          steps.push({
            kind: 'sew',
            title: 'Sew the pamphlet stitch',
            text: five
              ? 'Start inside at hole 3 and go out. Then: in at 4, out at 5, in at 4, out at 2, in at 1, out at 2, in at 3. Tie the two ends round the long stitch.'
              : 'Start inside at hole 2 and go out. Come in at hole 1, go out at hole 3, then come in again at hole 2. Tie the two ends round the long stitch.',
            tip: 'Use waxed linen thread, about 3 times the height of the book.',
            check: 'The knot sits inside, at the centre hole.',
            scene: { type: 'sew', pattern: five ? 'pamphlet-5' : 'pamphlet-3', holes, pages: centre, ...size, sections: 1 },
          });
        } else {
          const pattern: SewPattern = variant?.id === 'coptic' ? 'coptic' : variant?.id === 'long-stitch' ? 'long-stitch' : variant?.id === 'case' ? 'case' : 'kettle';
          const how =
            pattern === 'coptic'
              ? 'Sew the covers and sections with a coptic chain stitch: at every hole, loop round the stitch of the section below before going in.'
              : pattern === 'long-stitch'
                ? 'Sew each section straight through matching holes in a soft cover, with long stitches showing on the spine.'
                : pattern === 'case'
                  ? 'Sew the sections together with a kettle stitch at head and tail, then glue mull over the spine.'
                  : 'Sew the sections together, linking each new section to the one below with a kettle stitch at head and tail.';
          steps.push({
            kind: 'sew',
            title: 'Sew the sections',
            text: `${variant?.name ?? t.name}: ${how.charAt(0).toLowerCase()}${how.slice(1)}`,
            tip: 'Waxed linen thread, about 1.5 times the book height per section.',
            scene: { type: 'sew', pattern, holes, pages: centre, ...size, sections: plan.sections.length || 1 },
          });
          const kind: CoverKind = pattern === 'case' ? 'case' : pattern === 'coptic' ? 'sewn' : pattern === 'long-stitch' ? 'soft' : 'wrap';
          steps.push({
            kind: 'cover',
            title: pattern === 'case' ? 'Case it in' : 'Attach the cover',
            text:
              pattern === 'case'
                ? 'Make the case from boards and cloth, glue the text block in through the endpapers and press.'
                : pattern === 'coptic'
                  ? 'The covers are sewn on with the first and last sections.'
                  : `Wrap the cover round the block: the spine is about ${spineWidthMm(prod, plan.pages, plan.sections.length || 1)} mm.`,
            scene: { type: 'cover', kind, spineMm: spineWidthMm(prod, plan.pages, plan.sections.length || 1) },
          });
        }
      }
      if (creepPerSheetMm(prod) > 0)
        steps.push({
          kind: 'trim',
          title: 'Trim the front edge',
          text: 'The middle sheets stick out a little at the front edge. Trim them flush with a sharp knife and a metal ruler.',
          tip: `Their pictures were already shifted ${creepPerSheetMm(prod).toFixed(2)} mm per sheet to allow for this.`,
          scene: { type: 'trim', sheets: section.length },
        });
      break;
    }

    case 'leaves':
    case 'mounted-leaves': {
      const mounted = forms.some((f) => f.kind === 'mount-front');
      steps.push(cutStep(plan, prod.cutAndStack, mounted ? 'Cut out the prints' : 'Cut out the leaves'));
      if (mounted) {
        steps.push({
          kind: 'mount',
          title: 'Glue the prints back to back',
          text: 'Turn the print of page 2 face down and spread glue over its back. Lay the print of page 1 on it, face up, edges together.',
          tip: 'Glue sheets or a thin even film of glue; matte papers bond best. Let inkjet prints dry for a day first.',
          check: 'Page 1 on one side, page 2 on the other. Do the same for every pair.',
          scene: { type: 'mount', pages: [2, 1], ...size },
          repeat: Math.ceil(plan.pages / 2),
        });
        steps.push({ kind: 'press', title: 'Press and trim the pairs', text: 'Press the pairs under weight until dry, then trim them square.', scene: { type: 'press' } });
      }
      steps.push(stackStep(plan));
      const bind = mounted ? (prod.variant === 'glue' ? 'glue' : prod.variant === 'posts' ? 'screw-post' : 'stab') : t.id;
      bindSteps(bind, prod, plan, steps);
      break;
    }

    case 'fore-edge-fold': {
      steps.push(cutStep(plan, false, 'Cut out the sheets'));
      if (score) steps.push({ kind: 'score', title: 'Score the folds', text: 'Score the middle line of every sheet with a bone folder and a ruler.', scene: { type: 'score', form: 0 }, repeat: forms.length });
      const f0 = forms[0];
      const pair = rowPages(f0.front);
      steps.push({
        kind: 'fold',
        title: 'Fold each sheet, pictures out',
        text: `Fold the right half behind, so ${list(pair)} stay outside. Crease firmly.`,
        check: `Page ${pair[0]} faces you and page ${pair[1]} is on the back. The fold, on the right, becomes the front edge.`,
        scene: { type: 'fold', form: 0, before: [], folds: [{ axis: 'x', at: f0.w / 2, move: 'high', valley: false }] },
        repeat: forms.length,
      });
      steps.push({ ...stackStep(plan), text: 'Stack the folded leaves with page 1 on top, the folds on the right and the open edges on the left.' });
      bindSteps('stab', prod, plan, steps, 'Sew the open edges together with a four-hole stab binding (or glue them at the spine).');
      break;
    }

    case 'spread-sheets': {
      steps.push(cutStep(plan, false, 'Cut out the spreads'));
      if (score) steps.push({ kind: 'score', title: 'Score the folds', text: 'Score each sheet on its middle line, on the back.', scene: { type: 'score', form: 0 }, repeat: forms.length });
      const f0 = forms[0];
      steps.push({
        kind: 'fold',
        title: 'Fold each sheet, picture inside',
        text: 'Fold the right half over onto the left half, picture inside. Crease firmly.',
        check: 'You see the blank back. The fold, on the left, is the spine.',
        scene: { type: 'fold', form: 0, before: [], folds: [{ axis: 'x', at: f0.w / 2, move: 'high', valley: true }] },
        repeat: forms.length,
      });
      const boards = prod.variant === 'boards';
      steps.push({
        kind: 'glue-sheets',
        title: 'Glue the sheets together',
        text: boards
          ? 'Spread glue over the whole blank side of folded sheet 1 and lay folded sheet 2 on it, folds together. Carry on in order.'
          : 'Glue a narrow strip (about 5 mm) along the fold and along the front edge of folded sheet 1. Lay folded sheet 2 on it, folds together. Carry on in order.',
        tip: 'Thin, even glue; press under weights so the pages do not warp.',
        check: 'One block, spread 1 on top.',
        scene: { type: 'glue-sheets', whole: boards, ...size, count: forms.length },
        repeat: Math.max(2, forms.length - 1),
      });
      steps.push({ kind: 'press', title: 'Press the block', text: 'Press the block for a few hours.', scene: { type: 'press' } });
      steps.push({ kind: 'cover', title: 'Add the covers', text: 'Glue the first and last half pages onto the cover boards, or into a case.', scene: { type: 'cover', kind: 'boards', spineMm: 0 } });
      break;
    }

    case 'accordion': {
      steps.push(cutStep(plan, false, forms.length > 1 ? 'Cut out the strips' : 'Cut out the strip', 'Cut along the crop marks. Keep the glue tabs.'));
      if (score) steps.push({ kind: 'score', title: 'Score the folds', text: 'Score every fold line with a bone folder and a ruler.', scene: { type: 'score', form: 0 }, repeat: forms.length });
      const pages = forms.flatMap((f) => rowPages(f.front).filter((p) => p !== null));
      const firstFold = forms[0].lines.find((l) => l.kind === 'fold-valley' || l.kind === 'fold-mountain');
      steps.push({
        kind: 'accordion',
        title: 'Fold back and forth',
        text: 'Fold between the pages, one way then the other, as marked on the sheet. Crease each fold firmly.',
        check: `A zigzag, page ${pages[0]} at one end.`,
        scene: { type: 'accordion', pages, first: firstFold?.kind === 'fold-mountain' ? 'mountain' : 'valley' },
      });
      if (forms.length > 1)
        steps.push({ kind: 'join', title: 'Join the strips', text: 'Spread glue on the tab at the end of strip 1 and lay the first page of strip 2 on it, edges together.', scene: { type: 'join', a: 0, b: 1 }, repeat: forms.length - 1 });
      steps.push({ kind: 'cover', title: 'Add covers (optional)', text: 'Glue the first and last pages onto two cover boards.', scene: { type: 'cover', kind: 'boards', spineMm: 0 } });
      break;
    }

    case 'flag': {
      steps.push(cutStep(plan, false, 'Cut out the flags and the spine'));
      const spine = forms.find((f) => f.kind === 'spine');
      const panels = spine ? spine.lines.length + 1 : 7;
      steps.push({ kind: 'accordion', title: 'Fold the spine', text: 'Fold the long spine strip back and forth along its lines.', scene: { type: 'accordion', pages: Array.from({ length: panels }, () => null), flags: true, first: 'mountain' } });
      const flagPages = forms.filter((f) => f.kind === 'card').map((f) => f.front[0].page!);
      steps.push({
        kind: 'flags',
        title: 'Glue the flags',
        text: 'Glue each flag to a fold of the spine, in three rows: the top and bottom rows point one way, the middle row the other way. Follow the numbers.',
        check: 'Each fold carries three flags.',
        scene: { type: 'flags', pages: flagPages },
      });
      steps.push({ kind: 'cover', title: 'Add the covers', text: 'Glue the two ends of the spine to the covers. Open the covers wide and the flags flip.', scene: { type: 'cover', kind: 'boards', spineMm: 0 } });
      break;
    }

    case 'lab':
      break;
  }
  if (t.structure !== 'lab') steps.push({ kind: 'press', title: 'Press it flat', text: 'Leave the book under a pile of heavy books overnight so it settles flat.', scene: { type: 'press' } });
  return steps.map((s, i) => ({ ...s, id: `${i + 1}-${s.kind}` }));
}

function cutStep(plan: ImpositionPlan, cutAndStack: boolean, title: string, text = 'Cut along the crop marks with a sharp knife and a metal ruler.'): Draft {
  const f = plan.forms[0];
  const front = f ? rowPages(f.front).filter((p) => p !== null) : [];
  const back = f?.back ? rowPages(f.back).filter((p) => p !== null) : [];
  return {
    kind: 'cut',
    title,
    text:
      text +
      (cutAndStack ? ' With cut and stack, put pile 2 under pile 1 and so on: the leaves come out in order.' : '') +
      (plan.copies > 1 ? ` Each sheet carries ${plan.copies} copies: sort the pieces into ${plan.copies} piles, one for each book.` : ''),
    check: f && (f.kind === 'leaf' || f.kind === 'mount-front') ? (back.length ? `Leaves with an odd page on the front and the next page on the back (page ${front[0]} backs onto page ${back[0]}).` : undefined) : undefined,
    scene: { type: 'cut', sheet: 0 },
    repeat: plan.sheets.length,
  };
}

function stackStep(plan: ImpositionPlan): Draft {
  const leaves: [number | null, number | null][] = [];
  const seen = new Set<number>();
  for (const f of plan.forms) {
    if (f.kind === 'mount-back' || f.kind === 'spine') continue;
    const ps = [...f.front, ...(f.back ?? [])].map((s) => s.page).filter((p): p is number => p !== null);
    if (!ps.length) continue;
    const lo = Math.min(...ps);
    if (seen.has(lo)) continue;
    seen.add(lo);
    leaves.push([lo, lo + 1 <= plan.pages ? lo + 1 : null]);
  }
  leaves.sort((a, b) => (a[0] ?? 0) - (b[0] ?? 0));
  return {
    kind: 'stack',
    title: 'Stack the leaves in order',
    text: 'Stack the leaves with page 1 on top and the spine edges together on the left. Tap the stack straight.',
    check: `Page 1 on top, page ${plan.pages} facing the table.`,
    scene: { type: 'stack', leaves, ...pageSize(plan) },
  };
}

function bindSteps(id: string, prod: Production, plan: ImpositionPlan, steps: Draft[], sewText?: string) {
  const size = pageSize(plan);
  if (id === 'glue') {
    const fan = prod.variant === 'double-fan';
    steps.push({
      kind: 'glue-spine',
      title: 'Glue the spine',
      text: fan
        ? 'Clamp the stack near the spine. Fan the leaves one way and brush glue on, then fan them the other way and glue again. Let it dry.'
        : 'Clamp the stack near the spine, roughen the spine edge with sandpaper and brush glue into it. Let it dry.',
      scene: { type: 'glue-spine', fan },
    });
    steps.push({
      kind: 'cover',
      title: 'Wrap the cover',
      text: `Score the cover at the spine width (about ${spineWidthMm(prod, plan.pages)} mm) and glue it round the spine.`,
      scene: { type: 'cover', kind: 'wrap', spineMm: spineWidthMm(prod, plan.pages) },
    });
  } else if (id === 'coil') {
    const v = (prod.variant ?? 'coil') as 'coil' | 'rings' | 'comb';
    steps.push({
      kind: 'punch',
      title: 'Punch the edge',
      text: 'Punch the spine edge with a coil, ring or comb punch (a copy shop can do it).',
      scene: { type: 'punch', where: 'edge', holes: v === 'rings' ? 3 : 16, pages: [1, null], ...size, small: v !== 'rings' },
    });
    steps.push({
      kind: 'coil',
      title: v === 'rings' ? 'Close the rings' : v === 'comb' ? 'Fit the comb' : 'Wind in the coil',
      text:
        v === 'rings' ? 'Open the rings, thread them through the holes and close them.' : v === 'comb' ? 'Open the comb on the binder, slide the holes on and close it.' : 'Twist the coil through the holes from top to bottom, then crimp the ends.',
      scene: { type: 'coil', variant: v, page: 1, ...size },
    });
  } else if (id === 'screw-post') {
    steps.push({ kind: 'punch', title: 'Drill the holes', text: 'Clamp the hole template on the stack and drill straight through.', scene: { type: 'punch', where: 'edge', holes: 3, pages: [1, null], ...size } });
    steps.push({ kind: 'screw', title: 'Put in the screw posts', text: 'Push the posts through from the back and screw the caps on from the front.', scene: { type: 'screw', page: 1, ...size } });
  } else {
    const pattern = (['yotsume', 'kikko', 'koki', 'asanoha'].includes(prod.variant ?? '') ? prod.variant : 'yotsume') as SewPattern;
    steps.push({
      kind: 'punch',
      title: 'Pierce the holes',
      text: `Clamp the hole template on the stack and pierce the holes${pattern !== 'yotsume' ? ', including the extra holes of the pattern' : ''}.`,
      scene: { type: 'punch', where: 'edge', holes: 4, pages: [1, null], ...size },
    });
    steps.push({
      kind: 'sew',
      title: 'Sew the binding',
      text: sewText ?? 'Start from the back at hole 2. Wrap the spine at each hole and stitch along the row, going round the head at hole 1 and the tail at hole 4. Come back along the row and tie the knot hidden in a hole.',
      tip: 'Thread about 4 times the height of the book.',
      check: 'Stitches along the holes and round the spine, the knot hidden.',
      scene: { type: 'sew', pattern, holes: 4, pages: [1, null], ...size, sections: 1 },
    });
  }
}

function zineSteps(id: string, plan: ImpositionPlan, steps: Draft[]) {
  const form = plan.forms[0];
  if (!form) return;
  const slot = form.front[0];
  const W = slot.w;
  const H = slot.h;
  const top = [...form.front]
    .filter((s) => s.y < H / 2)
    .sort((a, b) => a.x - b.x)
    .map((s) => s.page);
  const bottom = [...form.front]
    .filter((s) => s.y >= H / 2)
    .sort((a, b) => a.x - b.x)
    .map((s) => s.page);
  if (id === 'mini-zine-8') {
    const c1: Fold = { axis: 'y', at: H, move: 'low', valley: true, crease: true };
    const c2: Fold = { axis: 'x', at: 2 * W, move: 'high', valley: true, crease: true };
    const c3: Fold[] = [
      { axis: 'x', at: W, move: 'low', valley: true, crease: true },
      { axis: 'x', at: 3 * W, move: 'high', valley: true, crease: true },
    ];
    const half: Fold = { axis: 'x', at: 2 * W, move: 'high', valley: true };
    steps.push({ kind: 'crease', title: 'Crease the long middle', text: 'Fold the sheet in half, top edge onto the bottom edge. Crease well, then open it again.', scene: { type: 'fold', form: 0, before: [], folds: [c1] } });
    steps.push({ kind: 'crease', title: 'Crease the short middle', text: 'Fold it in half the other way, right edge onto the left edge. Crease, then open again.', scene: { type: 'fold', form: 0, before: [c1], folds: [c2] } });
    steps.push({ kind: 'crease', title: 'Crease the quarters', text: 'Fold each short edge in to the middle crease. Crease, then open again.', check: 'Eight panels, all creased.', scene: { type: 'fold', form: 0, before: [c1, c2], folds: c3 } });
    steps.push({ kind: 'fold', title: 'Fold in half', text: 'Fold the right half over onto the left half and keep it folded.', check: 'The folded edge is on the right.', scene: { type: 'fold', form: 0, before: [c1, c2, ...c3], folds: [half] } });
    steps.push({
      kind: 'slit',
      title: 'Cut the slit',
      text: 'Cut along the middle crease from the folded edge, stopping at the next crease. Then open the sheet flat.',
      check: 'A slit across the two middle panels, nothing else cut.',
      scene: { type: 'slit', form: 0, before: [c1, c2, ...c3, half], cut: [2 * W, H, W, H], slit: [W, H, 3 * W, H] },
    });
    steps.push({
      kind: 'fold',
      title: 'Fold in half the long way',
      text: 'Fold the top half behind, so the upside-down pages go to the back. Crease well.',
      check: `Pages ${list(bottom)} face you, the right way up.`,
      scene: { type: 'fold', form: 0, before: [c1, c2, ...c3], folds: [{ axis: 'y', at: H, move: 'low', valley: false }] },
    });
    steps.push({ kind: 'collapse', title: 'Push the ends together', text: 'Hold the two ends and push them gently towards the middle. The slit opens into a diamond.', scene: { type: 'collapse', phase: 0, front: bottom, back: top } });
    steps.push({
      kind: 'collapse',
      title: 'Make a cross',
      text: 'Keep pushing until the middle panels meet. Seen from above, the paper makes a cross.',
      check: `Four wings: pages ${bottom[0]} and ${bottom[3]} at the sides, ${bottom[1]} and ${bottom[2]} in front.`,
      scene: { type: 'collapse', phase: 1, front: bottom, back: top },
    });
    steps.push({
      kind: 'collapse',
      title: 'Close it like a book',
      text: `Fold all the wings round the same way until they lie flat behind page ${bottom[3]}.`,
      check: `Page ${bottom[3]} is the cover and page ${bottom[2]} the back cover. The pages in between turn in order.`,
      scene: { type: 'collapse', phase: 2, front: bottom, back: top },
    });
    return;
  }
  if (id === 'zine-16-tslit') {
    const across: Fold = { axis: 'y', at: H, move: 'low', valley: false };
    steps.push({ kind: 'fold', title: 'Fold across the middle', text: `Fold the top half behind, with page 1 facing you. Crease well.`, check: `Pages ${list(bottom)} face you.`, scene: { type: 'fold', form: 0, before: [], folds: [across] } });
    const firstLine = form.lines.find((l) => l.kind !== 'slit' && Math.abs(l.x1 - l.x2) < 0.5 && l.x1 > 0.5);
    steps.push({
      kind: 'accordion',
      title: 'Fold the columns back and forth',
      text: 'Fold along the three upright lines, one way then the other, as marked. Crease well and open again.',
      scene: { type: 'accordion', pages: bottom, first: firstLine?.kind === 'fold-valley' ? 'valley' : 'mountain' },
    });
    steps.push({
      kind: 'slit',
      title: 'Cut the slit',
      text: 'Open the sheet flat. Cut along the middle upright crease, from the bottom edge up to the centre line.',
      check: 'A cut halfway up the middle crease.',
      scene: { type: 'slit', form: 0, before: [], cut: [2 * W, 2 * H, 2 * W, H], slit: [2 * W, 2 * H, 2 * W, H] },
    });
    steps.push({
      kind: 'collapse',
      title: 'Collapse into a booklet',
      text: 'Refold the middle and the columns. Push the ends together so the pages fold into each other, page 1 outside, then pinch the spine.',
      check: 'Page 1 is the cover and the pages turn in order.',
      scene: { type: 'squash', panels: bottom },
    });
    return;
  }
  // 16-page minibook: three folds, chosen so the result reads in order
  const start = formPanels(form);
  const plan3 = chooseFolds(start, [{ axis: 'y' }, { axis: 'x' }, { axis: 'x' }], middle);
  if (!plan3) return;
  const [f1, f2, f3] = plan3.folds;
  const s1 = fold(start, f1);
  const s2 = fold(s1, f2);
  steps.push({ kind: 'fold', title: 'Fold across the middle', text: `${foldWords(f1)}.`, check: `Page ${topPage(s1)} faces you.`, scene: { type: 'fold', form: 0, before: [], folds: [f1] } });
  steps.push({ kind: 'fold', title: 'Fold in half', text: `${foldWords(f2)}.`, check: `Page ${topPage(s2)} faces you.`, scene: { type: 'fold', form: 0, before: [f1], folds: [f2] } });
  steps.push({
    kind: 'staple',
    title: 'Staple the spine',
    text: 'Open the last fold a little and staple twice along the middle crease, between pages 8 and 9 inside.',
    scene: { type: 'staple', pages: [8, 9], w: W, h: H, label: 'the centre pages, inside' },
  });
  steps.push({
    kind: 'fold',
    title: 'Fold in half again',
    text: `${foldWords(f3)}.${plan3.turn ? ' Then turn the booklet over.' : ''}`,
    check: `Page 1 is the cover.`,
    scene: { type: 'fold', form: 0, before: [f1, f2], folds: [f3], turnAfter: plan3.turn },
  });
  steps.push({ kind: 'trim', title: 'Trim the folded edges', text: 'Cut off the folded head and front edge with a knife and ruler, so every page turns.', scene: { type: 'trim', sheets: 4 } });
}
