import * as UTIFNS from 'utif2';

// utif2 is CommonJS: depending on the bundler the API is the namespace or its default export.
const UTIF = ((UTIFNS as unknown as { default?: typeof UTIFNS }).default ?? UTIFNS) as typeof UTIFNS;
import { iccDescription } from './icc';

export interface TiffInfo {
  width: number;
  height: number;
  orientation: number;
  colorProfile: string | null;
}

type IFD = UTIFNS.IFD;

function pickMainIfd(ifds: IFD[]): IFD | null {
  let best: IFD | null = null;
  let bestArea = 0;
  const all: IFD[] = [];
  for (const ifd of ifds) {
    all.push(ifd);
    const subs = (ifd as unknown as { subIFD?: IFD[] }).subIFD;
    if (subs) all.push(...subs);
  }
  for (const ifd of all) {
    const w = num(ifd.t256);
    const h = num(ifd.t257);
    const subfile = num(ifd.t254) ?? 0;
    if (!w || !h) continue;
    // Skip reduced-resolution thumbnails when a full image exists.
    const area = w * h * (subfile & 1 ? 0.5 : 1);
    if (area > bestArea) {
      best = ifd;
      bestArea = area;
    }
  }
  return best;
}

function num(v: unknown): number | undefined {
  if (Array.isArray(v)) return Number(v[0]);
  if (typeof v === 'number') return v;
  return undefined;
}

export function readTiffInfo(buf: ArrayBuffer): TiffInfo {
  const ifds = UTIF.decode(buf);
  const main = pickMainIfd(ifds);
  if (!main) throw new Error('No image found in TIFF');
  const first = ifds[0];
  const orientation = num(first.t274) ?? 1;
  const icc = (main.t34675 ?? first.t34675) as unknown;
  const colorProfile = icc && (icc as ArrayLike<number>).length ? iccDescription(new Uint8Array(icc as ArrayLike<number>)) : null;
  const w = num(main.t256)!;
  const h = num(main.t257)!;
  const swap = orientation >= 5;
  return { width: swap ? h : w, height: swap ? w : h, orientation, colorProfile };
}

/** Decodes the main image of a TIFF to RGBA (orientation NOT applied). */
export function decodeTiffRgba(buf: ArrayBuffer): { data: Uint8ClampedArray; width: number; height: number; orientation: number; colorProfile: string | null } {
  const ifds = UTIF.decode(buf);
  const main = pickMainIfd(ifds);
  if (!main) throw new Error('No image found in TIFF');
  UTIF.decodeImage(buf, main);
  const rgba = UTIF.toRGBA8(main);
  const info = readTiffInfo(buf);
  return { data: new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength), width: main.width, height: main.height, orientation: info.orientation, colorProfile: info.colorProfile };
}
