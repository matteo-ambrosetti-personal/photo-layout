import exifr from 'exifr';
import type { PhotoKind } from '../model/types';
import { largestEmbeddedJpeg } from './raw';
import { decodeTiffRgba } from './tiff';
import { orientBitmap } from './orient';
import { iccDescription } from './icc';

/**
 * Decoding works the same in the main thread and in workers. Every path
 * returns an upright (orientation-corrected) ImageBitmap.
 */

export interface Decoded {
  bitmap: ImageBitmap;
  colorProfile: string | null;
  /** True when a RAW was decoded from its embedded JPEG preview. */
  fromPreview: boolean;
}

export interface Meta {
  orientation: number;
  captureDate: number | null;
  camera: string | null;
  colorProfile: string | null;
}

export async function readMeta(file: Blob, kind: PhotoKind): Promise<Meta> {
  const meta: Meta = { orientation: 1, captureDate: null, camera: null, colorProfile: null };
  if (kind === 'png' || kind === 'avif') return meta;
  try {
    const out = await exifr.parse(file, {
      tiff: true,
      exif: true,
      icc: kind !== 'raw',
      xmp: false,
      iptc: false,
      jfif: false,
      ihdr: false,
      translateValues: false,
      pick: ['Orientation', 'DateTimeOriginal', 'CreateDate', 'ModifyDate', 'Make', 'Model', 'ProfileDescription'],
    });
    if (out) {
      meta.orientation = typeof out.Orientation === 'number' ? out.Orientation : 1;
      const d = out.DateTimeOriginal ?? out.CreateDate ?? out.ModifyDate;
      meta.captureDate = d instanceof Date && !isNaN(d.getTime()) ? d.getTime() : null;
      const make = typeof out.Make === 'string' ? out.Make.trim() : '';
      const model = typeof out.Model === 'string' ? out.Model.trim() : '';
      meta.camera = model ? (model.toLowerCase().startsWith(make.toLowerCase()) ? model : `${make} ${model}`.trim()) : make || null;
      meta.colorProfile = typeof out.ProfileDescription === 'string' ? out.ProfileDescription : null;
    }
  } catch {
    /* no or unreadable metadata */
  }
  return meta;
}

let heicModule: Promise<typeof import('heic-to')> | null = null;

async function decodeHeic(file: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file); // Safari and future Chrome decode HEIC natively
  } catch {
    heicModule ??= import('heic-to');
    const { heicTo } = await heicModule;
    return heicTo({ blob: file, type: 'bitmap' });
  }
}

export async function decodeFile(file: Blob, kind: PhotoKind, orientationHint = 1): Promise<Decoded> {
  switch (kind) {
    case 'jpeg':
    case 'png':
    case 'webp':
    case 'avif':
      return { bitmap: await createImageBitmap(file), colorProfile: null, fromPreview: false };
    case 'heic':
      return { bitmap: await decodeHeic(file), colorProfile: null, fromPreview: false };
    case 'tiff': {
      const buf = await file.arrayBuffer();
      const t = decodeTiffRgba(buf);
      const bmp = await createImageBitmap(new ImageData(t.data as unknown as Uint8ClampedArray<ArrayBuffer>, t.width, t.height));
      return { bitmap: await orientBitmap(bmp, t.orientation), colorProfile: t.colorProfile, fromPreview: false };
    }
    case 'raw': {
      const preview = await rawPreviewBlob(file);
      if (!preview) throw new Error('No embedded preview found in this RAW file. Link a developed TIFF or JPEG instead.');
      const embeddedOrientation = (await exifr.orientation(preview).catch(() => undefined)) ?? 1;
      let bmp = await createImageBitmap(preview);
      if (embeddedOrientation === 1) bmp = await orientBitmap(bmp, orientationHint);
      return { bitmap: bmp, colorProfile: null, fromPreview: true };
    }
  }
}

export async function rawPreviewBlob(file: Blob): Promise<Blob | null> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const j = largestEmbeddedJpeg(buf);
  if (!j) return null;
  return new Blob([buf.slice(j.start, j.end)], { type: 'image/jpeg' });
}

/** Reads the ICC profile name embedded in a JPEG (APP2) quickly. */
export function jpegIccName(bytes: Uint8Array): string | null {
  const chunks: Uint8Array[] = [];
  let p = 2;
  while (p < bytes.length - 4 && bytes[p] === 0xff) {
    const m = bytes[p + 1];
    const len = (bytes[p + 2] << 8) | bytes[p + 3];
    if (m === 0xda) break;
    if (m === 0xe2 && String.fromCharCode(...bytes.subarray(p + 4, p + 15)) === 'ICC_PROFILE') chunks.push(bytes.subarray(p + 18, p + 2 + len));
    p += 2 + len;
  }
  if (!chunks.length) return null;
  const total = chunks.reduce((a, c) => a + c.length, 0);
  const icc = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) {
    icc.set(c, o);
    o += c.length;
  }
  return iccDescription(icc);
}

/** Downscales a bitmap so its long edge is at most `longEdge` pixels. */
export async function resizeBitmap(src: ImageBitmap, longEdge: number): Promise<ImageBitmap> {
  const s = Math.min(1, longEdge / Math.max(src.width, src.height));
  if (s >= 1) return createImageBitmap(src);
  return createImageBitmap(src, { resizeWidth: Math.max(1, Math.round(src.width * s)), resizeHeight: Math.max(1, Math.round(src.height * s)), resizeQuality: 'high' });
}

export async function encodeJpeg(bmp: ImageBitmap, quality: number): Promise<Blob> {
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const ctx = c.getContext('2d')!;
  ctx.drawImage(bmp, 0, 0);
  return c.convertToBlob({ type: 'image/jpeg', quality });
}
