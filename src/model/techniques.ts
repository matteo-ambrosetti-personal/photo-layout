import type { PageNumbering, TechniqueId } from './types';

/**
 * Catalogue of ways to make the book. Each entry drives page arrangement on
 * the printed sheets (imposition), default margins, paper checks and the
 * step-by-step guide.
 */

export type Structure =
  | 'lab'
  | 'zine-grid'
  | 'folio-sections'
  | 'leaves'
  | 'fore-edge-fold'
  | 'spread-sheets'
  | 'mounted-leaves'
  | 'accordion'
  | 'flag';

export type Family = 'lab' | 'zine' | 'folded' | 'leaves' | 'single-sided' | 'accordion';

export interface Variant {
  id: string;
  name: string;
  note: string;
}

export interface Technique {
  id: TechniqueId;
  name: string;
  family: Family;
  structure: Structure;
  summary: string;
  description: string;
  /** Printing needed: 'one' works on one-sided paper, 'both' needs double-sided printing, 'any' either. */
  sides: 'one' | 'both' | 'any';
  liesFlat: boolean;
  difficulty: 1 | 2 | 3;
  bindingMarginMm: number;
  numbering: PageNumbering;
  /** Page count must be a multiple of this (blank pages are added). */
  pageMultiple: number;
  fixedPages?: number;
  variants?: Variant[];
  tools: string[];
  materials: string[];
  paperAdvice: string;
  /** Extra spine thickness per section or for glue, in mm. */
  spineAllowanceMm: number;
  /** Paper layers per leaf in the finished book (folded leaves count twice). */
  layersPerLeaf: 1 | 2;
  holes: 'fold-stations' | 'edge' | 'none';
  sources: { label: string; url: string }[];
}

export const FAMILY_LABEL: Record<Family, string> = {
  lab: 'Printed and bound by a lab',
  zine: 'One-sheet zines',
  folded: 'Folded and nested sheets',
  leaves: 'Single leaves',
  'single-sided': 'Fold and glue (one-sided paper)',
  accordion: 'Accordion structures',
};

