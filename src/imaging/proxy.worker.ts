import type { PhotoKind } from '../model/types';
import { decodeFile, encodeJpeg, readMeta, resizeBitmap, type Meta } from './decode';
import { fingerprint } from '../files/fingerprint';

export interface ProxyRequest {
  file: File;
  kind: PhotoKind;
  proxyLongEdge: number;
  thumbLongEdge: number;
  /** Skip the fingerprint when it is already known. */
  knownFingerprint?: string;
}

export interface ProxyResult {
  proxy: Blob;
  thumb: Blob;
  width: number;
  height: number;
  proxyWidth: number;
  proxyHeight: number;
  meta: Meta;
  fingerprint: string;
  fromPreview: boolean;
}

self.onmessage = async (e: MessageEvent<{ id: number; req: ProxyRequest }>) => {
  const { id, req } = e.data;
  try {
    const result = await makeProxy(req);
    self.postMessage({ id, ok: true, result });
  } catch (err) {
    self.postMessage({ id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};

async function makeProxy(req: ProxyRequest): Promise<ProxyResult> {
  const [meta, fp] = await Promise.all([readMeta(req.file, req.kind), req.knownFingerprint ?? fingerprint(req.file)]);
  const decoded = await decodeFile(req.file, req.kind, meta.orientation);
  const full = decoded.bitmap;
  const width = full.width;
  const height = full.height;
  const proxyBmp = await resizeBitmap(full, req.proxyLongEdge);
  full.close();
  const proxy = await encodeJpeg(proxyBmp, 0.82);
  const thumbBmp = await resizeBitmap(proxyBmp, req.thumbLongEdge);
  const thumb = await encodeJpeg(thumbBmp, 0.75);
  const result: ProxyResult = {
    proxy,
    thumb,
    width,
    height,
    proxyWidth: proxyBmp.width,
    proxyHeight: proxyBmp.height,
    meta: { ...meta, colorProfile: decoded.colorProfile ?? meta.colorProfile },
    fingerprint: fp,
    fromPreview: decoded.fromPreview,
  };
  proxyBmp.close();
  thumbBmp.close();
  return result;
}
