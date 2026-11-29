import { describe, expect, it } from 'vitest';
import jpeg from 'jpeg-js';
import { PDFArray, PDFDocument, PDFName, PDFNumber } from 'pdf-lib';
import { PdfWriter } from '../../src/export/pdfWriter';
import { buildManifest, manifestCsv } from '../../src/export/manifest';
import { preflight } from '../../src/export/preflight';
import { autofill } from '../../src/model/autofill';
import { createProject, placePhoto } from '../../src/model/ops';
import { makeFormat, presetById } from '../../src/model/formats';
import { wrapText } from '../../src/model/text';
import type { Photo } from '../../src/model/types';

const photo = (id: string, w: number, h: number, extra: Partial<Photo> = {}): Photo => ({
  id,
  projectId: 'p',
  fileName: `${id}.jpg`,
  stem: id,
  original: { folderId: 'f', relativePath: `trip/${id}.jpg`, fileName: `${id}.jpg`, size: 1, lastModified: 1, fingerprint: 'x', kind: 'jpeg', width: w, height: h },
  developed: null,
  printSource: 'original',
  width: w,
  height: h,
  orientation: 1,
  captureDate: null,
  camera: null,
  colorProfile: null,
  proxyWidth: 100,
  proxyHeight: 100,
  rating: 0,
  importedAt: 0,
  ...extra,
});

describe('PdfWriter', () => {
  it('writes a valid multi-page PDF with trim and bleed boxes', async () => {
    const chunks: Uint8Array[] = [];
    const w = new PdfWriter(async (c) => void chunks.push(c));
    await w.begin();
    const img = new Uint8Array(jpeg.encode({ data: Buffer.alloc(40 * 20 * 4, 200), width: 40, height: 20 }, 80).data);
    for (let i = 0; i < 3; i++) await w.addPage({ jpeg: img, widthPx: 40, heightPx: 20, mediaW: 600, mediaH: 300, trim: { x: 8.5, y: 8.5, w: 583, h: 283 } });
    await w.end('Viaggio in Islanda: è bello');
    const bytes = Buffer.concat(chunks);
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(3);
    const page = doc.getPage(1);
    expect(page.getWidth()).toBe(600);
    const trim = page.node.lookup(PDFName.of('TrimBox'), PDFArray).asArray().map((n) => (n as PDFNumber).asNumber());
    expect(trim).toEqual([8.5, 8.5, 591.5, 291.5]);
    expect(doc.getTitle()).toBe('Viaggio in Islanda: è bello');
  });
});

describe('manifest and preflight', () => {
  const project = createProject('Trip', makeFormat(presetById('sq-30')!, 'spreads'), 2);
  const photos = { a: photo('a', 3000, 2000), b: photo('b', 800, 600, { printSource: 'embedded-preview' }) };
  const s = project.sheets[0];
  placePhoto(project, { sheetId: s.id, regionId: s.regions[0].id, frameId: s.regions[0].frames[0].id }, 'a');
  placePhoto(project, { sheetId: s.id, regionId: s.regions[1].id, frameId: s.regions[1].frames[0].id }, 'b');

  it('lists frames with high-res path and pixel crop', () => {
    const m = buildManifest(project, photos, { f: 'SSD Photos' });
    const f = m.sheets[0].regions[0].frames[0];
    expect(f.highResPath).toBe('trip/a.jpg');
    expect(f.highResFolder).toBe('SSD Photos');
    // square frame on a 3:2 image: crop is the central 2000x2000
    expect(f.cropPx).toEqual({ x: 500, y: 0, width: 2000, height: 2000 });
    expect(manifestCsv(m).split('\n')[1]).toContain('trip/a.jpg');
  });

  it('flags low resolution and RAW previews', () => {
    const issues = preflight(project, photos, { a: 'linked', b: 'linked' });
    expect(issues.some((i) => i.severity === 'error' && i.message.includes('b.jpg prints at only'))).toBe(true);
    expect(issues.some((i) => i.message.includes('embedded camera preview'))).toBe(true);
    expect(issues.some((i) => i.message.includes('empty frames'))).toBe(true);
  });
});

describe('autofill', () => {
  it('places photos in order and matches orientation', () => {
    const project = createProject('Auto', makeFormat(presetById('ls-a4')!, 'single'), 1);
    const list = [photo('p1', 2000, 3000), photo('l1', 3000, 2000), photo('p2', 2000, 3000), photo('l2', 3000, 2000), photo('l3', 3000, 2000)];
    const n = autofill(project, list, { startSheet: 0, perPage: 2, createPages: true, tone: 'colour' });
    expect(n).toBe(5);
    expect(project.sheets.length).toBe(3);
    const ids = project.sheets.flatMap((s) => s.regions.flatMap((r) => r.frames.map((f) => f.placement?.photoId)));
    expect(new Set(ids.filter(Boolean)).size).toBe(5);
  });
});

describe('wrapText', () => {
  it('wraps on spaces and keeps explicit line breaks', () => {
    const measure = (s: string) => s.length;
    expect(wrapText('one two three four', 9, measure)).toEqual(['one two', 'three', 'four']);
    expect(wrapText('a\nb', 10, measure)).toEqual(['a', 'b']);
  });
});
