import { expect, test, type Locator, type Page } from '@playwright/test';
import { PDFDocument, PDFName, PDFArray, PDFNumber } from 'pdf-lib';
import { pickerMockScript, tiffBase64, writeFixtures } from './fixtures';
import { goStep, importAndPickAll, openExport, exportOptions } from './steps';
import { exportFolders, readExported, readLatestExport } from './exported';

async function dragTo(page: Page, src: Locator, dst: Locator) {
  const a = (await src.boundingBox())!;
  const d = (await dst.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2 + 10, { steps: 3 });
  await page.mouse.move(d.x + d.width / 2, d.y + d.height / 2, { steps: 8 });
  await page.mouse.up();
  // dnd-kit swallows clicks for 50 ms after a drag ends (so the drop is not also a click): wait
  // that out, or the next click in the test can be lost on a slow machine.
  await page.waitForTimeout(120);
}

async function newAlbumWithPhotos(page: Page) {
  await page.addInitScript(pickerMockScript);
  await page.goto('/');
  await page.evaluate(writeFixtures, tiffBase64(1200, 800));
  await page.getByRole('button', { name: 'New album' }).first().click();
  await page.getByRole('button', { name: 'Create album' }).click();
  await expect(page).toHaveURL(/#\/p\/[^/]+\/photos$/);
  await importAndPickAll(page);
  await goStep(page, 'Layout');
  await expect(page.getByText('Pages 1-2').first()).toBeVisible();
  await expect(page.locator('.thumb')).toHaveCount(4);
}

async function waitForExportToast(page: Page) {
  await expect(page.locator('.toast')).toContainText(/Exported|cannot|stopped/, { timeout: 90_000 });
  return page.locator('.toast').textContent();
}

test('imports photos as small proxies linked to the originals', async ({ page }) => {
  await newAlbumWithPhotos(page);
  const titles = await page.locator('.thumb').evaluateAll((els) => els.map((e) => e.getAttribute('title') ?? ''));
  expect(titles.some((t) => t.startsWith('land.jpg') && t.includes('3000 × 2000'))).toBe(true);
  expect(titles.some((t) => t.startsWith('scan.tif') && t.includes('1200 × 800'))).toBe(true);
  expect(titles.some((t) => t.startsWith('raw.NEF') && t.includes('embedded preview'))).toBe(true);
  // Proxies are small: long edge 1600 px at most.
  const sizes = await page.evaluate(async () => {
    const req = indexedDB.open('album-studio');
    const db: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
    const rows: { key: string; blob: Blob }[] = await new Promise((r) => {
      const q = db.transaction('blobs').objectStore('blobs').getAll();
      q.onsuccess = () => r(q.result);
    });
    return Promise.all(rows.filter((x) => x.key.endsWith(':proxy')).map(async (x) => {
      const b = await createImageBitmap(x.blob);
      return { bytes: x.blob.size, long: Math.max(b.width, b.height) };
    }));
  });
  expect(sizes).toHaveLength(4);
  for (const s of sizes) {
    expect(s.long).toBeLessThanOrEqual(1600);
    expect(s.bytes).toBeLessThan(400_000);
  }
  await expect(page.getByRole('button', { name: /All linked/ })).toBeVisible();
});

test('drag, crop, B&W and export high-res JPEG + PDF', async ({ page }) => {
  await newAlbumWithPhotos(page);
  const thumbs = page.locator('.thumb');
  const frames = page.locator('.canvas-stage .frame');
  await dragTo(page, thumbs.filter({ hasText: '' }).nth(0), frames.nth(0));
  await expect(frames.nth(0).locator('img')).toHaveCount(1);
  await dragTo(page, page.locator('.thumb[data-photo="raw.NEF"]'), frames.nth(1));
  await expect(frames.nth(1).locator('img')).toHaveCount(1);

  // Zoom the left photo 3x (the fine checkerboard sits at its centre) and make the right one B&W.
  await frames.nth(0).click();
  await page.getByLabel('Zoom').fill('3');
  await frames.nth(1).click();
  await page.getByRole('radio', { name: 'B&W', exact: true }).click();
  await expect(frames.nth(1).locator('img')).toHaveCSS('filter', 'grayscale(1)');

  // Undo / redo of the tone change
  await page.keyboard.press('Control+z');
  await expect(frames.nth(1).locator('img')).toHaveCSS('filter', 'none');
  await page.keyboard.press('Control+Shift+z');
  await expect(frames.nth(1).locator('img')).toHaveCSS('filter', 'grayscale(1)');

  // JPEG of the current spread
  await openExport(page, 'JPEG per page or spread');
  await exportOptions(page);
  await page.getByRole('radio', { name: 'Current', exact: true }).click();
  // The first export asks for the exports folder, after saying how to make one.
  await expect(page.getByRole('dialog').getByText('Chrome cannot save straight into Desktop')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Choose exports folder and export' }).click();
  expect(await waitForExportToast(page)).toContain('Exported 1 file');
  expect(await exportFolders(page)).toEqual([expect.stringMatching(/^My album - JPEG - \d{4}-\d{2}-\d{2} \d{4}$/)]);

  const jpg = (await readExported(page, 'spread-01_pages-001-002.jpg')).toString('base64');
  const check = await page.evaluate(async (b64) => {
    const f = new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]);
    const bmp = await createImageBitmap(f);
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bmp, 0, 0);
    const block = ctx.getImageData(Math.round(bmp.width * 0.25) - 20, Math.round(bmp.height / 2) - 20, 40, 40).data;
    let min = 255;
    let max = 0;
    for (let i = 0; i < block.length; i += 4) {
      min = Math.min(min, block[i]);
      max = Math.max(max, block[i]);
    }
    const grey = Array.from(ctx.getImageData(Math.round(bmp.width * 0.75), Math.round(bmp.height * 0.7), 1, 1).data);
    const head = new TextDecoder('latin1').decode(new Uint8Array(await f.slice(0, 200).arrayBuffer()));
    return { w: bmp.width, h: bmp.height, min, max, grey, icc: head.includes('ICC_PROFILE') };
  }, jpg);
  // 30x30 cm spread (600 x 300 mm) + 3 mm bleed at 300 dpi
  expect(check.w).toBe(Math.round((606 * 300) / 25.4));
  expect(check.h).toBe(Math.round((306 * 300) / 25.4));
  // The 2 px checkerboard only exists in the high-res original: proves the export did not use the proxy.
  expect(check.min).toBeLessThan(40);
  expect(check.max).toBeGreaterThan(215);
  // B&W photo is neutral grey
  expect(Math.abs(check.grey[0] - check.grey[1])).toBeLessThanOrEqual(2);
  expect(Math.abs(check.grey[1] - check.grey[2])).toBeLessThanOrEqual(2);
  expect(check.icc).toBe(true);

  // Print PDF of the first two spreads
  await page.locator('.toast').click();
  await expect(page.locator('.toast')).toHaveCount(0);
  await openExport(page, 'Spreads PDF');
  await exportOptions(page);
  await page.getByRole('radio', { name: 'Range', exact: true }).click();
  await page.getByLabel(/Sheets/).fill('1-2');
  // The folder is remembered: no question this time, and the export gets a folder of its own.
  await expect(page.getByRole('dialog').getByText(/In a new folder inside export/)).toBeVisible();
  await expect(page.getByRole('dialog').getByRole('list', { name: 'Files' })).toHaveText('My album.pdf');
  await page.getByRole('dialog').getByRole('button', { name: 'Export', exact: true }).click();
  expect(await waitForExportToast(page)).toContain('Exported 1 file');
  expect(await exportFolders(page)).toEqual([expect.stringMatching(/ - JPEG - /), expect.stringMatching(/^My album - Spreads PDF - /)]);
  const files = await readLatestExport(page);
  const pdfBytes = Buffer.from(files['My album.pdf'], 'base64');
  const pdf = await PDFDocument.load(pdfBytes);
  expect(pdf.getPageCount()).toBe(2);
  const p0 = pdf.getPage(0);
  const mm = (pt: number) => (pt * 25.4) / 72;
  expect(mm(p0.getWidth())).toBeCloseTo(606, 0);
  expect(mm(p0.getHeight())).toBeCloseTo(306, 0);
  const trim = p0.node.lookup(PDFName.of('TrimBox'), PDFArray).asArray().map((n) => (n as PDFNumber).asNumber());
  expect(mm(trim[0])).toBeCloseTo(3, 0);
  expect(mm(trim[2] - trim[0])).toBeCloseTo(600, 0);
});

