/** The bold and italic faces the book fonts come with, kept free of the font files themselves. */
const FACES: Record<string, string[]> = {
  'DM Sans': ['700normal', '400italic', '700italic'],
  'EB Garamond': ['700normal', '400italic', '700italic'],
  'IBM Plex Mono': ['700normal', '400italic', '700italic'],
  Caveat: ['700normal'],
};

export const hasFace = (family: string, weight: 400 | 700, style: 'normal' | 'italic') => (weight === 400 && style === 'normal') || !!FACES[family]?.includes(`${weight}${style}`);
