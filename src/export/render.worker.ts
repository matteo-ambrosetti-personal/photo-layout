import type { PhotoKind } from '../model/types';
import { decodeFile } from '../imaging/decode';
import type { RenderSpec } from './renderSpec';
import { injectIcc } from './jpegIcc';
import { registerFonts, type FontDef } from '../ui/fonts-registry';
import lcmsWasmUrl from 'lcms-wasm/dist/lcms.wasm?url';

export interface RenderSource {
  file: Blob;
  kind: PhotoKind;
  orientation: number;
}

export interface RenderRequest {
  spec: RenderSpec;
  sources: Record<string, RenderSource>;
  quality: number;
  fonts: FontDef[];
  /** Convert to CMYK with this profile (bytes sent with the request). */
  cmyk?: { profileId: string; intent: 'relative' | 'perceptual'; profile?: Uint8Array };
}

export interface RenderPiece {
  suffix: string;
  /** JPEG bytes: RGB with an sRGB profile, or 4-channel CMYK when requested. */
  jpeg: Uint8Array;
  colour: 'rgb' | 'cmyk';
  widthPx: number;
  heightPx: number;
  trim: { x: number; y: number; w: number; h: number };
}

/** Fonts registered in this worker, by family and face: each export may bring new ones. */
const fontsReady = new Map<string, Promise<void>>();
function ensureFonts(fonts: FontDef[]): Promise<unknown> {
  const waits: Promise<void>[] = [];
  for (const f of fonts)
    for (const face of f.faces) {
      const key = `${f.family}|${face.weight}|${face.style}`;
      let p = fontsReady.get(key);
      if (!p) {
        p = registerFonts((self as unknown as { fonts: FontFaceSet }).fonts, [{ ...f, faces: [face] }]);
        fontsReady.set(key, p);
      }
      waits.push(p);
    }
  return Promise.all(waits);
}

