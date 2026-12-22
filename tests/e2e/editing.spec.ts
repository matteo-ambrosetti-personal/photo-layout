import { expect, test, type Page } from '@playwright/test';
import { pickerMockScript, tiffBase64, writeFixtures } from './fixtures';
import { goStep, importAndPickAll, openExport, exportOptions } from './steps';
import { readExported } from './exported';

async function newAlbumOnLayout(page: Page) {
  await page.addInitScript(pickerMockScript);
  await page.goto('/');
  await page.evaluate(writeFixtures, tiffBase64(1200, 800));
  await page.getByRole('button', { name: 'New album' }).first().click();
  await page.getByRole('button', { name: 'Create album' }).click();
  await importAndPickAll(page);
  await goStep(page, 'Layout');
}

/** A number field in the text, line or box panel (its name ends with the unit). */
const field = (page: Page, name: string) => page.getByRole('spinbutton', { name: new RegExp(`^${name}\\b`) });
async function type(page: Page, name: string, v: number) {
  const f = field(page, name);
  await f.fill(String(v));
  await f.press('Enter');
}
const valueOf = async (page: Page, name: string) => Number(await field(page, name).inputValue());

test('a text is sized and centred from the panel, prints where it shows, and moves and copies with the keys', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await newAlbumOnLayout(page);

  await page.getByRole('button', { name: 'Add text', exact: true }).click();
  const box = page.locator('.canvas-stage .textbox');
  await expect(box).toHaveCount(1);
  await page.getByLabel('Text', { exact: true }).fill('HOH');
  // New text sits in the middle of its box, across and down.
  await expect(page.getByRole('radiogroup', { name: 'Vertical alignment' }).getByRole('radio', { checked: true })).toHaveAttribute('title', /middle/);
  await expect(page.getByRole('radiogroup', { name: 'Alignment', exact: true }).getByRole('radio').nth(1)).toHaveAttribute('aria-checked', 'true');

  // Size and place it in millimetres.
  await type(page, 'Width', 80);
  await type(page, 'Height', 60);
  await type(page, 'From left', 10);
  await type(page, 'From top', 20);
  const bg = (await page.locator('.canvas-stage .region').first().boundingBox())!;
  let tb = (await box.boundingBox())!;
  const k = tb.width / 80;
  // The left page's background runs 3 mm into the bleed on its outer edges.
  const bleed = 3 * k;
  const region = { x: bg.x + bleed, y: bg.y + bleed, width: bg.width - bleed, height: bg.height - 2 * bleed };
  expect(Math.abs(tb.height / k - 60)).toBeLessThan(1);
  expect(Math.abs((tb.x - region.x) / k - 10)).toBeLessThan(1);
  expect(Math.abs((tb.y - region.y) / k - 20)).toBeLessThan(1);

  // Centre on page: the box's middle is the page's middle.
  await page.getByRole('button', { name: 'Centre on page' }).click();
  tb = (await box.boundingBox())!;
  expect(Math.abs(tb.x + tb.width / 2 - (region.x + region.width / 2))).toBeLessThan(2);
  expect(Math.abs(tb.y + tb.height / 2 - (region.y + region.height / 2))).toBeLessThan(2);
  // Lined up with the left margin instead, then back to the middle.
  await page.getByRole('button', { name: 'Align left' }).click();
  await expect.poll(() => valueOf(page, 'From left')).toBeLessThan(30);
  expect(await valueOf(page, 'From left')).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Align centre' }).click();

  // The export puts the words in the middle of the page too (the box is 60 mm tall, so a
  // text printed at the top of its box would sit 25 mm higher).
  const sheet = (await page.locator('.canvas-stage .sheet').boundingBox())!;
  const want = { x: (region.x + region.width / 2 - sheet.x) / sheet.width, y: (region.y + region.height / 2 - sheet.y) / sheet.height };
  await openExport(page, 'JPEG per page or spread');
  await exportOptions(page);
  await page.getByRole('radio', { name: 'Current', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Choose exports folder and export' }).click();
  await expect(page.locator('.toast')).toContainText('Exported 1 file', { timeout: 90_000 });
  const jpg = (await readExported(page, 'spread-01_pages-001-002.jpg')).toString('base64');
  const ink = await page.evaluate(async (b64) => {
    const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]));
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bmp, 0, 0);
    const px = ctx.getImageData(0, 0, bmp.width, bmp.height).data;
    let [x0, y0, x1, y1] = [Infinity, Infinity, -1, -1];
    for (let i = 0; i < px.length; i += 4) {
      if (px[i] + px[i + 1] + px[i + 2] < 200) {
        const x = (i / 4) % bmp.width;
        const y = Math.floor(i / 4 / bmp.width);
        [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
      }
    }
    return { x: (x0 + x1) / 2 / bmp.width, y: (y0 + y1) / 2 / bmp.height };
  }, jpg);
  expect(Math.abs(ink.x - want.x), `ink centre ${ink.x}, page centre ${want.x}`).toBeLessThan(0.01);
  expect(Math.abs(ink.y - want.y), `ink centre ${ink.y}, page centre ${want.y}`).toBeLessThan(0.01);

  await goStep(page, 'Layout');
  await box.click();
  // Fit the box to its one line: 24 pt lines are 10.6 mm, so 11 mm; the line stays where it was.
  const top = await valueOf(page, 'From top');
  await page.getByRole('button', { name: 'Fit box to text' }).click();
  await expect(field(page, 'Height')).toHaveValue('11');
  expect(await valueOf(page, 'From top')).toBeCloseTo(top + 24.5, 1);

  // Double-click: straight to typing.
  await box.dblclick();
  await expect(page.getByLabel('Text', { exact: true })).toBeFocused();
  await page.getByLabel('Text', { exact: true }).blur();

  // Arrow keys move it 1 mm, 10 mm with Shift; one undo takes back one burst of presses.
  const x = await valueOf(page, 'From left');
  const y = await valueOf(page, 'From top');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => valueOf(page, 'From left')).toBeCloseTo(x + 2, 1);
  await page.keyboard.press('Shift+ArrowDown');
  await expect.poll(() => valueOf(page, 'From top')).toBeCloseTo(y + 10, 1);
  await page.keyboard.press('Control+z');
  await expect.poll(() => valueOf(page, 'From top')).toBeCloseTo(y, 1);
  expect(await valueOf(page, 'From left')).toBeCloseTo(x + 2, 1);
  // The page did not turn while a text was selected.
  await expect(page.locator('.canvas-toolbar')).toContainText('Pages 1-2');

  // Cmd+D copies it 5 mm lower and to the right, and selects the copy.
  await page.keyboard.press('Control+d');
  await expect(box).toHaveCount(2);
  await expect(box.nth(1)).toHaveClass(/selected/);
  await expect.poll(() => valueOf(page, 'From left')).toBeCloseTo(x + 7, 1);
  expect(await valueOf(page, 'From top')).toBeCloseTo(y + 5, 1);
  expect(errors).toEqual([]);
});

