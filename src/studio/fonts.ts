import dm from '@fontsource/dm-sans/files/dm-sans-latin-400-normal.woff2?url';
import eb from '@fontsource/eb-garamond/files/eb-garamond-latin-400-normal.woff2?url';
import plex from '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2?url';
import bebas from '@fontsource/bebas-neue/files/bebas-neue-latin-400-normal.woff2?url';
import caveat from '@fontsource/caveat/files/caveat-latin-400-normal.woff2?url';
import dmB from '@fontsource/dm-sans/files/dm-sans-latin-700-normal.woff2?url';
import dmI from '@fontsource/dm-sans/files/dm-sans-latin-400-italic.woff2?url';
import dmBI from '@fontsource/dm-sans/files/dm-sans-latin-700-italic.woff2?url';
import ebB from '@fontsource/eb-garamond/files/eb-garamond-latin-700-normal.woff2?url';
import ebI from '@fontsource/eb-garamond/files/eb-garamond-latin-400-italic.woff2?url';
import ebBI from '@fontsource/eb-garamond/files/eb-garamond-latin-700-italic.woff2?url';
import plexB from '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-700-normal.woff2?url';
import plexI from '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-italic.woff2?url';
import plexBI from '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-700-italic.woff2?url';
import caveatB from '@fontsource/caveat/files/caveat-latin-700-normal.woff2?url';
import { registerFonts, type FontDef } from '../ui/fonts-registry';

type Faces = { bold?: string; italic?: string; boldItalic?: string };
const font = (family: string, label: string, url: string, more: Faces = {}): FontDef => ({
  family,
  label,
  faces: [
    { weight: 400, style: 'normal' as const, url },
    ...(more.bold ? [{ weight: 700, style: 'normal' as const, url: more.bold }] : []),
    ...(more.italic ? [{ weight: 400, style: 'italic' as const, url: more.italic }] : []),
    ...(more.boldItalic ? [{ weight: 700, style: 'italic' as const, url: more.boldItalic }] : []),
  ],
});

/** The few faces offered for text on the pages. */
export const BOOK_FONTS: FontDef[] = [
  font('DM Sans', 'Clean', dm, { bold: dmB, italic: dmI, boldItalic: dmBI }),
  font('EB Garamond', 'Bookish', eb, { bold: ebB, italic: ebI, boldItalic: ebBI }),
  font('IBM Plex Mono', 'Typewriter', plex, { bold: plexB, italic: plexI, boldItalic: plexBI }),
  font('Bebas Neue', 'Poster', bebas),
  font('Caveat', 'Handwritten', caveat, { bold: caveatB }),
];

export const loadBookFonts = () => registerFonts(document.fonts, BOOK_FONTS);

/** Whether a face has a true bold or italic. */
export const hasFace = (family: string, weight: number, style: 'normal' | 'italic') => !!BOOK_FONTS.find((f) => f.family === family)?.faces.some((x) => x.weight === weight && x.style === style);

/** The font a print file needs, with an address the render worker can load. */
export function fontForWorker(family: string): FontDef[] {
  return BOOK_FONTS.filter((f) => f.family === family).map((f) => ({ ...f, faces: f.faces.map((x) => ({ ...x, url: new URL(x.url, document.baseURI).href })) }));
}