self.onmessage = async (e: MessageEvent<{ id: number; req: RenderRequest }>) => {
  const { id, req } = e.data;
  try {
    const pieces = await render(req);
    self.postMessage({ id, ok: true, result: pieces }, { transfer: pieces.map((p) => p.jpeg.buffer) });
  } catch (err) {
    self.postMessage({ id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};

async function render(req: RenderRequest): Promise<RenderPiece[]> {
  const { spec } = req;
  if (req.fonts.length) await ensureFonts(req.fonts);
  const canvas = new OffscreenCanvas(spec.widthPx, spec.heightPx);
  const ctx = canvas.getContext('2d', { alpha: false })!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, spec.widthPx, spec.heightPx);
  for (const bg of spec.backgrounds) {
    const g = bg.gradient;
    if (g) {
      const grad = g.type === 'linear' ? ctx.createLinearGradient(g.x0, g.y0, g.x1, g.y1) : ctx.createRadialGradient(g.cx, g.cy, 0, g.cx, g.cy, g.r);
      grad.addColorStop(0, g.from);
      grad.addColorStop(1, g.to);
      ctx.fillStyle = grad;
    } else ctx.fillStyle = bg.color;
    ctx.fillRect(bg.box.x, bg.box.y, bg.box.w, bg.box.h);
  }

  // Decode each source once per sheet, largest work first.
  const decoded = new Map<string, ImageBitmap>();
  try {
    for (const img of spec.images) {
      let src = decoded.get(img.photoId);
      if (!src) {
        const s = req.sources[img.photoId];
        if (!s) throw new Error('Missing source image');
        src = (await decodeFile(s.file, s.kind, s.orientation)).bitmap;
        decoded.set(img.photoId, src);
      }
      const swap = img.rotation === 90 || img.rotation === 270;
      const tw = Math.max(1, Math.round(swap ? img.dst.h : img.dst.w));
      const th = Math.max(1, Math.round(swap ? img.dst.w : img.dst.h));
      const sx = Math.max(0, Math.floor(img.src.x * src.width));
      const sy = Math.max(0, Math.floor(img.src.y * src.height));
      const sw = Math.max(1, Math.min(src.width - sx, Math.round(img.src.w * src.width)));
      const sh = Math.max(1, Math.min(src.height - sy, Math.round(img.src.h * src.height)));
      const crop = await createImageBitmap(src, sx, sy, sw, sh, { resizeWidth: tw, resizeHeight: th, resizeQuality: 'high' });
      ctx.save();
      ctx.beginPath();
      ctx.rect(img.clip.x, img.clip.y, img.clip.w, img.clip.h);
      ctx.clip();
      ctx.filter = img.filter;
      ctx.translate(img.dst.x + img.dst.w / 2, img.dst.y + img.dst.h / 2);
      ctx.scale(img.flipH ? -1 : 1, 1);
      ctx.rotate((img.rotation * Math.PI) / 180);
      ctx.drawImage(crop, -tw / 2, -th / 2, tw, th);
      ctx.restore();
      crop.close();
    }
  } finally {
    for (const b of decoded.values()) b.close();
  }

  drawGraphics(ctx, spec);

  for (const t of spec.texts) {
    ctx.save();
    ctx.font = t.font;
    ctx.fillStyle = t.color;
    ctx.textBaseline = 'alphabetic';
    const innerW = t.rotation ? t.box.h : t.box.w;
    const innerH = t.rotation ? t.box.w : t.box.h;
    ctx.translate(t.box.x + t.box.w / 2, t.box.y + t.box.h / 2);
    ctx.rotate((t.rotation * Math.PI) / 180);
    ctx.translate(-innerW / 2, -innerH / 2);
    ctx.textAlign = t.align;
    const x = t.align === 'left' ? 0 : t.align === 'center' ? innerW / 2 : innerW;
    const m = ctx.measureText('Hg');
    const ascent = m.fontBoundingBoxAscent ?? t.fontPx * 0.8;
    const descent = m.fontBoundingBoxDescent ?? t.fontPx * 0.2;
    t.lines.forEach((line, i) => {
      const top = (t.offsetPx ?? 0) + i * t.lineHeightPx;
      const baseline = top + (t.lineHeightPx - (ascent + descent)) / 2 + ascent;
      ctx.fillText(line, x, baseline);
    });
    ctx.restore();
  }

  const out: RenderPiece[] = [];
  for (const piece of spec.pieces) {
    let target: OffscreenCanvas = canvas;
    if (piece.box.x !== 0 || piece.box.w !== spec.widthPx) {
      target = new OffscreenCanvas(piece.box.w, piece.box.h);
      target.getContext('2d', { alpha: false })!.drawImage(canvas, piece.box.x, piece.box.y, piece.box.w, piece.box.h, 0, 0, piece.box.w, piece.box.h);
    }
    if (req.cmyk?.profile) {
      const { rgbaToCmyk } = await import('./cmyk/transform');
      const { encodeCmykJpeg } = await import('./cmyk/jpegCmyk');
      const rgba = target.getContext('2d')!.getImageData(0, 0, target.width, target.height).data;
      const cmyk = await rgbaToCmyk(rgba, req.cmyk.profileId, req.cmyk.profile, req.cmyk.intent, new URL(lcmsWasmUrl, import.meta.url).href);
      const jpeg = encodeCmykJpeg(cmyk, target.width, target.height, Math.round(req.quality * 100));
      out.push({ suffix: piece.suffix, jpeg, colour: 'cmyk', widthPx: target.width, heightPx: target.height, trim: piece.trim });
      continue;
    }
    const blob = await target.convertToBlob({ type: 'image/jpeg', quality: req.quality });
    const jpeg = injectIcc(new Uint8Array(await blob.arrayBuffer()));
    out.push({ suffix: piece.suffix, jpeg, colour: 'rgb', widthPx: target.width, heightPx: target.height, trim: piece.trim });
  }
  return out;
}

/** Photo borders (inside the photo's edge), then lines and boxes. */
export function drawGraphics(ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D, spec: Pick<RenderSpec, 'borders' | 'shapes'>) {
  for (const b of spec.borders ?? []) {
    const w = Math.min(b.widthPx, b.box.w / 2, b.box.h / 2);
    ctx.save();
    ctx.strokeStyle = b.color;
    ctx.lineWidth = w;
    ctx.strokeRect(b.box.x + w / 2, b.box.y + w / 2, b.box.w - w, b.box.h - w);
    ctx.restore();
  }
  for (const s of spec.shapes ?? []) {
    ctx.save();
    ctx.strokeStyle = s.stroke;
    ctx.lineWidth = s.widthPx;
    ctx.lineCap = s.cap;
    ctx.setLineDash(s.dash);
    if (s.kind === 'line') {
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      if (s.widthPx > 0) ctx.stroke();
    } else {
      if (s.fill) {
        ctx.fillStyle = s.fill;
        ctx.fillRect(s.box.x, s.box.y, s.box.w, s.box.h);
      }
      if (s.widthPx > 0) ctx.strokeRect(s.box.x, s.box.y, s.box.w, s.box.h);
    }
    ctx.restore();
  }
}
