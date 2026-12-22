import type { PhotoKind } from '../model/types';
import { decodeFile } from '../imaging/decode';
import type { PathOp, RenderSpec } from './renderSpec';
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
      const place = (to: OffscreenCanvasRenderingContext2D, picture: CanvasImageSource) => {
        to.save();
        to.beginPath();
        to.rect(img.clip.x, img.clip.y, img.clip.w, img.clip.h);
        to.clip();
        to.filter = img.filter;
        to.translate(img.dst.x + img.dst.w / 2, img.dst.y + img.dst.h / 2);
        to.scale(img.flipH ? -1 : 1, 1);
        to.rotate((img.rotation * Math.PI) / 180);
        to.drawImage(picture, -tw / 2, -th / 2, tw, th);
        to.restore();
      };
      place(ctx, img.ink ? oneInk(crop, img.ink) : crop);
      if (img.ink && spec.reveal?.length) {
        const layer = new OffscreenCanvas(spec.widthPx, spec.heightPx);
        const top = layer.getContext('2d')!;
        drawPaths(top, spec.reveal);
        // Clipping would keep the lines outside the photo, so the photo is laid over them from a layer of its own.
        const colours = new OffscreenCanvas(spec.widthPx, spec.heightPx);
        place(colours.getContext('2d')!, crop);
        top.globalCompositeOperation = 'source-in';
        top.drawImage(colours, 0, 0);
        ctx.drawImage(layer, 0, 0);
      }
      crop.close();
    }
  } finally {
    for (const b of decoded.values()) b.close();
  }

  if (spec.moved?.length) {
    const photos = new OffscreenCanvas(spec.widthPx, spec.heightPx);
    const from = photos.getContext('2d')!;
    // Only the photos: where a piece reaches past them, what was there stays.
    from.beginPath();
    for (const { clip } of spec.images) from.rect(clip.x, clip.y, clip.w, clip.h);
    from.clip();
    from.drawImage(ctx.canvas, 0, 0);
    for (const p of spec.moved) {
      ctx.save();
      ctx.scale(p.scale, p.scale);
      ctx.clip(new Path2D(p.d));
      ctx.globalAlpha = p.opacity ?? 1;
      ctx.transform(...p.move);
      ctx.scale(1 / p.scale, 1 / p.scale);
      ctx.drawImage(photos, 0, 0);
      ctx.restore();
    }
  }

  drawGraphics(ctx, spec);
  drawPaths(ctx, spec.paths ?? []);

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

  for (const r of spec.runs ?? []) {
    ctx.save();
    ctx.font = r.font;
    ctx.fillStyle = r.color;
    ctx.translate(r.x, r.y);
    ctx.rotate(r.angle);
    ctx.fillText(r.text, 0, 0);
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

/** The photo in one ink: its light and dark from that ink to white. */
function oneInk(photo: ImageBitmap, ink: [number, number, number]): OffscreenCanvas {
  const canvas = new OffscreenCanvas(photo.width, photo.height);
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(photo, 0, 0);
  const px = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = px.data;
  for (let i = 0; i < d.length; i += 4) {
    const light = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
    for (let c = 0; c < 3; c++) d[i + c] = ink[c] + (255 - ink[c]) * light;
  }
  ctx.putImageData(px, 0, 0);
  return canvas;
}

function drawPaths(ctx: OffscreenCanvasRenderingContext2D, paths: PathOp[]) {
  for (const { over, ...p } of paths) {
    if (over?.length) {
      const all = [{ ...p, opacity: 1 }, ...over.map((o) => ({ ...o, scale: p.scale }))];
      if ((p.opacity ?? 1) >= 1) drawPaths(ctx, all);
      else {
        const layer = new OffscreenCanvas(ctx.canvas.width, ctx.canvas.height);
        drawPaths(layer.getContext('2d')!, all);
        ctx.save();
        ctx.globalAlpha = p.opacity!;
        ctx.drawImage(layer, 0, 0);
        ctx.restore();
      }
      continue;
    }
    const path = new Path2D(p.d);
    ctx.save();
    ctx.scale(p.scale, p.scale);
    if (p.blend) ctx.globalCompositeOperation = p.blend;
    ctx.globalAlpha = p.opacity ?? 1;
    if (p.fill) {
      ctx.fillStyle = p.fill;
      ctx.fill(path);
    }
    if (p.stroke) {
      ctx.strokeStyle = p.stroke;
      ctx.lineWidth = p.widthMm;
      ctx.lineCap = p.cap;
      ctx.lineJoin = 'round';
      ctx.setLineDash(p.dash ?? []);
      ctx.stroke(path);
    }
    ctx.restore();
  }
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
