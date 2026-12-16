import * as UTIFNS from 'utif2';

// utif2 is CommonJS: depending on the bundler the API is the namespace or its default export.
const UTIF = ((UTIFNS as unknown as { default?: typeof UTIFNS }).default ?? UTIFNS) as typeof UTIFNS;

/** Shared browser-side helpers for e2e tests. */

/**
 * Replaces the folder pickers with folders inside the Origin Private File
 * System, so tests can "link an SSD folder" without a native dialog.
 * The app keeps linked folders in IndexedDB: Chrome 153 (Playwright 1.63)
 * kills the whole browser when it reads such an OPFS handle back, so keep
 * Playwright at 1.66 or later (Chrome 160 is fine).
 */
export const pickerMockScript = `
  (() => {
    window.__name = window.__name || ((f) => f); // helper some TS transpilers inject into evaluated functions
    async function dir(path) {
      let d = await navigator.storage.getDirectory();
      for (const p of path.split('/').filter(Boolean)) d = await d.getDirectoryHandle(p, { create: true });
      return d;
    }
    window.__pickerMap = { photos: 'ssd/Album', developed: 'ssd/Developed', export: 'export' };
    window.showDirectoryPicker = async (opts = {}) => dir(window.__pickerMap[opts.id] || 'ssd/Album');
    window.showSaveFilePicker = async (opts = {}) => (await dir('export')).getFileHandle(opts.suggestedName || 'out.bin', { create: true });
  })();
`;

/** A small TIFF (RGB, uncompressed) as base64, built in Node. */
export function tiffBase64(w: number, h: number): string {
  const rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      rgba[i] = (x * 255) / w;
      rgba[i + 1] = (y * 255) / h;
      rgba[i + 2] = 160;
      rgba[i + 3] = 255;
    }
  const buf = UTIF.encodeImage(rgba, w, h);
  return Buffer.from(buf).toString('base64');
}

/**
 * Runs in the page: writes test photos into OPFS "ssd/Album".
 * - land.jpg 3000x2000 with a 2x2 px checkerboard block at the centre (detail only in the high-res)
 * - port.jpg 2000x3000, red/blue halves
 * - scan.tif from base64
 * - raw.NEF: fake RAW (TIFF header + embedded 2400x1600 JPEG)
 */
export async function writeFixtures(tiffB64: string): Promise<void> {
  const root = await navigator.storage.getDirectory();
  const ssd = await root.getDirectoryHandle('ssd', { create: true });
  const album = await ssd.getDirectoryHandle('Album', { create: true });
  const sub = await album.getDirectoryHandle('Day 2', { create: true });
  const write = async (d: FileSystemDirectoryHandle, name: string, data: Blob) => {
    const fh = await d.getFileHandle(name, { create: true });
    const w = await fh.createWritable();
    await w.write(data);
    await w.close();
  };
  const jpeg = async (w: number, h: number, draw: (c: OffscreenCanvasRenderingContext2D) => void) => {
    const c = new OffscreenCanvas(w, h);
    const ctx = c.getContext('2d')!;
    draw(ctx);
    return c.convertToBlob({ type: 'image/jpeg', quality: 0.95 });
  };
  const land = await jpeg(3000, 2000, (c) => {
    const g = c.createLinearGradient(0, 0, 3000, 0);
    g.addColorStop(0, '#2a6f97');
    g.addColorStop(1, '#f4a259');
    c.fillStyle = g;
    c.fillRect(0, 0, 3000, 2000);
    // fine checkerboard in the middle: 200x200 px area of 2x2 squares
    for (let y = 900; y < 1100; y += 2) for (let x = 1400; x < 1600; x += 2) {
      c.fillStyle = ((x + y) / 2) % 2 ? '#000' : '#fff';
      c.fillRect(x, y, 2, 2);
    }
  });
  await write(album, 'land.jpg', land);
  await write(sub, 'port.jpg', await jpeg(2000, 3000, (c) => {
    c.fillStyle = '#c0392b';
    c.fillRect(0, 0, 2000, 1500);
    c.fillStyle = '#2e86de';
    c.fillRect(0, 1500, 2000, 1500);
  }));
  const bin = atob(tiffB64);
  const tiff = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) tiff[i] = bin.charCodeAt(i);
  await write(album, 'scan.tif', new Blob([tiff]));
  const preview = await jpeg(2400, 1600, (c) => {
    c.fillStyle = '#27ae60';
    c.fillRect(0, 0, 2400, 1600);
    c.fillStyle = '#f1c40f';
    c.fillRect(0, 0, 1200, 800);
  });
  const pv = new Uint8Array(await preview.arrayBuffer());
  const header = new Uint8Array([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0, 0, 0, 0, 0, 0]);
  const junk = new Uint8Array(5000).map((_, i) => (i * 7) & 0xff);
  await write(album, 'raw.NEF', new Blob([header, junk, pv, junk]));
}
