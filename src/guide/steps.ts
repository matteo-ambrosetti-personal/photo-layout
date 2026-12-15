import type { Production } from '../model/types';
import { technique } from '../model/techniques';
import { creepPerSheetMm, needsScoring, spineWidthMm } from '../model/production';
import type { ImpositionPlan } from '../export/imposition';

/**
 * Step-by-step instructions for a technique, built from the real imposition
 * (sheet labels, page numbers, sections). Used by the guide page (with 2D
 * diagrams and 3D animation) and by the offline assembly-guide.html.
 */

export type StepKind =
  | 'print'
  | 'test'
  | 'cut'
  | 'score'
  | 'fold'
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
}

const s = (kind: StepKind, title: string, text: string, tip?: string): GuideStep => ({ id: `${kind}-${title}`.toLowerCase().replace(/[^a-z0-9]+/g, '-'), kind, title, text, tip });

export function guideSteps(prod: Production, plan: ImpositionPlan): GuideStep[] {
  const t = technique(prod.techniqueId);
  const variant = t.variants?.find((v) => v.id === prod.variant);
  const steps: GuideStep[] = [];
  const sheets = plan.sheets.length;
  const sides = plan.doubleSided ? (prod.duplex === 'manual' ? 'both sides (fronts file, then backs file)' : `both sides, flipping on the ${plan.flip} edge`) : 'one side';
  if (plan.doubleSided && prod.duplex === 'manual') steps.push(s('test', 'Check front/back alignment', 'Print the duplex alignment test on plain paper, hold it against the light and enter the measured offset in Print & bind > Printing.', 'Most printers shift the back by 0.5 to 2 mm.'));
  steps.push(s('print', 'Print the sheets', `Print ${sheets} sheet${sheets > 1 ? 's' : ''} on ${sides} at 100 % (actual size). Each sheet has a label in the margin.`, t.structure === 'zine-grid' || t.structure === 'folio-sections' ? 'Fold the dummy on plain paper first to check the order.' : undefined));
  const score = needsScoring(prod.paper);

  switch (t.structure) {
    case 'zine-grid':
      if (t.id === 'mini-zine-8') {
        steps.push(s('fold', 'Crease the grid', 'Fold the sheet in half lengthwise and crosswise, then into quarters, so all 8 panels are creased. Unfold.'));
        steps.push(s('slit', 'Cut the centre slit', 'Fold the sheet in half crosswise (short edges together) and cut along the middle crease from the fold to the centre: only the two middle panels are cut apart.'));
        steps.push(s('fold', 'Fold lengthwise', 'Open the sheet and fold it in half lengthwise with the printed side out (upside-down pages go behind).'));
        steps.push(s('collapse', 'Push into a booklet', 'Hold the ends and push them towards the centre: the slit opens into a diamond, then a cross. Fold the four flaps around so the cover is on top.'));
      } else if (t.id === 'zine-16-tslit') {
        steps.push(s('fold', 'Fold across the middle', 'Fold the sheet in half across the long middle line, cover side facing you.'));
        steps.push(s('accordion', 'Accordion the columns', 'Fold each vertical line back and forth (accordion) and crease well.'));
        steps.push(s('slit', 'Cut the T slit', 'Open the sheet; along the middle vertical fold, cut from the bottom edge up to the horizontal centre line.'));
        steps.push(s('collapse', 'Collapse and pinch the spine', 'Open the T cut, collapse the folds into each other starting from page 1, flatten into a booklet and pinch the spine.'));
      } else {
        steps.push(s('fold', 'Fold across the middle', 'Fold along the horizontal middle line with page 1 outside.'));
        steps.push(s('fold', 'Fold in half', 'Fold in half along the vertical centre line.'));
        steps.push(s('staple', 'Staple the spine', 'Staple twice along the spine fold (between pages 8 and 9 inside).'));
        steps.push(s('fold', 'Fold again', 'Fold in half once more along the spine.'));
        steps.push(s('trim', 'Trim the folded edges', 'Trim the head and fore-edge folds with a knife so all pages turn.'));
      }
      break;

    case 'folio-sections': {
      if (score) steps.push(s('score', 'Score the folds', `Score along the fold marks with a bone folder and ruler: ${prod.paper.name} cracks when folded without scoring.`));
      steps.push(s('fold', 'Fold each sheet', 'Fold every sheet in half along the fold marks. The page numbers that should face out are on the front of each sheet; check with the sheet map.'));
      if (plan.sections.length > 1) steps.push(s('nest', 'Nest the sections', `Make ${plan.sections.length} sections: slip sheet 2 inside sheet 1, sheet 3 inside sheet 2, and so on, following the labels "Section n, sheet m".`));
      else steps.push(s('nest', 'Nest the sheets', `Slip the folded sheets inside each other, sheet 1 outermost, sheet ${sheets} in the centre. Page 1 is the outside front.`));
      if (t.id === 'saddle' && prod.variant === 'staples') {
        steps.push(s('staple', 'Staple through the fold', 'Open the section on its spine and staple from the outside at about a quarter and three quarters of the height. Fold the staple legs flat.'));
      } else {
        steps.push(s('punch', 'Pierce the sewing stations', `Lay the punching template inside each section and pierce ${prod.sewingStations} holes along the fold with an awl (a cradle keeps the fold open).`));
        const how = t.id === 'saddle' ? 'Sew a pamphlet stitch: start inside at the centre hole, go out, back in through the top, along the outside to the bottom and back through the centre; tie around the long stitch.' : variant?.id === 'coptic' ? 'Sew the covers and sections with a coptic chain stitch: each section is linked to the previous one at every station, with kettle loops at head and tail.' : variant?.id === 'long-stitch' ? 'Sew each section straight through matching holes in a soft cover, with long stitches on the spine.' : variant?.id === 'case' ? 'Sew the sections together (kettle stitch at head and tail), glue the spine with mull, then case it into the boards.' : 'Sew the sections together with a kettle stitch at head and tail, linking each new section to the one below.';
        steps.push(s('sew', `Sew (${variant?.name ?? t.name})`, how, 'Waxed linen thread, about 1.5 × the spine height per section.'));
      }
      steps.push(s('cover', 'Attach the cover', t.id === 'signatures' && variant?.id === 'case' ? 'Make the case from boards and cloth, glue the text block in through the endpapers and press.' : `Add the cover: the spine is about ${spineWidthMm(prod, plan.pages, plan.sections.length || 1)} mm.`));
      if (creepPerSheetMm(prod) > 0) steps.push(s('trim', 'Trim the fore-edge', `Inner sheets stick out a little (creep); their content was shifted ${creepPerSheetMm(prod).toFixed(2)} mm per sheet. Trim the fore-edge flush with a sharp knife.`));
      break;
    }

    case 'leaves':
    case 'mounted-leaves': {
      const mounted = plan.forms.some((f) => f.kind === 'mount-front');
      steps.push(s('cut', 'Cut out the leaves', `Cut along the crop marks${prod.cutAndStack ? '. With cut and stack, put pile 2 under pile 1 and so on: the leaves come out in order' : ''}.`));
      if (mounted) {
        steps.push(s('mount', 'Glue fronts to backs', 'Glue each "front" print to its matching "back" print, back to back, aligning the edges. Use glue sheets or thin even adhesive.', 'Matte papers bond better than gloss; let inkjet prints cure for 24 hours first.'));
        steps.push(s('press', 'Press and trim', 'Press the pairs under weight until dry, then trim them square.'));
      }
      steps.push(s('stack', 'Stack in page order', 'Stack the leaves with page 1 on top, spine edges aligned. Add the covers.'));
      if (t.id === 'glue' || (mounted && prod.variant === 'glue')) {
        steps.push(s('glue-spine', 'Glue the spine', t.id === 'glue' && prod.variant === 'double-fan' ? 'Clamp near the spine, fan the stack one way and brush glue, then the other way, so glue reaches between the leaves. Let it dry.' : 'Clamp the stack, roughen the spine edge and brush glue into it. Let it dry.'));
        steps.push(s('cover', 'Wrap the cover', `Score the cover at the spine width (about ${spineWidthMm(prod, plan.pages)} mm) and glue it around the spine.`));
      } else if (t.id === 'coil') {
        steps.push(s('punch', 'Punch the edge', 'Punch the spine edge with the coil, ring or comb punch (a copy shop can do it).'));
        steps.push(s('coil', 'Insert the binding', 'Thread the coil or close the rings or comb through the holes.'));
      } else if (t.id === 'screw-post' || (mounted && prod.variant === 'posts')) {
        steps.push(s('punch', 'Drill the holes', 'Clamp the hole template on the stack and drill straight through.'));
        steps.push(s('screw', 'Insert the screw posts', 'Push the posts through and screw them closed.'));
      } else {
        steps.push(s('punch', 'Drill the holes', 'Clamp the hole template on the stack and pierce or drill the pattern.'));
        steps.push(s('sew', `Sew (${variant?.name ?? 'stab binding'})`, 'Start inside, from the back, through a middle hole. Sew around the spine and along the holes following the pattern, then return and tie the knot hidden in a hole.', 'Thread about 4 × the book height.'));
      }
      break;
    }

    case 'fore-edge-fold':
      steps.push(s('cut', 'Cut out the sheets', 'Cut each pair of pages along the crop marks.'));
      if (score) steps.push(s('score', 'Score the folds', 'Score the centre line of each sheet.'));
      steps.push(s('fold', 'Fold printed side out', 'Fold every sheet in half with the print OUTSIDE: the fold becomes the fore-edge, the open edges go to the spine.'));
      steps.push(s('stack', 'Stack in order', 'Stack the folded leaves with page 1 on top, folds on the right.'));
      steps.push(s('punch', 'Drill the holes', 'Clamp on the hole template along the open edges and pierce the holes.'));
      steps.push(s('sew', 'Sew the spine', 'Bind the open edges with a stab binding (or glue them at the spine).'));
      break;

    case 'spread-sheets':
      steps.push(s('cut', 'Cut out the spreads', 'Cut each spread along the crop marks.'));
      if (score) steps.push(s('score', 'Score the folds', 'Score each sheet on the centre line from the back.'));
      steps.push(s('fold', 'Fold image inside', 'Fold each spread in half with the image INSIDE, crease firmly.'));
      steps.push(s('glue-sheets', prod.variant === 'boards' ? 'Glue the backs together' : 'Glue spine and fore-edge', prod.variant === 'boards' ? 'Glue the whole back of each folded sheet to the next one, spread 1 on top. Press under weight while drying.' : 'Glue a narrow strip (about 5 mm) along the spine and along the fore-edge of each folded sheet to the next one, spread 1 on top.', 'Thin, even glue; press with weights to avoid warping.'));
      steps.push(s('press', 'Press', 'Press the block for several hours.'));
      steps.push(s('cover', 'Case the block', 'Glue the first and last half pages to the cover boards or a case.'));
      break;

    case 'accordion':
      steps.push(s('cut', 'Cut out the strips', 'Cut each strip along the crop marks, keeping the glue tabs.'));
      if (score) steps.push(s('score', 'Score the folds', 'Score every fold line.'));
      steps.push(s('accordion', 'Fold back and forth', 'Fold the panels alternating valley and mountain folds, as marked.'));
      if (plan.forms.length > 1) steps.push(s('join', 'Join the strips', 'Glue the first panel of each strip onto the glue tab of the previous one, continuing the zigzag.'));
      steps.push(s('cover', 'Add covers', 'Glue the first and last panels to cover boards (optional).'));
      break;

    case 'flag':
      steps.push(s('cut', 'Cut out the flags and spine', 'Cut the flags and the accordion spine along the crop marks.'));
      steps.push(s('accordion', 'Fold the spine', 'Fold the spine strip back and forth along the marks.'));
      steps.push(s('flags', 'Glue the flags', 'Glue the flags to the mountain folds in three rows: top and bottom rows face one way, the middle row the other way.'));
      steps.push(s('cover', 'Add covers', 'Glue the ends of the spine to the covers; open the covers wide to make the flags flip.'));
      break;

    case 'lab':
      break;
  }
  steps.push(s('press', 'Finish', 'Press the book overnight under weight so it settles flat.'));
  return steps;
}
