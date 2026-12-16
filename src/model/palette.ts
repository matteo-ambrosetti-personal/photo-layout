import type { Palette, Project } from './types';

export type { Palette };

export type PaletteGroup = 'Colour' | 'Black & white' | 'Metallic';

export const PRESETS: { group: PaletteGroup; palette: Palette }[] = [
  { group: 'Colour', palette: { name: 'Classic', colours: ['#1f1f1f', '#f4f1ea', '#8b6f47', '#3e5c76', '#a63d40', '#d8c3a5', '#6b8f71'] } },
  { group: 'Colour', palette: { name: 'Earth', colours: ['#3f4238', '#5b3a29', '#8a5a3b', '#c08552', '#dab894', '#6b705c', '#a5a58d'] } },
  { group: 'Colour', palette: { name: 'Ocean', colours: ['#03045e', '#0077b6', '#00b4d8', '#90e0ef', '#caf0f8', '#2a9d8f', '#264653'] } },
  { group: 'Colour', palette: { name: 'Forest', colours: ['#1b4332', '#2d6a4f', '#40916c', '#74c69d', '#b7e4c7', '#6f4e37', '#d8f3dc'] } },
  { group: 'Colour', palette: { name: 'Sunset', colours: ['#355070', '#6d597a', '#b56576', '#e56b6f', '#eaac8b', '#f4d35e', '#ee964b'] } },
  { group: 'Colour', palette: { name: 'Berry', colours: ['#3c1642', '#861f5e', '#c0396b', '#e56b9f', '#f7b2bd', '#5e2a84', '#f2e3ea'] } },
  { group: 'Colour', palette: { name: 'Pastel', colours: ['#f8c8dc', '#ffd6a5', '#fdffb6', '#caffbf', '#9bf6ff', '#a0c4ff', '#bdb2ff'] } },
  { group: 'Black & white', palette: { name: 'Neutral greys', colours: ['#000000', '#262626', '#4d4d4d', '#808080', '#b3b3b3', '#d9d9d9', '#ffffff'] } },
  { group: 'Black & white', palette: { name: 'Warm greys', colours: ['#2b2622', '#4a423b', '#6e655c', '#948a80', '#bdb4aa', '#e3ddd5', '#faf7f2'] } },
  { group: 'Black & white', palette: { name: 'Cool greys', colours: ['#1f2429', '#39414a', '#5a646e', '#808a94', '#aab2ba', '#d3d8dd', '#f5f7f9'] } },
  { group: 'Black & white', palette: { name: 'Sepia', colours: ['#2e1f12', '#4f3621', '#704f33', '#93704f', '#b99572', '#dcc3a1', '#f5ead9'] } },
  { group: 'Black & white', palette: { name: 'Ink', colours: ['#0b0b0b', '#161616', '#2a2a2a', '#e8e4da', '#f7f5f0', '#ffffff'] } },
  // No ink shines on an inkjet or a laser printer: these are the flat colours that read as metal.
  { group: 'Metallic', palette: { name: 'Gold', colours: ['#2b2112', '#7a5c1e', '#a67c2e', '#c9a227', '#d4af37', '#e6c76e', '#f3e2a9'] } },
  { group: 'Metallic', palette: { name: 'Silver', colours: ['#1e2024', '#4b4f54', '#73787e', '#a8adb3', '#c0c0c0', '#d9dcdf', '#eef0f2'] } },
  { group: 'Metallic', palette: { name: 'Copper', colours: ['#2a160d', '#5a2e1a', '#8a4b2a', '#b87333', '#c97b4a', '#e3a77a', '#f3d2b8'] } },
  { group: 'Metallic', palette: { name: 'Bronze', colours: ['#2b1d0e', '#4a3218', '#6e4b25', '#8c6239', '#a97142', '#cd7f32', '#e0b07c'] } },
];

export const DEFAULT_PALETTE: Palette = PRESETS[0].palette;

/** The album's colours; albums from before 0.5 have the Classic ones. */
export function albumPalette(project: Pick<Project, 'palette'>): Palette {
  return project.palette ?? DEFAULT_PALETTE;
}

// ------------------------------------------------------------------ colour maths (OKLab / OKLCH)

export interface Oklch {
  l: number;
  c: number;
  h: number;
}

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

