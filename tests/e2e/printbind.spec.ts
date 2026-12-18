import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber } from 'pdf-lib';
import { pickerMockScript, tiffBase64, writeFixtures } from './fixtures';
import { chooseBook, goStep, importAndPickAll, openExport } from './steps';
import { clickExport, readExported, readLatestExport } from './exported';

const hasPdftoppm = (() => {
  try {
    execFileSync('pdftoppm', ['-v'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

async function exportKind(page: Page, title: string) {
  if (await page.locator('.toast').count()) await page.locator('.toast').click();
  await openExport(page, title);
  // The dialog says which files it makes: they are the ones written.
  const listed = await page.getByRole('dialog').getByRole('list', { name: 'Files' }).locator('li').allTextContents();
  await clickExport(page);
  await expect(page.locator('.toast')).toContainText(/Exported|stopped|cannot/, { timeout: 90_000 });
  const msg = await page.locator('.toast').textContent();
  expect(msg).toContain('Exported');
  expect(Object.keys(await readLatestExport(page)).sort()).toEqual(listed.sort());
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
  await page.getByRole('button', { name: 'New album' }).first().click();
  await page.getByRole('button', { name: 'Create album' }).click();
  await importAndPickAll(page);
  // Book: a booklet on A4 office paper, 8 pages. Two A5 pages fill the A4 sheet exactly: no bleed, no trimming.
  await chooseBook(page, { kind: 'Folded booklet', paperSize: 'A4', paper: 'Office paper', size: '14.8 × 21 cm', pages: 8 });
  await expect(page.locator('.book-summary')).toContainText('A5 · 14.8 × 21 cm · 8 pages');
  await expect(page.locator('.sheet-nav')).toContainText('Sheet 1 of 2, front and back');
  await expect(page.locator('.sheet-pair figure')).toHaveCount(2);
  await expect(page.locator('.stepper .step', { hasText: 'Book' })).toContainText('14.8 × 21 cm');
  await goStep(page, 'Layout');
  await expect(page.getByText('Page 1').first()).toBeVisible();
  await expect(page.locator('.strip-item')).toHaveCount(5);

  // Photos: autofill puts one photo on page 1 and the rest on page 2
  await goStep(page, 'Layout');
  await expect(page.locator('.thumb')).toHaveCount(4);
  await page.getByRole('button', { name: 'Autofill' }).click();
  await page.getByRole('radio', { name: /Picked, not placed/ }).click();
  await page.getByRole('radio', { name: 'First page' }).click();
  await page.getByRole('button', { name: /Place 4 photo/ }).click();

  // Printed sheets: the button says how to print them, as the instructions do
  await goStep(page, 'Print & make');
  await expect(page.locator('.export-card').first()).toContainText('flipping on the short edge');
  await exportKind(page, 'Printed sheets PDF');
  const sheets = await readExported(page, 'My album-sheets.pdf');
  // Printed sheets ask the print dialog for actual size, never "fit to page"
  expect(sheets.toString('latin1')).toContain('/ViewerPreferences << /PrintScaling /None >>');
  const doc = await PDFDocument.load(sheets);
  expect(doc.getPageCount()).toBe(4); // 2 sheets × 2 sides
  const p0 = doc.getPage(0);
  expect(Math.round((p0.getWidth() * 25.4) / 72)).toBe(297);
  expect(Math.round((p0.getHeight() * 25.4) / 72)).toBe(210);
  const xobj = (p0.node.Resources()!.lookup(PDFName.of('XObject'), PDFDict) as PDFDict).keys().map((k) => k.asString());
  expect(xobj.filter((k) => k.startsWith('/Im'))).toHaveLength(2); // pages 8 and 1
  expect(xobj.filter((k) => k.startsWith('/Mk'))).toHaveLength(0); // folded only: no marks to trim by
  expect(doc.catalog.has(PDFName.of('OutputIntents'))).toBe(true);
  const instructions = (await readExported(page, 'PRINT-INSTRUCTIONS.txt')).toString('utf8');
  expect(instructions).toContain('flip on the SHORT edge');
  expect(instructions).toContain('Number of sheets: 2');
  const guide = (await readExported(page, 'assembly-guide.html')).toString('utf8');
  expect(guide).toContain('Put the sheets inside each other');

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
  const pagesPdf = await readExported(page, 'My album-pages.pdf');
  expect(pagesPdf.toString('latin1')).not.toContain('/PrintScaling');
  const pages = await PDFDocument.load(pagesPdf);
  expect(pages.getPageCount()).toBe(8);
  const pg = pages.getPage(0);
  expect(Math.round((pg.getWidth() * 25.4) / 72)).toBe(148); // no bleed: the page is never trimmed
  const trim = pg.node.lookup(PDFName.of('TrimBox'), PDFArray).asArray().map((n) => (n as PDFNumber).asNumber());
  expect(Math.round(((trim[2] - trim[0]) * 25.4) / 72)).toBe(148);

  // Folding dummy and templates
  await exportKind(page, 'Folding dummy');
  expect((await PDFDocument.load(await readExported(page, 'My album-dummy.pdf'))).getPageCount()).toBe(4);
  await exportKind(page, 'Test sheets');
  expect((await PDFDocument.load(await readExported(page, 'My album-templates.pdf'))).getPageCount()).toBe(3);
});

test('one-sided paper with Japanese fold prints one side only', async ({ page }) => {
  await page.addInitScript(pickerMockScript);
  await page.goto('/');
  await page.getByRole('button', { name: 'New album' }).first().click();
  await page.getByRole('button', { name: 'Create album' }).click();
  await chooseBook(page, { kind: 'Photo paper, one side', option: 'Japanese fold', paperSize: 'A4', paper: 'Photo paper', orientation: 'Portrait', size: '10 × 15 cm', pages: 6 });
  await expect(page.locator('.sheet-nav')).toContainText('Sheet 1 of 3, one side');
  await expect(page.locator('.sheet-pair figure')).toHaveCount(1); // front only
  // Paper that prints on one side is offered only to books that need one side
  await page.locator('.kind-card', { hasText: 'Folded booklet' }).locator('.kind-main').click();
  await expect(page.getByRole('radio', { name: /^Photo paper/ })).toBeDisabled();
  await page.locator('.kind-card', { hasText: 'Photo paper, one side' }).locator('.kind-main').click();
  await page.getByRole('radio', { name: /^Photo paper/ }).click();
  // the booklet counted pages in fours (8); back to 6
  await expect(page.locator('.pages-count')).toHaveText('8 pages');
  await page.getByRole('button', { name: 'Fewer pages', exact: true }).click();
  await expect(page.locator('.pages-count')).toHaveText('6 pages');
  await expect(page.locator('.sheet-nav')).toContainText('Sheet 1 of 3, one side');
  await exportKind(page, 'Printed sheets PDF');
  const doc = await PDFDocument.load(await readExported(page, 'My album-sheets.pdf'));
  expect(doc.getPageCount()).toBe(3); // three folded leaves, fronts only
});

test('CMYK: load a printer profile, soft proof and export a CMYK PDF', async ({ page }) => {
  await page.addInitScript(pickerMockScript);
  await page.goto('/');
  await page.evaluate(writeFixtures, tiffBase64(1200, 800));
  await page.getByRole('button', { name: 'New album' }).first().click();
  await page.getByRole('button', { name: 'Create album' }).click();
  await importAndPickAll(page);
  await chooseBook(page, { kind: 'Stack of pages', option: 'Stitched (Japanese stab)', paperSize: 'A4', size: '14.8 × 21 cm', pages: 4 });
  await goStep(page, 'Layout');
  await expect(page.locator('.thumb')).toHaveCount(4);
  // put port.jpg (red top / blue bottom) on page 1
  await page.locator('.thumb[data-photo="port.jpg"]').dblclick();
  // Colour sits in the Book step's Printing section and applies at once
  await goStep(page, 'Book');
  await page.getByRole('radio', { name: 'CMYK (printer profile)' }).click();
  await page.getByLabel('CMYK profile file').setInputFiles('tests/fixtures/test-cmyk.icc');
  await expect(page.getByText('Album Studio test CMYK (synthetic)', { exact: true })).toBeVisible();
  await goStep(page, 'Layout');

  // soft proof swaps the displayed image for a converted one
  const img = page.locator('.canvas-stage .frame img').first();
  const before = await img.getAttribute('src');
  await page.getByRole('button', { name: 'CMYK proof' }).click();
  await expect.poll(async () => (await img.getAttribute('src')) !== before, { timeout: 20_000 }).toBe(true);

  await exportKind(page, 'Pages PDF');
  const bytes = await readExported(page, 'My album-pages.pdf');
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
