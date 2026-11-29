// Font types and registration, kept free of asset imports so workers can use it.
export interface FontFaceDef {
  weight: number;
  style: 'normal' | 'italic';
  url: string;
}
export interface FontDef {
  family: string;
  label: string;
  faces: FontFaceDef[];
}

/** Registers the fonts in a FontFaceSet (document.fonts or a worker's self.fonts). */
export async function registerFonts(set: FontFaceSet, fonts: FontDef[]): Promise<void> {
  const loads: Promise<unknown>[] = [];
  for (const f of fonts)
    for (const face of f.faces) {
      const ff = new FontFace(f.family, `url(${face.url})`, { weight: String(face.weight), style: face.style });
      set.add(ff);
      loads.push(ff.load().catch(() => undefined));
    }
  await Promise.all(loads);
}

