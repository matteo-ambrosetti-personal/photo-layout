import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber } from 'pdf-lib';
import { pickerMockScript, tiffBase64, writeFixtures } from './fixtures';

const hasPdftoppm = (() => {
  try {
    execFileSync('pdftoppm', ['-v'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

async function readExport(page: Page, name: string): Promise<Buffer> {
  const b64 = await page.evaluate(async (n) => {
    const root = await navigator.storage.getDirectory();
    const exp = await root.getDirectoryHandle('export');
    const bytes = new Uint8Array(await (await (await exp.getFileHandle(n)).getFile()).arrayBuffer());
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }, name);
  return Buffer.from(b64, 'base64');
}

async function exportKind(page: Page, title: string) {
  if (await page.locator('.toast').count()) await page.locator('.toast').click();
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByRole('radio', { name: title, exact: true }).check();
  await page.getByRole('button', { name: 'Choose folder and export' }).click();
  await expect(page.locator('.toast')).toContainText(/Exported|stopped|cannot/, { timeout: 90_000 });
  const msg = await page.locator('.toast').textContent();
  expect(msg).toContain('Exported');
}

/** Average RGB of a small square in a PPM rendered by pdftoppm. */
function ppmSample(ppm: Buffer, fx: number, fy: number): [number, number, number] {
  const header = ppm.toString('latin1', 0, 64).split(/\s+/);
  const w = Number(header[1]);
  const h = Number(header[2]);
  const offset = ppm.indexOf('255', 0, 'latin1') + 4;
  const cx = Math.round(fx * w);
  const cy = Math.round(fy * h);
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let y = cy - 2; y <= cy + 2; y++)
    for (let x = cx - 2; x <= cx + 2; x++) {
      const i = offset + (y * w + x) * 3;
      r += ppm[i];
      g += ppm[i + 1];
      b += ppm[i + 2];
      n++;
    }
  return [r / n, g / n, b / n];
}

test('saddle-stitched booklet: printed sheets, pages, dummy and templates', async ({ page }) => {
  await page.addInitScript(pickerMockScript);
  await page.goto('/');
  await page.evaluate(writeFixtures, tiffBase64(1200, 800));
  // Wizard: custom 140 × 200 mm pages, saddle stitch on office paper, 8 pages
  await page.getByRole('button', { name: 'New album' }).first().click();
  await page.getByRole('button', { name: 'Custom size' }).click();
  await page.getByLabel('Width (mm)').fill('140');
  await page.getByLabel('Width (mm)').blur();
  await page.getByLabel('Height (mm)').fill('200');
  await page.getByLabel('Height (mm)').blur();
  await page.getByLabel('How will it be made?').selectOption('saddle');
  await page.getByLabel('Paper stock').selectOption('office-80');
  await page.getByLabel('Pages', { exact: true }).fill('8');
  await page.getByLabel('Pages', { exact: true }).blur();
  await page.getByRole('button', { name: 'Create album' }).click();
  await expect(page.getByText('Page 1').first()).toBeVisible();
  await expect(page.locator('.strip-item')).toHaveCount(5);

  // A3 sheets
  await page.getByRole('button', { name: /Saddle stitch/ }).click();
  await page.getByRole('tab', { name: 'Printing' }).click();
  await page.getByLabel('Sheet size').selectOption('A3');
  await expect(page.locator('.imposition-preview svg')).toHaveCount(2);
  await expect(page.getByText(/2 × A3 both sides/)).toBeVisible();
  await page.locator('.dialog footer').getByRole('button', { name: 'Apply' }).click();

  // Photos: autofill puts one photo on page 1 and the rest on page 2
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: /Link a folder/ }).click();
  await expect(page.locator('.thumb')).toHaveCount(4);
  await page.keyboard.press('Escape');
  await page.locator('.toast').click();
  await page.getByRole('button', { name: 'Autofill' }).click();
  await page.getByRole('radio', { name: 'All unused' }).click();
  await page.getByRole('radio', { name: 'First page' }).click();
  await page.getByRole('button', { name: /Place 4 photo/ }).click();

  // Printed sheets
  await exportKind(page, 'Printed sheets PDF');
  const sheets = await readExport(page, 'My album-sheets.pdf');
  const doc = await PDFDocument.load(sheets);
  expect(doc.getPageCount()).toBe(4); // 2 sheets × 2 sides
  const p0 = doc.getPage(0);
  expect(Math.round((p0.getWidth() * 25.4) / 72)).toBe(420);
  expect(Math.round((p0.getHeight() * 25.4) / 72)).toBe(297);
  const xobj = (p0.node.Resources()!.lookup(PDFName.of('XObject'), PDFDict) as PDFDict).keys().map((k) => k.asString());
  expect(xobj.filter((k) => k.startsWith('/Im'))).toHaveLength(2); // pages 8 and 1
  expect(xobj.filter((k) => k.startsWith('/Mk'))).toHaveLength(1); // sheet label
  expect(doc.catalog.has(PDFName.of('OutputIntents'))).toBe(true);
  const instructions = (await readExport(page, 'PRINT-INSTRUCTIONS.txt')).toString('utf8');
  expect(instructions).toContain('flip on the SHORT edge');
  expect(instructions).toContain('Number of sheets: 2');
  const guide = (await readExport(page, 'assembly-guide.html')).toString('utf8');
  expect(guide).toContain('Nest the sheets');

  if (hasPdftoppm) {
    const dir = mkdtempSync(join(tmpdir(), 'album-'));
    writeFileSync(join(dir, 'sheets.pdf'), sheets);
    execFileSync('pdftoppm', ['-r', '20', '-f', '1', '-l', '2', join(dir, 'sheets.pdf'), join(dir, 'p')]);
    const files = readdirSync(dir).filter((f) => f.endsWith('.ppm')).sort();
    const front = readFileSync(join(dir, files[0]));
    const back = readFileSync(join(dir, files[1]));
    const white = (c: number[]) => c.every((v) => v > 240);
    // Sheet 1 front = [page 8 | page 1]; back = [page 2 | page 7]
    expect(white(ppmSample(front, 0.33, 0.5)), 'page 8 is blank').toBe(true);
    expect(white(ppmSample(front, 0.67, 0.5)), 'page 1 has the photo').toBe(false);
    expect(white(ppmSample(back, 0.33, 0.5)), 'page 2 has photos').toBe(false);
    expect(white(ppmSample(back, 0.67, 0.5)), 'page 7 is blank').toBe(true);
  }

  // Pages PDF for an online printer
  await exportKind(page, 'Pages PDF');
  const pages = await PDFDocument.load(await readExport(page, 'My album-pages.pdf'));
  expect(pages.getPageCount()).toBe(8);
  const pg = pages.getPage(0);
  expect(Math.round((pg.getWidth() * 25.4) / 72)).toBe(146);
  const trim = pg.node.lookup(PDFName.of('TrimBox'), PDFArray).asArray().map((n) => (n as PDFNumber).asNumber());
  expect(Math.round(((trim[2] - trim[0]) * 25.4) / 72)).toBe(140);

  // Folding dummy and templates
  await exportKind(page, 'Folding dummy');
  expect((await PDFDocument.load(await readExport(page, 'My album-dummy.pdf'))).getPageCount()).toBe(4);
  await exportKind(page, 'Templates and duplex test');
  expect((await PDFDocument.load(await readExport(page, 'My album-templates.pdf'))).getPageCount()).toBe(3);
});

test('one-sided paper with Japanese fold prints one side only', async ({ page }) => {
  await page.addInitScript(pickerMockScript);
  await page.goto('/');
  await page.getByRole('button', { name: 'New album' }).first().click();
  await page.getByRole('button', { name: 'Custom size' }).click();
  await page.getByLabel('Width (mm)').fill('120');
  await page.getByLabel('Width (mm)').blur();
  await page.getByLabel('Height (mm)').fill('170');
  await page.getByLabel('Height (mm)').blur();
  await page.getByLabel('How will it be made?').selectOption('japanese-fold');
  await page.getByLabel('Paper stock').selectOption('lustre-260');
  await page.getByLabel('Pages', { exact: true }).fill('6');
  await page.getByLabel('Pages', { exact: true }).blur();
  await page.getByRole('button', { name: 'Create album' }).click();
  await page.getByRole('button', { name: /Japanese fold/ }).click();
  await page.getByRole('tab', { name: 'Printing' }).click();
  await page.getByLabel('Sheet size').selectOption('A4');
  await expect(page.locator('.imposition-preview svg')).toHaveCount(1); // front only
  await expect(page.getByText(/one side/).first()).toBeVisible();
  await page.locator('.dialog footer').getByRole('button', { name: 'Apply' }).click();
  await exportKind(page, 'Printed sheets PDF');
  const doc = await PDFDocument.load(await readExport(page, 'My album-sheets.pdf'));
  expect(doc.getPageCount()).toBe(3); // three folded leaves, fronts only
});

test('CMYK: load a printer profile, soft proof and export a CMYK PDF', async ({ page }) => {
  await page.addInitScript(pickerMockScript);
  await page.goto('/');
  await page.evaluate(writeFixtures, tiffBase64(1200, 800));
  await page.getByRole('button', { name: 'New album' }).first().click();
  await page.getByRole('button', { name: 'Custom size' }).click();
  await page.getByLabel('Width (mm)').fill('140');
  await page.getByLabel('Width (mm)').blur();
  await page.getByLabel('Height (mm)').fill('200');
  await page.getByLabel('Height (mm)').blur();
  await page.getByLabel('How will it be made?').selectOption('stab');
  await page.getByLabel('Pages', { exact: true }).fill('4');
  await page.getByLabel('Pages', { exact: true }).blur();
  await page.getByRole('button', { name: 'Create album' }).click();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('button', { name: /Link a folder/ }).click();
  await expect(page.locator('.thumb')).toHaveCount(4);
  await page.keyboard.press('Escape');
  // put port.jpg (red top / blue bottom) on page 1
  await page.locator('.thumb[data-photo="port.jpg"]').dblclick();
  await page.getByRole('button', { name: /Japanese stab/ }).click();
  await page.getByRole('tab', { name: 'Colour' }).click();
  await page.getByRole('radio', { name: 'CMYK (printer profile)' }).click();
  await page.getByLabel('CMYK profile file').setInputFiles('tests/fixtures/test-cmyk.icc');
  await expect(page.getByText('Album Studio test CMYK (synthetic)', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Printing' }).click();
  await page.getByLabel('Sheet size').selectOption('A3');
  await page.locator('.dialog footer').getByRole('button', { name: 'Apply' }).click();

  // soft proof swaps the displayed image for a converted one
  const img = page.locator('.canvas-stage .frame img').first();
  const before = await img.getAttribute('src');
  await page.getByRole('button', { name: 'CMYK proof' }).click();
  await expect.poll(async () => (await img.getAttribute('src')) !== before, { timeout: 20_000 }).toBe(true);

  await exportKind(page, 'Pages PDF');
  const bytes = await readExport(page, 'My album-pages.pdf');
  const text = bytes.toString('latin1');
  expect(text).toContain('/N 4 /Alternate /DeviceCMYK');
  expect(text).toContain('/GTS_PDFXVersion (PDF/X-4)');
  expect((await PDFDocument.load(bytes)).getPageCount()).toBe(4);
  if (hasPdftoppm) {
    const dir = mkdtempSync(join(tmpdir(), 'cmyk-'));
    writeFileSync(join(dir, 'p.pdf'), bytes);
    execFileSync('pdftoppm', ['-r', '20', '-f', '1', '-l', '1', join(dir, 'p.pdf'), join(dir, 'p')]);
    const ppm = readFileSync(join(dir, readdirSync(dir).find((f) => f.endsWith('.ppm'))!));
    const [r1, g1, b1] = ppmSample(ppm, 0.55, 0.3); // red half of the photo
    const [r2, , b2] = ppmSample(ppm, 0.55, 0.7); // blue half
    expect(r1).toBeGreaterThan(g1 + 60);
    expect(r1).toBeGreaterThan(b1 + 60);
    expect(b2).toBeGreaterThan(r2 + 60);
  }
});