test('detects a moved original and relinks it', async ({ page }) => {
  await newAlbumWithPhotos(page);
  // Move land.jpg into another folder on the "SSD".
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const album = await (await root.getDirectoryHandle('ssd')).getDirectoryHandle('Album');
    const moved = await album.getDirectoryHandle('Moved', { create: true });
    const src = await (await album.getFileHandle('land.jpg')).getFile();
    const w = await (await moved.getFileHandle('land.jpg', { create: true })).createWritable();
    await w.write(src);
    await w.close();
    await album.removeEntry('land.jpg');
  });
  await page.getByRole('button', { name: /All linked|Not checked/ }).click();
  await page.getByRole('button', { name: 'Check links' }).click();
  await expect(page.getByText('Missing: 1')).toBeVisible();
  await page.getByRole('button', { name: /Relink missing/ }).click();
  await expect(page.locator('.toast')).toContainText('1 relinked');
  await page.getByRole('button', { name: 'Check links' }).click();
  await expect(page.getByText('Linked: 4')).toBeVisible();
});

test('links a developed TIFF to a RAW and prints from it', async ({ page }) => {
  await newAlbumWithPhotos(page);
  await page.evaluate(async (b64) => {
    const root = await navigator.storage.getDirectory();
    const dev = await (await root.getDirectoryHandle('ssd')).getDirectoryHandle('Developed', { create: true });
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const w = await (await dev.getFileHandle('raw-Edit.tif', { create: true })).createWritable();
    await w.write(new Blob([bytes]));
    await w.close();
  }, tiffBase64(3000, 2000));
  await page.getByRole('button', { name: /All linked|Not checked/ }).click();
  await page.getByRole('button', { name: /Link developed versions/ }).click();
  await expect(page.locator('.toast')).toContainText('1 RAW photo(s) now print from developed files');
  await page.keyboard.press('Escape');
  const title = await page.locator('.thumb[data-photo="raw.NEF"]').getAttribute('title');
  expect(title).toContain('3000 × 2000');
  expect(title).not.toContain('embedded preview');
});

