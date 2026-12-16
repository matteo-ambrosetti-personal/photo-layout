import { extractPalette, greyPixels } from '../../imaging/palette';
import type { Sheet } from '../../model/types';
import { photoUrl } from './common';

export const GREYS = ['#000000', '#222222', '#444444', '#666666', '#888888', '#aaaaaa', '#cccccc', '#eeeeee', '#ffffff'];

export const sameColour = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

// ------------------------------------------------------------------ colours from photos

/** A photo to take colours from; one placed in black and white gives greys. */
export interface PhotoSample {
  photoId: string;
  bw: boolean;
}

/** The photos placed on a sheet. */
export function sheetSamples(sheet: Sheet | undefined): PhotoSample[] {
  const out: PhotoSample[] = [];
  for (const r of sheet?.regions ?? []) for (const f of r.frames) if (f.placement) out.push({ photoId: f.placement.photoId, bw: f.placement.tone !== 'colour' });
  return out;
}

async function pixelsOf(s: PhotoSample): Promise<Uint8ClampedArray | null> {
  const url = (await photoUrl(s.photoId, 'thumb')) ?? (await photoUrl(s.photoId, 'proxy'));
  if (!url) return null;
  const bmp = await createImageBitmap(await (await fetch(url)).blob());
  // 64 px across is plenty for the main colours, and every photo counts about the same.
  const w = 64;
  const h = Math.max(1, Math.round((64 * bmp.height) / bmp.width));
  const ctx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const px = ctx.getImageData(0, 0, w, h).data;
  if (s.bw) greyPixels(px);
  return px;
}

const cache = new Map<string, Promise<string[]>>();

/** The main colours of some photos together, most common first (remembered for the session). */
export function coloursFromPhotos(samples: PhotoSample[], k = 6): Promise<string[]> {
  const key = `${k}#${samples
    .map((s) => `${s.photoId}:${s.bw ? 1 : 0}`)
    .sort()
    .join('|')}`;
  let p = cache.get(key);
  if (!p) {
    p = Promise.all(samples.map((s) => pixelsOf(s).catch(() => null))).then((all) => {
      const parts = all.filter((x): x is Uint8ClampedArray => !!x);
      const pooled = new Uint8ClampedArray(parts.reduce((n, x) => n + x.length, 0));
      let at = 0;
      for (const x of parts) {
        pooled.set(x, at);
        at += x.length;
      }
      return extractPalette(pooled, k);
    });
    cache.set(key, p);
    p.catch(() => cache.delete(key));
  }
  return p;
}

// ------------------------------------------------------------------ recent colours (this browser only)

const RECENT = 'albumStudio.recentColours';
const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

export function recentColours(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(RECENT) ?? '[]');
    return Array.isArray(v) ? v.filter(isHex).slice(0, 8) : [];
  } catch {
    return [];
  }
}

export function rememberColour(hex: string): void {
  if (!isHex(hex)) return;
  try {
    localStorage.setItem(RECENT, JSON.stringify([hex.toLowerCase(), ...recentColours().filter((c) => !sameColour(c, hex))].slice(0, 8)));
  } catch {
    // Private windows and blocked storage: no recent colours, nothing else changes.
  }
}

// ------------------------------------------------------------------ picking a colour anywhere on the screen

type EyeDropperCtor = new () => { open(): Promise<{ sRGBHex: string }> };
const eyeDropperCtor = () => (typeof window === 'undefined' ? undefined : (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper);

/** Chrome and Edge can pick a colour from anywhere on the screen. */
export const canPickFromScreen = () => !!eyeDropperCtor();

export async function pickFromScreen(): Promise<string | null> {
  const E = eyeDropperCtor();
  if (!E) return null;
  try {
    const { sRGBHex } = await new E().open();
    if (isHex(sRGBHex)) return sRGBHex.toLowerCase();
    const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(sRGBHex);
    return m ? `#${[m[1], m[2], m[3]].map((v) => Number(v).toString(16).padStart(2, '0')).join('')}` : null;
  } catch {
    // Escape pressed: nothing picked.
    return null;
  }
}
