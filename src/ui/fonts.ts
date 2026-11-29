import f0 from '@fontsource/inter/files/inter-latin-400-normal.woff2?url';
import f1 from '@fontsource/inter/files/inter-latin-700-normal.woff2?url';
import f2 from '@fontsource/montserrat/files/montserrat-latin-400-normal.woff2?url';
import f3 from '@fontsource/montserrat/files/montserrat-latin-400-italic.woff2?url';
import f4 from '@fontsource/montserrat/files/montserrat-latin-700-normal.woff2?url';
import f5 from '@fontsource/montserrat/files/montserrat-latin-700-italic.woff2?url';
import f6 from '@fontsource/cormorant-garamond/files/cormorant-garamond-latin-400-normal.woff2?url';
import f7 from '@fontsource/cormorant-garamond/files/cormorant-garamond-latin-400-italic.woff2?url';
import f8 from '@fontsource/cormorant-garamond/files/cormorant-garamond-latin-700-normal.woff2?url';
import f9 from '@fontsource/cormorant-garamond/files/cormorant-garamond-latin-700-italic.woff2?url';
import f10 from '@fontsource/playfair-display/files/playfair-display-latin-400-normal.woff2?url';
import f11 from '@fontsource/playfair-display/files/playfair-display-latin-400-italic.woff2?url';
import f12 from '@fontsource/playfair-display/files/playfair-display-latin-700-normal.woff2?url';
import f13 from '@fontsource/playfair-display/files/playfair-display-latin-700-italic.woff2?url';
import f14 from '@fontsource/eb-garamond/files/eb-garamond-latin-400-normal.woff2?url';
import f15 from '@fontsource/eb-garamond/files/eb-garamond-latin-400-italic.woff2?url';
import f16 from '@fontsource/eb-garamond/files/eb-garamond-latin-700-normal.woff2?url';
import f17 from '@fontsource/eb-garamond/files/eb-garamond-latin-700-italic.woff2?url';
import f18 from '@fontsource/caveat/files/caveat-latin-400-normal.woff2?url';
import f19 from '@fontsource/caveat/files/caveat-latin-700-normal.woff2?url';

import { registerFonts, type FontDef } from './fonts-registry';

export type { FontDef } from './fonts-registry';
/** Fonts bundled with the app (no external requests), usable on screen and at export. */
export const FONTS: FontDef[] = [
  { family: 'Inter', label: 'Inter (sans)', faces: [{ weight: 400, style: 'normal', url: f0 }, { weight: 700, style: 'normal', url: f1 }] },
  { family: 'Montserrat', label: 'Montserrat (geometric)', faces: [{ weight: 400, style: 'normal', url: f2 }, { weight: 400, style: 'italic', url: f3 }, { weight: 700, style: 'normal', url: f4 }, { weight: 700, style: 'italic', url: f5 }] },
  { family: 'Cormorant Garamond', label: 'Cormorant Garamond (elegant serif)', faces: [{ weight: 400, style: 'normal', url: f6 }, { weight: 400, style: 'italic', url: f7 }, { weight: 700, style: 'normal', url: f8 }, { weight: 700, style: 'italic', url: f9 }] },
  { family: 'Playfair Display', label: 'Playfair Display (display serif)', faces: [{ weight: 400, style: 'normal', url: f10 }, { weight: 400, style: 'italic', url: f11 }, { weight: 700, style: 'normal', url: f12 }, { weight: 700, style: 'italic', url: f13 }] },
  { family: 'EB Garamond', label: 'EB Garamond (book serif)', faces: [{ weight: 400, style: 'normal', url: f14 }, { weight: 400, style: 'italic', url: f15 }, { weight: 700, style: 'normal', url: f16 }, { weight: 700, style: 'italic', url: f17 }] },
  { family: 'Caveat', label: 'Caveat (handwritten)', faces: [{ weight: 400, style: 'normal', url: f18 }, { weight: 700, style: 'normal', url: f19 }] },
];

export const DEFAULT_FONT = 'Cormorant Garamond';

export function absoluteFonts(): FontDef[] {
  return FONTS.map((f) => ({ ...f, faces: f.faces.map((x) => ({ ...x, url: new URL(x.url, document.baseURI).href })) }));
}

let docFonts: Promise<void> | null = null;
export function ensureDocumentFonts(): Promise<void> {
  docFonts ??= registerFonts(document.fonts, FONTS);
  return docFonts;
}