test('layouts, text, autofill, cover, reorder and archive round trip', async ({ page }) => {
  await newAlbumWithPhotos(page);
  // Autofill all unused photos from the first page
  await page.getByRole('button', { name: 'Autofill' }).click();
  await page.getByRole('radio', { name: /Picked, not placed/ }).click();
  await page.getByRole('button', { name: /Place 4 photo/ }).click();
  await expect(page.locator('.thumb .uses')).toHaveCount(4);

  // Panorama mode across the spread, then back
  await page.getByRole('button', { name: /Separate pages/ }).click();
  await expect(page.getByRole('button', { name: /One layout across spread/ })).toBeVisible();
  await page.getByRole('button', { name: /One layout across spread/ }).click();

  // Choose a 4-photo grid on the left page
  await page.getByRole('radio', { name: '4', exact: true }).click();
  await page.getByRole('button', { name: 'Grid of four' }).click();
  // left page now has 4 frames, the right page keeps 2 from the panorama round trip
  await expect(page.locator('.canvas-stage .frame')).toHaveCount(6);

  // Add a text box and edit it (always on the toolbar, no advanced tools needed)
  await page.getByRole('button', { name: 'Add text', exact: true }).click();
  await page.getByLabel('Text', { exact: true }).fill('Iceland 2026');
  await expect(page.locator('.canvas-stage .textbox')).toContainText('Iceland 2026');

  // Reorder: move the first spread two places to the right with the mouse
  const strip = page.locator('.strip-item');
  const sheetIds = () => page.locator('.strip-item .sheet').evaluateAll((els) => els.map((e) => e.getAttribute('data-sheet')));
  const before = await sheetIds();
  await dragTo(page, strip.nth(0), strip.nth(2));
  await expect.poll(sheetIds).toEqual([before[1], before[2], before[0], ...before.slice(3)]);

  // Add a cover
  await page.getByRole('button', { name: 'Add cover' }).click();
  await expect(page.getByText('Cover').first()).toBeVisible();

  // Archive round trip from the dashboard
  await page.getByRole('button', { name: 'All albums' }).click();
  await expect(page.locator('.project-card')).toHaveCount(1);
  await page.getByTitle('Duplicate (for example to try another format)').click();
  await expect(page.locator('.project-card')).toHaveCount(2);
  await page.locator('.project-card').filter({ hasText: '(copy)' }).click();
  await expect(page.locator('.thumb')).toHaveCount(4);
  await expect(page.locator('.strip-item')).toHaveCount(11);
});

test('albums saved by an older version still list and open', async ({ page }) => {
  await newAlbumWithPhotos(page);
  // Leave the editor first, or it saves the album again on the way out.
  await page.goto('/');
  await expect(page.locator('.project-card')).toHaveCount(1);
  // Strip what older versions did not save, as an album from before Print & bind looks.
  await page.evaluate(async () => {
    const req = indexedDB.open('album-studio');
    const db: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
    await new Promise<void>((r) => {
      const tx = db.transaction('projects', 'readwrite');
      const store = tx.objectStore('projects');
      const q = store.getAll();
      q.onsuccess = () => {
        for (const row of q.result) {
          delete row.data.production;
          row.data.schemaVersion = 1;
          store.put(row);
        }
      };
      tx.oncomplete = () => r();
    });
    db.close();
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.reload();
  await expect(page.locator('.project-card')).toHaveCount(1);
  await expect(page.locator('.project-card')).toContainText('pages');
  await page.locator('.project-card').getByRole('button', { name: 'Open' }).click();
  await expect(page.getByText('Pages 1-2').first()).toBeVisible();
  expect(errors).toEqual([]);
});