/** sRGB (0..255) to OKLab. */
export function rgbToOklab(r: number, g: number, b: number): [number, number, number] {
  const R = toLinear(r / 255);
  const G = toLinear(g / 255);
  const B = toLinear(b / 255);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

/** OKLab to sRGB (0..1; values fall outside that range for colours a screen cannot show). */
function oklabToRgb01(L: number, a: number, b: number): [number, number, number] {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [toGamma(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), toGamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), toGamma(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)];
}

export function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const n = m ? parseInt(m[1], 16) : 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const c = (v: number) =>
    Math.round(Math.min(255, Math.max(0, v)))
      .toString(16)
      .padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

export function hexToOklch(hex: string): Oklch {
  const [L, a, b] = rgbToOklab(...hexToRgb(hex));
  const c = Math.hypot(a, b);
  return { l: L, c, h: c < 1e-4 ? 0 : (Math.atan2(b, a) * 180) / Math.PI };
}

const inGamut = ([r, g, b]: [number, number, number]) => [r, g, b].every((v) => v >= -0.0005 && v <= 1.0005);

/** OKLCH to hex; out-of-gamut colours keep their lightness and hue and lose chroma until they print. */
export function oklchToHex({ l, c, h }: Oklch): string {
  const L = Math.min(1, Math.max(0, l));
  const rad = (h * Math.PI) / 180;
  const at = (cc: number) => oklabToRgb01(L, cc * Math.cos(rad), cc * Math.sin(rad));
  let rgb = at(c);
  if (!inGamut(rgb)) {
    let lo = 0;
    let hi = c;
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(at(mid))) lo = mid;
      else hi = mid;
    }
    rgb = at(lo);
  }
  return rgbToHex(rgb[0] * 255, rgb[1] * 255, rgb[2] * 255);
}

// ------------------------------------------------------------------ styles

export type PaletteStyle = 'natural' | 'pastel' | 'matte' | 'vivid' | 'deep' | 'bw';

export const STYLES: { value: PaletteStyle; label: string; title: string }[] = [
  { value: 'natural', label: 'Natural', title: 'The colours as they are' },
  { value: 'pastel', label: 'Pastel', title: 'Light and soft' },
  { value: 'matte', label: 'Matte', title: 'Muted, quiet colours' },
  { value: 'vivid', label: 'Vivid', title: 'Strong, glossy colours with more contrast' },
  { value: 'deep', label: 'Deep', title: 'Dark and rich' },
  { value: 'bw', label: 'B&W', title: 'Only the lightness: greys' },
];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** One colour in a style. Greys stay grey in every style. */
export function styleColour(hex: string, style: PaletteStyle): string {
  if (style === 'natural') return hex.toLowerCase();
  const { l, c, h } = hexToOklch(hex);
  const grey = c < 0.02;
  switch (style) {
    case 'pastel':
      return oklchToHex({ l: clamp(0.88 + (l - 0.6) * 0.2, 0.8, 0.96), c: grey ? c : Math.min(c * 0.5, 0.07), h });
    case 'matte':
      return oklchToHex({ l: 0.55 + (l - 0.55) * 0.7, c: c * 0.5, h });
    case 'vivid': {
      const want = grey ? c : Math.min(c * 1.45 + 0.03, 0.37);
      const out = oklchToHex({ l: clamp(0.6 + (l - 0.6) * 1.15, 0.08, 0.97), c: want, h });
      // At the edge of what a screen shows, more contrast would cost colour: keep the lightness then.
      return grey || hexToOklch(out).c >= c ? out : oklchToHex({ l, c: want, h });
    }
    case 'deep':
      return oklchToHex({ l: clamp(l * 0.62, 0.12, 0.5), c: grey ? c : c * 1.1, h });
    case 'bw':
      return oklchToHex({ l, c: 0, h: 0 });
  }
}

export function stylePalette(colours: string[], style: PaletteStyle): string[] {
  const out: string[] = [];
  for (const c of colours.map((x) => styleColour(x, style))) if (!out.includes(c)) out.push(c);
  return out;
}

/** Text colour that reads on `background`. */
export function contrastText(background: string): string {
  return hexToOklch(background).l < 0.6 ? '#f2f0ea' : '#222222';
}