export const TECHNIQUES: Technique[] = [
  {
    id: 'lab',
    name: 'Photobook lab',
    family: 'lab',
    structure: 'lab',
    summary: 'A lab prints and binds the album.',
    description: 'Export pages or spreads with bleed for a photobook lab or online printer. They handle printing, arrangement and binding.',
    sides: 'any',
    liesFlat: true,
    difficulty: 1,
    bindingMarginMm: 0,
    numbering: 'spread-first',
    pageMultiple: 1,
    tools: [],
    materials: [],
    paperAdvice: 'Chosen at the lab.',
    spineAllowanceMm: 0,
    layersPerLeaf: 1,
    holes: 'none',
    sources: [],
  },
  {
    id: 'mini-zine-8',
    name: '8-page mini zine',
    family: 'zine',
    structure: 'zine-grid',
    summary: 'One sheet, printed on one side, one cut, folded into an 8-page booklet.',
    description: 'The classic one-sheet zine: the sheet is divided into 8 panels (top row upside down), folded in half lengthwise, cut along the centre and pushed together into a booklet. No glue or staples.',
    sides: 'one',
    liesFlat: false,
    difficulty: 1,
    bindingMarginMm: 0,
    numbering: 'book',
    pageMultiple: 8,
    fixedPages: 8,
    tools: ['Scissors or craft knife', 'Bone folder (optional)'],
    materials: ['One sheet of thin paper (80 to 120 gsm)'],
    paperAdvice: 'Thin paper folds best. Above 120 gsm the stacked folds get bulky.',
    spineAllowanceMm: 0,
    layersPerLeaf: 2,
    holes: 'none',
    sources: [{ label: 'Zine making (Wikibooks)', url: 'https://en.wikibooks.org/wiki/Zine_Making/Putting_pages_together' }],
  },
  {
    id: 'zine-16-tslit',
    name: '16-page one-sheet zine with spine',
    family: 'zine',
    structure: 'zine-grid',
    summary: 'One sheet printed on both sides, a T-shaped cut, collapsed into a 16-page booklet with a folded spine.',
    description: 'The sheet is folded across the middle, accordion-folded along the vertical lines, cut with a T-shaped slit and collapsed so the folds form a spine. No staples. Fold a numbered dummy first: the arrangement comes from a published template.',
    sides: 'both',
    liesFlat: false,
    difficulty: 2,
    bindingMarginMm: 0,
    numbering: 'book',
    pageMultiple: 16,
    fixedPages: 16,
    tools: ['Craft knife and ruler', 'Bone folder'],
    materials: ['One sheet printed on both sides (A3, tabloid or 11 × 17 in), 90 to 130 gsm'],
    paperAdvice: 'Double-sided paper of moderate weight; heavy or coated paper cracks on the many folds.',
    spineAllowanceMm: 0,
    layersPerLeaf: 2,
    holes: 'none',
    sources: [{ label: 'How to design an indie art zine (Creative Market)', url: 'https://creativemarket.com/blog/how-to-design-indie-art-zine' }],
  },
  {
    id: 'zine-16-minibook',
    name: '16-page one-sheet minibook',
    family: 'zine',
    structure: 'zine-grid',
    summary: 'One sheet printed on both sides, folded three times, stapled and trimmed.',
    description: 'Fold the sheet across the middle, fold it in half, staple along the spine, fold again and trim the folded edges so the pages turn.',
    sides: 'both',
    liesFlat: false,
    difficulty: 1,
    bindingMarginMm: 0,
    numbering: 'book',
    pageMultiple: 16,
    fixedPages: 16,
    tools: ['Long-reach stapler', 'Craft knife or guillotine', 'Bone folder'],
    materials: ['One sheet printed on both sides, 80 to 120 gsm', 'Two staples'],
    paperAdvice: 'Thin double-sided paper; the fore-edge is trimmed after folding.',
    spineAllowanceMm: 0,
    layersPerLeaf: 1,
    holes: 'none',
    sources: [{ label: 'How to mass produce your own 16-page mini-book (NYU)', url: 'https://cs.nyu.edu/~yap/kids/minibook' }],
  },
  {
    id: 'saddle',
    name: 'Saddle stitch / pamphlet stitch',
    family: 'folded',
    structure: 'folio-sections',
    summary: 'Sheets folded in half and nested one inside the other, stapled or sewn through the fold.',
    description: 'A single section: every sheet carries four pages, is folded once and slipped inside the previous one. Inner sheets push out at the fore-edge (creep), so their content is shifted towards the fold and the fore-edge can be trimmed after binding.',
    sides: 'both',
    liesFlat: false,
    difficulty: 1,
    bindingMarginMm: 3,
    numbering: 'book',
    pageMultiple: 4,
    variants: [
      { id: 'staples', name: 'Staples', note: 'Two staples through the fold with a long-reach stapler.' },
      { id: 'pamphlet-3', name: '3-hole pamphlet stitch', note: 'Sewn with linen thread through three holes in the fold.' },
      { id: 'pamphlet-5', name: '5-hole pamphlet stitch', note: 'Five holes for taller books.' },
    ],
    tools: ['Bone folder', 'Awl and needle, or long-reach stapler', 'Craft knife to trim the fore-edge'],
    materials: ['Linen or waxed thread', 'Cover sheet (optional)'],
    paperAdvice: 'Up to about 2.5 mm of total paper thickness. Score sheets heavier than 170 gsm before folding.',
    spineAllowanceMm: 0,
    layersPerLeaf: 1,
    holes: 'fold-stations',
    sources: [{ label: 'Page creep (SmartPress)', url: 'https://smartpress.com/support/printing-basics/page-creep' }],
  },
  {
    id: 'signatures',
    name: 'Sewn signatures',
    family: 'folded',
    structure: 'folio-sections',
    summary: 'Several sections of nested folded sheets, sewn together: long stitch, coptic, kettle stitch, case-bound.',
    description: 'Pages are grouped into sections (signatures) of a few folded sheets each. Each section is pierced along the fold and the sections are sewn to each other or to the cover. Coptic and kettle stitch leave the spine exposed and lie flat.',
    sides: 'both',
    liesFlat: true,
    difficulty: 3,
    bindingMarginMm: 4,
    numbering: 'book',
    pageMultiple: 4,
    variants: [
      { id: 'coptic', name: 'Coptic stitch', note: 'Exposed chain stitch, lies flat, covers sewn on.' },
      { id: 'kettle', name: 'Kettle stitch / French link', note: 'Sections linked at head and tail; exposed or inside a case.' },
      { id: 'long-stitch', name: 'Long stitch', note: 'Sewn straight through a soft cover, beginner friendly.' },
      { id: 'case', name: 'Case-bound (hardcover)', note: 'Sewn text block glued into a board case.' },
    ],
    tools: ['Bone folder', 'Awl and punching cradle', 'Curved needle (coptic)', 'Clips'],
    materials: ['Waxed linen thread', 'Boards or card for covers', 'Glue and mull (case-bound)'],
    paperAdvice: 'About 4 sheets per section at 120 to 170 gsm, 2 to 3 sheets above 250 gsm. Grain parallel to the spine.',
    spineAllowanceMm: 0.3,
    layersPerLeaf: 1,
    holes: 'fold-stations',
    sources: [
      { label: 'Coptic stitch guide (Skillshare)', url: 'https://www.skillshare.com/en/blog/guide-coptic-stitches-and-book-binding/' },
      { label: 'Long stitch (The Met)', url: 'https://www.metmuseum.org/fr/perspectives/long-stitch' },
    ],
  },
  {
    id: 'stab',
    name: 'Japanese stab binding',
    family: 'leaves',
    structure: 'leaves',
    summary: 'Single leaves stacked and sewn through holes near the spine edge.',
    description: 'Leaves printed on both sides are stacked with the covers and sewn through a row of holes with a decorative pattern. Needs a wide inner margin and does not lie flat, so keep photos away from the spine.',
    sides: 'both',
    liesFlat: false,
    difficulty: 2,
    bindingMarginMm: 15,
    numbering: 'book',
    pageMultiple: 2,
    variants: [
      { id: 'yotsume', name: 'Four-hole (yotsume toji)', note: 'The simplest pattern.' },
      { id: 'kikko', name: 'Tortoise shell (kikko toji)', note: 'Six holes with extra corner stitches.' },
      { id: 'koki', name: 'Noble (koki toji)', note: 'Four holes with reinforced corners.' },
      { id: 'asanoha', name: 'Hemp leaf (asa-no-ha toji)', note: 'Decorative pattern with angled stitches.' },
    ],
    tools: ['Drill, awl or hole punch', 'Clips', 'Needle'],
    materials: ['Thread or silk cord', 'Cover card'],
    paperAdvice: 'Any weight. Photos should stay at least 15 mm away from the spine edge.',
    spineAllowanceMm: 0,
    layersPerLeaf: 1,
    holes: 'edge',
    sources: [{ label: 'Bookbinding techniques in a nutshell', url: 'https://tinyworkshops.com/bookbinding-techniques/' }],
  },
  {
    id: 'screw-post',
    name: 'Screw post',
    family: 'leaves',
    structure: 'leaves',
    summary: 'Single leaves held by screw posts (Chicago screws); pages can be added later.',
    description: 'Leaves and covers are drilled and held with two or three screw posts. Easy to open and add pages; the inner margin is lost to the posts.',
    sides: 'both',
    liesFlat: false,
    difficulty: 1,
    bindingMarginMm: 15,
    numbering: 'book',
    pageMultiple: 2,
    tools: ['Drill or punch', 'Screwdriver'],
    materials: ['Screw posts', 'Cover boards'],
    paperAdvice: 'Any weight; a hinge strip on heavy covers helps them open.',
    spineAllowanceMm: 0,
    layersPerLeaf: 1,
    holes: 'edge',
    sources: [],
  },
  {
    id: 'glue',
    name: 'Glue binding (perfect / double-fan)',
    family: 'leaves',
    structure: 'leaves',
    summary: 'Single leaves glued together at the spine, with a wrap-around cover.',
    description: 'The stack of leaves is clamped and glued along the spine; fanning the stack both ways (double-fan) lets glue reach between the leaves. A soft cover is wrapped around the spine.',
    sides: 'both',
    liesFlat: false,
    difficulty: 2,
    bindingMarginMm: 6,
    numbering: 'book',
    pageMultiple: 2,
    variants: [
      { id: 'perfect', name: 'Perfect binding', note: 'Glue on the roughened spine edge.' },
      { id: 'double-fan', name: 'Double-fan adhesive', note: 'Stronger: glue applied with the stack fanned both ways.' },
    ],
    tools: ['Clamps or two boards', 'Brush', 'Craft knife or guillotine'],
    materials: ['PVA or bookbinding glue', 'Cover card'],
    paperAdvice: 'Glue holds poorly on glossy coatings; matte or uncoated papers work best. Let inkjet prints cure for 24 h.',
    spineAllowanceMm: 0.5,
    layersPerLeaf: 1,
    holes: 'none',
    sources: [{ label: 'How do I create my own photobook (MyBinding)', url: 'https://www.mybinding.com/knowledge-base/general-binding/how-do-i-create-my-own-photobook.html' }],
  },
  {
    id: 'coil',
    name: 'Coil, rings or comb',
    family: 'leaves',
    structure: 'leaves',
    summary: 'Single leaves punched along the spine edge and held by a coil, rings or comb.',
    description: 'Opens flat or folds back on itself. Needs a punch for the hole pattern of the coil or comb (many copy shops do it).',
    sides: 'both',
    liesFlat: true,
    difficulty: 1,
    bindingMarginMm: 12,
    numbering: 'book',
    pageMultiple: 2,
    variants: [
      { id: 'coil', name: 'Spiral coil', note: '' },
      { id: 'rings', name: 'Binder rings', note: '' },
      { id: 'comb', name: 'Plastic comb', note: '' },
    ],
    tools: ['Hole punch for the chosen system'],
    materials: ['Coil, rings or comb'],
    paperAdvice: 'Any weight. Keep photos out of the punched margin.',
    spineAllowanceMm: 0,
    layersPerLeaf: 1,
    holes: 'edge',
    sources: [],
  },
  {
    id: 'japanese-fold',
    name: 'Japanese fold (fukuro-toji)',
    family: 'single-sided',
    structure: 'fore-edge-fold',
    summary: 'Each sheet printed on one side with two pages, folded at the fore-edge, bound at the open edges.',
    description: 'Ideal for one-sided photo or thin paper: the printed side is folded outward so each folded sheet becomes a leaf with two printed faces. The open edges are bound, usually with a stab binding or glue.',
    sides: 'one',
    liesFlat: false,
    difficulty: 2,
    bindingMarginMm: 12,
    numbering: 'book',
    pageMultiple: 2,
    tools: ['Bone folder', 'Awl or drill', 'Clips'],
    materials: ['Thread or glue', 'Cover card'],
    paperAdvice: 'Thin to medium paper (40 to 170 gsm) printed on one side.',
    spineAllowanceMm: 0,
    layersPerLeaf: 2,
    holes: 'edge',
    sources: [],
  },
  {
    id: 'drum-leaf',
    name: 'Drum leaf / DIY layflat',
    family: 'single-sided',
    structure: 'spread-sheets',
    summary: 'Each spread printed on one side of a sheet, folded image inside, sheets glued at spine and fore-edge. Lies flat.',
    description: 'Every visible spread is one sheet, so images cross the centre without any gutter. Folded sheets are glued to each other only along the spine and fore-edge (drum leaf), or over the whole back for stiff board-like pages.',
    sides: 'one',
    liesFlat: true,
    difficulty: 2,
    bindingMarginMm: 0,
    numbering: 'spread-first',
    pageMultiple: 2,
    variants: [
      { id: 'drum', name: 'Drum leaf (glued at edges)', note: 'Lighter, pages flex.' },
      { id: 'boards', name: 'Fully glued (stiff pages)', note: 'Board-like pages; risk of warping, use thin even glue.' },
    ],
    tools: ['Bone folder', 'Glue brush or double-sided tape', 'Weights or press'],
    materials: ['PVA glue or glue sheets', 'Case or cover boards'],
    paperAdvice: 'About 150 gsm or more, grain parallel to the fold. Works with one-sided photo paper.',
    spineAllowanceMm: 0.2,
    layersPerLeaf: 2,
    holes: 'none',
    sources: [
      { label: 'Drum leaf binding (University of Utah)', url: 'https://oab.lib.utah.edu/drum-leaf-binding/' },
      { label: 'Drum leaf notes (Brighton)', url: 'https://blogs.brighton.ac.uk/viscommtech/drum-leaf' },
    ],
  },
  {
    id: 'back-to-back',
    name: 'Back-to-back mounted leaves',
    family: 'single-sided',
    structure: 'mounted-leaves',
    summary: 'Recto and verso printed on separate one-sided sheets and glued back to back, then bound as single leaves.',
    description: 'Makes double-sided leaves from one-sided photo paper. Glue the pairs with glue sheets or spray adhesive, press, trim, then glue, stab or post bind them.',
    sides: 'one',
    liesFlat: false,
    difficulty: 2,
    bindingMarginMm: 8,
    numbering: 'book',
    pageMultiple: 2,
    variants: [
      { id: 'glue', name: 'Glue at the spine', note: '' },
      { id: 'stab', name: 'Stab binding', note: '' },
      { id: 'posts', name: 'Screw posts', note: '' },
    ],
    tools: ['Glue sheets or spray adhesive', 'Roller or press', 'Craft knife and ruler'],
    materials: ['Binding of choice'],
    paperAdvice: 'Thin one-sided photo papers keep the leaves flexible. Let prints cure 24 h before gluing.',
    spineAllowanceMm: 0.1,
    layersPerLeaf: 2,
    holes: 'none',
    sources: [{ label: 'Hand printing a zine (Photrio)', url: 'https://www.photrio.com/forum/threads/hand-printing-a-zine.179887/?amp=1' }],
  },
  {
    id: 'accordion',
    name: 'Accordion / concertina',
    family: 'accordion',
    structure: 'accordion',
    summary: 'Pages side by side on long strips, folded back and forth; strips joined with glue tabs.',
    description: 'The book unfolds into one continuous strip. Panels alternate mountain and valley folds; when the strip is longer than the sheet, several strips are joined with glue tabs. Can be printed on one or both sides.',
    sides: 'any',
    liesFlat: true,
    difficulty: 1,
    bindingMarginMm: 0,
    numbering: 'book',
    pageMultiple: 1,
    tools: ['Bone folder', 'Ruler', 'Glue stick or double-sided tape'],
    materials: ['Two cover boards (optional)'],
    paperAdvice: 'Medium to heavy paper (150 to 300 gsm) stands up when displayed. Fold with the grain.',
    spineAllowanceMm: 0,
    layersPerLeaf: 1,
    holes: 'none',
    sources: [{ label: 'Accordion adaptations (NMWA)', url: 'https://nmwa.org/whats-on/exhibitions/online/book-art-accordion-adaptations/' }],
  },
  {
    id: 'flag-book',
    name: 'Flag book',
    family: 'accordion',
    structure: 'flag',
    summary: 'An accordion spine with photo "flags" attached in rows facing alternate directions.',
    description: 'Created by Hedi Kyle. Each page becomes a flag glued to a fold of the accordion spine; opening the covers makes the flags flip and mix into new images.',
    sides: 'one',
    liesFlat: true,
    difficulty: 3,
    bindingMarginMm: 0,
    numbering: 'book',
    pageMultiple: 3,
    tools: ['Bone folder', 'Craft knife', 'Glue stick'],
    materials: ['Heavier paper for the spine', 'Cover boards'],
    paperAdvice: 'Flags 120 to 200 gsm, spine 200 to 300 gsm.',
    spineAllowanceMm: 0,
    layersPerLeaf: 1,
    holes: 'none',
    sources: [{ label: 'Flag book worksheet (Brighton)', url: 'https://blogs.brighton.ac.uk/viscommtech/bookarts/worksheets-for-bookbinders/flag-book' }],
  },
];

export function technique(id: TechniqueId): Technique {
  return TECHNIQUES.find((t) => t.id === id) ?? TECHNIQUES[0];
}
