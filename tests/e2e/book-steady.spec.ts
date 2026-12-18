import { expect, test, type Page } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { pickerMockScript } from './fixtures';
import { chooseBook, goStep } from './steps';
import { clickExport, readExported } from './exported';

async function newAlbum(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'New album' }).first().click();
  await page.getByRole('button', { name: 'Create album' }).click();
}

const boxes = (page: Page) => page.locator('.kind-card').evaluateAll((cards) => cards.map((c) => c.getBoundingClientRect()).map((r) => [r.x, r.y, r.width, r.height].map(Math.round)));

test('the Book step stays put: design cards keep their size and the settings are on the page', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await newAlbum(page);
  await goStep(page, 'Book');
  const before = await boxes(page);
  const design = await page.locator('.book-section').first().boundingBox();
  // Every card always shows its options, so picking another design or option moves nothing
  for (const pick of [{ kind: 'Zine from one sheet' }, { kind: 'Stack of pages', option: 'Glued spine' }, { kind: 'Lab photo book' }, { kind: 'Folded booklet' }]) {
    await chooseBook(page, pick);
    expect(await boxes(page)).toEqual(before);
    expect(await page.locator('.book-section').first().boundingBox()).toEqual(design);
  }
  // Same six sections for every design, and no pop-ups or Advanced switch
  await expect(page.locator('.book-section h3')).toHaveText(['1 Design', '2 Paper', '3 Size of your book', '4 Pages and copies', '5 Printing', '6 Margins and bleed']);
  await chooseBook(page, { kind: 'Lab photo book' });
  await expect(page.locator('.book-section h3')).toHaveText(['1 Design', '2 Paper', '3 Book size', '4 Pages', '5 Printing', '6 Margins and bleed']);
  await expect(page.locator('.book-section').nth(1)).toContainText('The lab prints on its own paper');
  await expect(page.getByText('Advanced', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /All print settings|Exact size/ })).toHaveCount(0);

  // Margins and bleed: the drawing of a page follows the slider, and the part being set lights up
  await chooseBook(page, { kind: 'Folded booklet' });
  const anatomy = page.locator('.anatomy');
  const drawn = await anatomy.innerHTML();
  const margin = page.getByRole('slider', { name: 'Margin', exact: true });
  await margin.scrollIntoViewIfNeeded();
  const box = (await margin.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height / 2);
  await expect(page.locator('section.lit-section h4')).toHaveText('A page up close');
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => anatomy.innerHTML()).not.toBe(drawn);
  // the whole drag is one step to undo
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => anatomy.innerHTML()).toBe(drawn);

  // Printing applies at once, one step to undo, with no Apply button
  await page.getByLabel('Crop marks').check();
  await expect(page.getByLabel('Crop marks')).toBeChecked();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByLabel('Crop marks')).not.toBeChecked();
  expect(errors).toEqual([]);
});

test('zine page shift: estimate, adjust by hand, see it on the sheet, print the test sheet', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(pickerMockScript);
  await newAlbum(page);
  await chooseBook(page, { kind: 'Zine from one sheet', paperSize: 'A4', size: '7.4 × 10.5 cm' });
  // The estimate from the paper moves the outer pages towards the fore-edge
  await page.getByRole('button', { name: /^Estimate from the paper/ }).click();
  const p1 = page.getByLabel('Page 1 shift in mm');
  await expect.poll(async () => Number(await p1.inputValue())).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(p1).toHaveValue('0');
  // By hand: page 1 right by 2 mm, page 2 (printed upside down) right by 1 mm
  await p1.fill('2');
  await page.getByRole('button', { name: 'Move page 2 right' }).click();
  await expect(page.getByLabel('Page 2 shift in mm')).toHaveValue('0.1');

  // Layout's print sheet shows the moved pages
  await goStep(page, 'Layout');
  await page.getByRole('radiogroup', { name: 'View' }).getByRole('radio', { name: 'Print sheet' }).click();
  const slot = (n: number) => page.locator('.psv-slot.page', { has: page.locator('.psv-num', { hasText: new RegExp(`^${n}$`) }) });
  const shiftPx = (n: number) =>
    slot(n).evaluate((b) => {
      const inner = b.querySelector('.psv-nudge')!.getBoundingClientRect();
      const outer = b.getBoundingClientRect();
      return inner.x - outer.x;
    });
  expect(await shiftPx(1)).toBeGreaterThan(2);
  // page 2 is upside down on the sheet: right as read is left on the sheet
  expect(await shiftPx(2)).toBeLessThan(0);
  expect(await shiftPx(3)).toBe(0);
  // the same numbers are under the sheet, folded away
  const details = page.locator('details.psv-shift');
  const summary = details.locator('> summary');
  await expect(summary).toContainText('2 pages moved');
  await summary.click();
  await expect(details.getByLabel('Page 1 shift in mm')).toHaveValue('2');
  // and in the inspector for the page being edited
  await slot(1).click();
  await expect(page.locator('.inspector').getByLabel('Page 1 shift in mm')).toHaveValue('2');

  // The test sheet: one A4 page at actual size
  await details.getByText('Measure with a test sheet').click();
  await details.getByRole('button', { name: 'Export the test sheet' }).click();
  await expect(page.getByRole('dialog', { name: 'Export: Page shift test sheet' }).getByRole('list', { name: 'Files' })).toHaveText('My album-page-shift-test.pdf');
  await clickExport(page);
  await expect(page.locator('.toast')).toContainText('Exported', { timeout: 60_000 });
  const pdf = await readExported(page, 'My album-page-shift-test.pdf');
  expect(pdf.toString('latin1')).toContain('/PrintScaling /None');
  const doc = await PDFDocument.load(pdf);
  expect(doc.getPageCount()).toBe(1);
  expect(Math.round((doc.getPage(0).getWidth() * 25.4) / 72)).toBe(297);
  expect(errors).toEqual([]);
});