test('a line is placed by its ends and kept in order with boxes', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await newAlbumOnLayout(page);
  await page.getByRole('button', { name: 'Add line', exact: true }).click();
  await type(page, 'Start X', 20);
  await type(page, 'Start Y', 30);
  await type(page, 'End X', 50);
  await type(page, 'End Y', 70);
  await expect(page.locator('.inspector')).toContainText('Length 50 mm');
  // Bring forward and send backward swap it with a box.
  await page.getByRole('button', { name: 'Add box', exact: true }).click();
  const shapes = page.locator('.canvas-stage svg.shape');
  await expect(shapes).toHaveCount(2);
  await expect(shapes.nth(1)).toHaveAttribute('data-kind', 'box');
  await expect(page.getByRole('button', { name: 'Bring forward' })).toBeDisabled();
  await page.getByRole('button', { name: 'Send backward' }).click();
  await expect(shapes.nth(0)).toHaveAttribute('data-kind', 'box');
  expect(errors).toEqual([]);
});

test('margin and gap apply to one page, both pages or the whole book', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await newAlbumOnLayout(page);
  const scope = page.getByRole('radiogroup', { name: 'Apply margin and gap to' });
  const margin = page.getByRole('slider', { name: 'Margin' });
  await expect(scope.getByRole('radio', { name: 'Whole book' })).toHaveAttribute('aria-checked', 'true');
  const book = Number(await margin.inputValue());
  const frames = page.locator('.canvas-stage .frame');
  const left0 = (await frames.first().boundingBox())!;
  const right0 = (await frames.last().boundingBox())!;

  // This page only: its photos move in, the other page stays.
  await scope.getByRole('radio', { name: 'This page' }).click();
  await margin.fill('30');
  await expect(page.locator('.spacing-own')).toContainText(`This page has its own margin (30 mm; the book uses ${book} mm)`);
  await expect.poll(async () => (await frames.first().boundingBox())!.x).toBeGreaterThan(left0.x + 5);
  expect((await frames.last().boundingBox())!.x).toBeCloseTo(right0.x, 0);

  // The next spread still uses the book's margin; setting it for the whole book reaches every page.
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(margin).toHaveValue(String(book));
  await scope.getByRole('radio', { name: 'Whole book' }).click();
  await margin.fill('12');
  await page.getByRole('button', { name: 'Previous page' }).click();
  await expect(margin).toHaveValue('12');
  await expect(page.locator('.spacing-own')).toHaveCount(0);
  expect(errors).toEqual([]);
});
