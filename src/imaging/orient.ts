/** Applies an EXIF orientation (1..8) to a bitmap, returning a new upright bitmap. */
export async function orientBitmap(src: ImageBitmap, orientation: number): Promise<ImageBitmap> {
  if (!orientation || orientation === 1) return src;
  const swap = orientation >= 5;
  const w = swap ? src.height : src.width;
  const h = swap ? src.width : src.height;
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d')!;
  const W = src.width;
  const H = src.height;
  switch (orientation) {
    case 2: ctx.setTransform(-1, 0, 0, 1, W, 0); break;
    case 3: ctx.setTransform(-1, 0, 0, -1, W, H); break;
    case 4: ctx.setTransform(1, 0, 0, -1, 0, H); break;
    case 5: ctx.setTransform(0, 1, 1, 0, 0, 0); break;
    case 6: ctx.setTransform(0, 1, -1, 0, H, 0); break;
    case 7: ctx.setTransform(0, -1, -1, 0, H, W); break;
    case 8: ctx.setTransform(0, -1, 1, 0, 0, W); break;
  }
  ctx.drawImage(src, 0, 0);
  src.close();
  return createImageBitmap(canvas);
}
