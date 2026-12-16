import { expect, test } from '@playwright/test';
import { pickerMockScript, tiffBase64, writeFixtures } from './fixtures';
import { goStep, importAndPickAll, openExport } from './steps';
import { readExported } from './exported';

test('double-click adds text, the font picker finds Bebas Neue, and the export uses it', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(pickerMockScript);
  await page.goto('/');
  await page.evaluate(writeFixtures, tiffBase64(1200, 800));
  await page.getByRole('button', { name: 'New album' }).first().click();
  await page.getByRole('button', { name: 'Create album' }).click();
  await importAndPickAll(page);
  await goStep(page, 'Layout');

  // Double-click an empty frame, a third of the way down: new text appears there.
  const frame = (await page.locator('.canvas-stage .frame.empty').first().boundingBox())!;
  const spot = { x: frame.x + frame.width * 0.5, y: frame.y + frame.height * 0.3 };
  await page.mouse.dblclick(spot.x, spot.y);
  const box = page.locator('.canvas-stage .textbox');
  await expect(box).toHaveCount(1);
  await expect(box).toHaveClass(/selected/);
  const tb = (await box.boundingBox())!;
  expect(Math.abs(tb.x + tb.width / 2 - spot.x)).toBeLessThan(tb.width / 2);
  expect(Math.abs(tb.y + tb.height / 2 - spot.y)).toBeLessThan(Math.max(tb.height, 30));

  // The font list: groups, each name in its own font, and a search.
  const font = page.getByRole('button', { name: 'Font', exact: true });
  await expect(font).toContainText('Cormorant Garamond');
  await font.click();
  const list = page.getByRole('listbox', { name: 'Fonts' });
  for (const g of ['Serif', 'Sans', 'Display', 'Handwriting', 'Mono', 'On this computer']) await expect(list.getByRole('group', { name: g })).toBeVisible();
  await expect(list.getByRole('option')).toHaveCount(20);
  await expect(list.getByRole('option', { name: 'Dancing Script' })).toHaveCSS('font-family', /Dancing Script/);
  await page.getByLabel('Search fonts').fill('beb');
  await expect(list.getByRole('option')).toHaveCount(1);
  await list.getByRole('option', { name: 'Bebas Neue' }).click();
  await expect(list).toBeHidden();
  await expect(font).toContainText('Bebas Neue');
  await expect(box.locator('div').first()).toHaveCSS('font-family', /^"Bebas Neue"/);
  await expect.poll(() => page.evaluate(() => document.fonts.check('24px "Bebas Neue"'))).toBe(true);
  await page.getByLabel('Text', { exact: true }).fill('WIDE TITLE');
  await page.getByRole('slider', { name: 'Size' }).fill('60');

  // Fonts on this computer, once Chrome allows them (the click shows Chrome's question).
  await font.click();
  const ask = page.getByRole('button', { name: 'Use fonts on this computer' });
  await expect(ask).toBeVisible();
  await context.grantPermissions(['local-fonts']);
  await ask.click();
  const local = list.getByRole('group', { name: 'On this computer' });
  await expect(local.getByRole('option').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(list).toBeHidden();

  // Where the text's ink sits on screen, as a fraction of the sheet.
  const onScreen = await page.evaluate(() => {
    const sheet = document.querySelector('.canvas-stage .sheet')!.getBoundingClientRect();
    const line = document.querySelector('.canvas-stage .textbox > div > div')!;
    const range = document.createRange();
    range.selectNodeContents(line);
    const r = range.getBoundingClientRect();
    // The same words in the default font, for comparison.
    const c = document.createElement('canvas').getContext('2d')!;
    c.font = '100px "Bebas Neue"';
    const bebas = c.measureText('WIDE TITLE').width;
    c.font = '100px "Cormorant Garamond"';
    const cormorant = c.measureText('WIDE TITLE').width;
    return { x: (r.left - sheet.left) / sheet.width, w: r.width / sheet.width, y: (r.top + r.height / 2 - sheet.top) / sheet.height, ratio: cormorant / bebas };
  });
  expect(Math.abs(onScreen.ratio - 1)).toBeGreaterThan(0.15);

  await openExport(page);
  await page.getByRole('dialog').getByText('JPEG per page or spread').click();
  await page.getByRole('radio', { name: 'Current', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Choose exports folder and export' }).click();
  await expect(page.locator('.toast')).toContainText('Exported 1 file', { timeout: 90_000 });
  const jpg = (await readExported(page, 'spread-01_pages-001-002.jpg')).toString('base64');
  const ink = await page.evaluate(
    async ({ b64, y }) => {
      const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]));
      const c = new OffscreenCanvas(bmp.width, bmp.height);
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(bmp, 0, 0);
      // Dark pixels in a band through the middle of the text line.
      const band = 6;
      const row = ctx.getImageData(0, Math.round(y * bmp.height) - band / 2, bmp.width, band).data;
      let x0 = Infinity;
      let x1 = -1;
      for (let i = 0; i < row.length; i += 4) {
        if (row[i] + row[i + 1] + row[i + 2] < 200) {
          const x = (i / 4) % bmp.width;
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
        }
      }
      return { x: x0 / bmp.width, w: (x1 - x0) / bmp.width };
    },
    { b64: jpg, y: onScreen.y },
  );
  // Same place and width as on screen: the export drew it in Bebas Neue, not a fallback.
  expect(Math.abs(ink.x - onScreen.x), `ink at ${ink.x}, screen at ${onScreen.x}`).toBeLessThan(0.02);
  expect(Math.abs(ink.w / onScreen.w - 1), `ink ${ink.w}, screen ${onScreen.w}`).toBeLessThan(0.08);

  // A font from this computer: picked like the others, and marked as such.
  await goStep(page, 'Layout');
  await page.locator('.canvas-stage .textbox').click();
  await font.click();
  const first = local.getByRole('option').first();
  const name = (await first.textContent())!.trim();
  await first.click();
  await expect(font).toContainText(name);
  await expect(font).toContainText('this computer');
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  await expect(box.locator('div').first()).toHaveCSS('font-family', new RegExp(`^"?${esc}"?,`));
  expect(errors).toEqual([]);
});
