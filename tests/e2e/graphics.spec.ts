import { expect, test, type Page } from '@playwright/test';
import { pickerMockScript, tiffBase64, writeFixtures } from './fixtures';
import { goStep, importAndPickAll, openExport } from './steps';
import { readExported } from './exported';

/** Where an element sits on the sheet, as fractions of the sheet (bleed included, like the export). */
async function onSheet(page: Page, selector: string) {
  const sheet = (await page.locator('.canvas-stage .sheet').boundingBox())!;
  const el = (await page.locator(`.canvas-stage ${selector}`).first().boundingBox())!;
  return { x: (el.x - sheet.x) / sheet.width, y: (el.y - sheet.y) / sheet.height, w: el.width / sheet.width, h: el.height / sheet.height };
}

test('gradient background, a dashed line, a filled box and a photo border, on screen and in the export', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(pickerMockScript);
  await page.goto('/');
  await page.evaluate(writeFixtures, tiffBase64(1200, 800));
  await page.getByRole('button', { name: 'New album' }).first().click();
  await page.getByRole('button', { name: 'Create album' }).click();
  await importAndPickAll(page);
  await goStep(page, 'Layout');
  await page.locator('.thumb[data-photo="port.jpg"]').dblclick();
  await expect(page.locator('.canvas-stage .frame img')).toHaveCount(1);

  // Background: a left-to-right gradient from red to blue, on both pages when the sheet has two
  const regionCount = await page.locator('.canvas-stage .region').count();
  if (regionCount > 1) await page.getByRole('radiogroup', { name: 'Apply background to' }).getByRole('radio', { name: 'Both pages' }).click();
  await page.getByRole('radiogroup', { name: 'Background kind' }).getByRole('radio', { name: 'Gradient' }).click();
  await page.getByLabel('Gradient start colour').fill('#ff0000');
  await page.getByLabel('Gradient end colour').fill('#0000ff');
  await page.getByRole('slider', { name: 'Angle' }).fill('90');
  const regions = page.locator('.canvas-stage .region');
  await expect(regions.first()).toHaveCSS('background-image', /linear-gradient\(90deg, rgb\(255, 0, 0\), rgb\(0, 0, 255\)\)/);
  if (regionCount > 1) await expect(regions.nth(1)).toHaveCSS('background-image', /linear-gradient\(90deg, rgb\(255, 0, 0\), rgb\(0, 0, 255\)\)/);

  // A thick dashed green line
  await page.getByRole('button', { name: 'Add line', exact: true }).click();
  await expect(page.locator('.canvas-stage svg.shape[data-kind="line"]')).toHaveCount(1);
  await expect(page.locator('.canvas-stage .shape-handle')).toHaveCount(2);
  await page.getByLabel('Line colour').fill('#00ff00');
  await page.getByRole('slider', { name: 'Thickness' }).fill('8');
  await page.getByRole('radiogroup', { name: 'Line style' }).getByRole('radio', { name: 'Dashed' }).click();
  // Drag the right end down: the line now slopes
  const end = page.locator('.canvas-stage .shape-handle[data-end="b"]');
  const e0 = (await end.boundingBox())!;
  await page.mouse.move(e0.x + e0.width / 2, e0.y + e0.height / 2);
  await page.mouse.down();
  await page.mouse.move(e0.x + e0.width / 2, e0.y + e0.height / 2 + 40, { steps: 4 });
  await page.mouse.up();
  const e1 = (await end.boundingBox())!;
  expect(e1.y).toBeGreaterThan(e0.y + 30);
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await end.boundingBox())!.y).toBeLessThan(e0.y + 5);

  // A yellow box with no outline
  await page.getByRole('button', { name: 'Add box', exact: true }).click();
  await page.getByLabel('Fill the box').check();
  await page.getByLabel('Fill colour').fill('#ffff00');
  await page.getByRole('slider', { name: 'Thickness' }).fill('0');

  // A magenta border on the photo
  await page.locator('.canvas-stage .frame', { has: page.locator('img') }).click({ position: { x: 30, y: 30 } });
  await page.getByLabel('Border colour').fill('#ff00ff');
  await page.getByRole('slider', { name: 'Border width' }).fill('10');
  await expect(page.locator('.canvas-stage .frame-border')).toHaveCount(1);

  const where = {
    box: await onSheet(page, 'svg.shape[data-kind="box"] rect'),
    line: await onSheet(page, 'svg.shape[data-kind="line"] line'),
    frame: await onSheet(page, '.frame-border'),
  };

  await openExport(page);
  await page.getByRole('dialog').getByText('JPEG per page or spread').click();
  await page.getByRole('radio', { name: 'Current', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Choose exports folder and export' }).click();
  await expect(page.locator('.toast')).toContainText('Exported 1 file', { timeout: 90_000 });
  const jpg = (await readExported(page, 'spread-01_pages-001-002.jpg')).toString('base64');

  const px = await page.evaluate(
    async ({ b64, where }) => {
      const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]));
      const c = new OffscreenCanvas(bmp.width, bmp.height);
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(bmp, 0, 0);
      const at = (fx: number, fy: number) => Array.from(ctx.getImageData(Math.round(fx * bmp.width), Math.round(fy * bmp.height), 1, 1).data.slice(0, 3));
      // Along the line, left of the box: count green and not-green pixels (dashes and gaps).
      const y = Math.round((where.line.y + where.line.h / 2) * bmp.height);
      const x0 = Math.round((where.line.x + 0.01) * bmp.width);
      const x1 = Math.round(where.box.x * bmp.width) - 4;
      const row = ctx.getImageData(x0, y, Math.max(1, x1 - x0), 1).data;
      let green = 0;
      let other = 0;
      for (let i = 0; i < row.length; i += 4) {
        if (row[i + 1] > 180 && row[i] < 100 && row[i + 2] < 100) green++;
        else other++;
      }
      return {
        left: at(0.004, 0.01),
        right: at(0.996, 0.01),
        box: at(where.box.x + where.box.w / 2, where.box.y + where.box.h / 2),
        border: at(where.frame.x + where.frame.w / 2, where.frame.y + 0.002),
        green,
        other,
      };
    },
    { b64: jpg, where },
  );
  const near = (got: number[], want: number[], tol = 60) => got.every((v, i) => Math.abs(v - want[i]) <= tol);
  expect(near(px.left, [255, 0, 0]), `left edge ${px.left}`).toBe(true);
  expect(near(px.right, [0, 0, 255]), `right edge ${px.right}`).toBe(true);
  expect(near(px.box, [255, 255, 0]), `box ${px.box}`).toBe(true);
  expect(near(px.border, [255, 0, 255]), `border ${px.border}`).toBe(true);
  expect(px.green).toBeGreaterThan(10);
  expect(px.other).toBeGreaterThan(10);
  expect(errors).toEqual([]);
});
