import lcmsWasmUrl from 'lcms-wasm/dist/lcms.wasm?url';
import { softProofRgba } from './transform';

export interface SoftProofRequest {
  image: Blob;
  profileId: string;
  profile: Uint8Array;
  intent: 'relative' | 'perceptual';
}

self.onmessage = async (e: MessageEvent<{ id: number; req: SoftProofRequest }>) => {
  const { id, req } = e.data;
  try {
    const bmp = await createImageBitmap(req.image);
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bmp, 0, 0);
    const img = ctx.getImageData(0, 0, bmp.width, bmp.height);
    await softProofRgba(img.data, req.profileId, req.profile, req.intent, new URL(lcmsWasmUrl, import.meta.url).href);
    ctx.putImageData(img, 0, 0);
    const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.88 });
    self.postMessage({ id, ok: true, result: blob });
  } catch (err) {
    self.postMessage({ id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
