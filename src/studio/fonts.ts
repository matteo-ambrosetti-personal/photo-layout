import dm from '@fontsource/dm-sans/files/dm-sans-latin-400-normal.woff2?url';
import eb from '@fontsource/eb-garamond/files/eb-garamond-latin-400-normal.woff2?url';
import plex from '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2?url';
import bebas from '@fontsource/bebas-neue/files/bebas-neue-latin-400-normal.woff2?url';
import caveat from '@fontsource/caveat/files/caveat-latin-400-normal.woff2?url';
import { registerFonts, type FontDef } from '../ui/fonts-registry';

const font = (family: string, label: string, url: string): FontDef => ({ family, label, faces: [{ weight: 400, style: 'normal', url }] });

/** The few faces offered for text on the pages. */
export const BOOK_FONTS: FontDef[] = [font('DM Sans', 'Clean', dm), font('EB Garamond', 'Bookish', eb), font('IBM Plex Mono', 'Typewriter', plex), font('Bebas Neue', 'Poster', bebas), font('Caveat', 'Handwritten', caveat)];

export const loadBookFonts = () => registerFonts(document.fonts, BOOK_FONTS);

/** The font a print file needs, with an address the render worker can load. */
export function fontForWorker(family: string): FontDef[] {
  return BOOK_FONTS.filter((f) => f.family === family).map((f) => ({ ...f, faces: f.faces.map((x) => ({ ...x, url: new URL(x.url, document.baseURI).href })) }));
}
