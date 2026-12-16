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
import { exportFolderName, uniqueName } from '../../src/files/fsAccess';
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

describe('PdfWriter composed sheets and PDF/X-4', () => {
  it('places several page images with clipping, marks, a label mask and PDF/X metadata', async () => {
    const chunks: Uint8Array[] = [];
    const w = new PdfWriter(async (c) => void chunks.push(c), { pdfx: 'x4' });
    await w.begin();
    const img = new Uint8Array(jpeg.encode({ data: Buffer.alloc(20 * 20 * 4, 120), width: 20, height: 20 }, 80).data);
    await w.addComposed({
      mediaW: 1190.55,
      mediaH: 841.89,
      images: [
        { jpeg: img, widthPx: 20, heightPx: 20, place: { x: 10, y: 10, w: 400, h: 560 }, clip: { x: 18, y: 18, w: 392, h: 552 }, rotate180: false },
        { jpeg: img, widthPx: 20, heightPx: 20, place: { x: 410, y: 10, w: 400, h: 560 }, clip: { x: 410, y: 18, w: 392, h: 552 }, rotate180: true },
      ],
      lines: [{ x1: 0, y1: 0, x2: 10, y2: 10, width: 0.25, dash: [3, 2] }],
      masks: [{ bits: new Uint8Array(2 * 4), widthPx: 16, heightPx: 4, place: { x: 5, y: 5, w: 40, h: 10 } }],
    });
    await w.end('Zine');
    const doc = await PDFDocument.load(Buffer.concat(chunks));
    expect(doc.getPageCount()).toBe(1);
    const intents = doc.catalog.lookup(PDFName.of('OutputIntents'), PDFArray);
    expect(intents.size()).toBe(1);
    expect(doc.catalog.has(PDFName.of('Metadata'))).toBe(true);
    const text = Buffer.concat(chunks).toString('latin1');
    expect(text).toContain('/GTS_PDFXVersion (PDF/X-4)');
    expect(text).toContain('<pdfxid:GTS_PDFXVersion>PDF/X-4</pdfxid:GTS_PDFXVersion>');
    expect(text).toMatch(/\/ID \[<[0-9A-F]{32}> <[0-9A-F]{32}>\]/);
    expect(text).toContain('re W n');
    expect(text).toContain('/ImageMask true');
  });
});

describe('export folders', () => {
  it('names a new folder after the album, the kind of export and the time', () => {
    const when = new Date(2026, 11, 16, 9, 5);
    expect(exportFolderName('My album', 'Printed sheets', when)).toBe('My album - Printed sheets - 2026-12-16 0905');
    // Characters a Mac or Windows folder name cannot hold, and leading dots (hidden folders), are removed.
    expect(exportFolderName('.Trip: Rome/Naples', 'JPEG', when)).toBe('Trip- Rome-Naples - JPEG - 2026-12-16 0905');
    expect(exportFolderName('  ', 'Proof', when)).toBe('Album - Proof - 2026-12-16 0905');
  });

  it('never reuses a folder from an earlier export', async () => {
    const taken = new Set(['A', 'A (2)']);
    expect(await uniqueName('A', async (n) => taken.has(n))).toBe('A (3)');
    expect(await uniqueName('B', async (n) => taken.has(n))).toBe('B');
  });
});
