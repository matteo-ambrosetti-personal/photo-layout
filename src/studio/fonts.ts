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
import pop from './music-fonts/pop.woff2?url';
import jazz from './music-fonts/jazz.woff2?url';
import blues from './music-fonts/blues.woff2?url';
import indie from './music-fonts/indie.woff2?url';
import rock from './music-fonts/rock.woff2?url';
import metal from './music-fonts/metal.woff2?url';
import disco from './music-fonts/disco.woff2?url';
import techno from './music-fonts/techno.woff2?url';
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

const PLAIN_FONTS: FontDef[] = [
  font('DM Sans', 'Clean', dm, { bold: dmB, italic: dmI, boldItalic: dmBI }),
  font('EB Garamond', 'Bookish', eb, { bold: ebB, italic: ebI, boldItalic: ebBI }),
  font('IBM Plex Mono', 'Typewriter', plex, { bold: plexB, italic: plexI, boldItalic: plexBI }),
  font('Bebas Neue', 'Poster', bebas),
  font('Caveat', 'Handwritten', caveat, { bold: caveatB }),
];
/** Drawn for this app by scripts/music-fonts. */
const MUSIC_FONTS: FontDef[] = [
  font('Music Pop', 'Pop', pop),
  font('Music Jazz', 'Jazz', jazz),
  font('Music Blues', 'Blues', blues),
  font('Music Indie', 'Indie', indie),
  font('Music Rock', 'Rock', rock),
  font('Music Metal', 'Metal', metal),
  font('Music Disco', 'Disco', disco),
  font('Music Techno', 'Techno', techno),
];
/** The faces offered for text on the pages. */
export const FONT_GROUPS = [
  { name: 'Everyday', fonts: PLAIN_FONTS },
  { name: 'Music', fonts: MUSIC_FONTS },
];
export const BOOK_FONTS: FontDef[] = FONT_GROUPS.flatMap((g) => g.fonts);

export const loadBookFonts = () => registerFonts(document.fonts, BOOK_FONTS);

/** The fonts a print file needs, with addresses the render worker can load. */
export function fontForWorker(families: string[]): FontDef[] {
  return BOOK_FONTS.filter((f) => families.includes(f.family)).map((f) => ({ ...f, faces: f.faces.map((x) => ({ ...x, url: new URL(x.url, document.baseURI).href })) }));
}
