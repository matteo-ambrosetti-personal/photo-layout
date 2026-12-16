// Font types and registration, kept free of asset imports so workers can use it.
export interface FontFaceDef {
  weight: number;
  style: 'normal' | 'italic';
  /** Where to load the face from, or '' when the bytes are given. */
  url: string;
  /** The font file itself (fonts on this computer, read with the user's permission). */
  data?: ArrayBuffer;
}
export type FontGroup = 'Serif' | 'Sans' | 'Display' | 'Handwriting' | 'Mono' | 'On this computer';
export interface FontDef {
  family: string;
  label: string;
  group?: FontGroup;
  faces: FontFaceDef[];
}

/** Registers the fonts in a FontFaceSet (document.fonts or a worker's self.fonts). */
export async function registerFonts(set: FontFaceSet, fonts: FontDef[]): Promise<void> {
  const loads: Promise<unknown>[] = [];
  for (const f of fonts)
    for (const face of f.faces) {
      const ff = new FontFace(f.family, face.data ?? `url(${face.url})`, { weight: String(face.weight), style: face.style });
      set.add(ff);
      loads.push(ff.load().catch(() => undefined));
    }
  await Promise.all(loads);
}

