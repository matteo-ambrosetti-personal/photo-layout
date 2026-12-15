import { expect, test, type Locator } from '@playwright/test';
import { pickerMockScript, tiffBase64, writeFixtures } from './fixtures';
import { goStep } from './steps';

/** A very tall film-strip scan, the kind that used to stretch the tray cells. */
async function writeTallScan(): Promise<void> {
  const root = await navigator.storage.getDirectory();
  const album = await (await root.getDirectoryHandle('ssd', { create: true })).getDirectoryHandle('Album', { create: true });
  const c = new OffscreenCanvas(300, 3600);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#222';
  ctx.fillRect(0, 0, 300, 3600);
  ctx.fillStyle = '#c84';
  for (let y = 40; y < 3600; y += 400) ctx.fillRect(30, y, 240, 320);
  const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
  const w = await (await album.getFileHandle('film-strip.jpg', { create: true })).createWritable();
  await w.write(blob);
  await w.close();
  // Enough small photos to fill more than a screen, where squeezed grid rows would show.
  const extra = await album.getDirectoryHandle('More', { create: true });
  for (let i = 0; i < 30; i++) {
    const e = new OffscreenCanvas(i % 3 ? 120 : 80, i % 3 ? 80 : 120);
    const ex = e.getContext('2d')!;
    ex.fillStyle = `hsl(${i * 12} 50% 50%)`;
    ex.fillRect(0, 0, e.width, e.height);
    const fw = await (await extra.getFileHandle(`extra-${String(i).padStart(2, '0')}.jpg`, { create: true })).createWritable();
    await fw.write(await e.convertToBlob({ type: 'image/jpeg' }));
    await fw.close();
  }
}

async function expectSquare(cell: Locator) {
  const b = (await cell.boundingBox())!;
  expect(Math.abs(b.height - b.width), `cell is ${b.width} × ${b.height}`).toBeLessThan(2);
}

/** The second row starts below the first: rows are not squeezed to fit the visible height. */
async function expectRowsapart(cells: Locator) {
  const boxes = await cells.evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ x: r.x, y: r.y, h: r.height })));
  const first = boxes[0];
  const below = boxes.find((b) => b.y > first.y + 1 && Math.abs(b.x - first.x) < 1);
  expect(below, 'a second row').toBeTruthy();
  expect(below!.y).toBeGreaterThanOrEqual(first.y + first.h);
}

test('Photos step: pick with U, large view, and square cells for tall scans', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(pickerMockScript);
  await page.goto('/');
  await page.evaluate(writeFixtures, tiffBase64(1200, 800));
  await page.evaluate(writeTallScan);
  await page.getByRole('button', { name: 'New album' }).first().click();
  await page.getByRole('button', { name: 'Create album' }).click();

  // A new album starts on step 1 with an empty drop zone.
  await expect(page).toHaveURL(/#\/p\/[^/]+\/photos$/);
  await expect(page.getByText('Add the photos you might use')).toBeVisible();
  await page.getByRole('button', { name: 'Add photos' }).first().click();
  await page.getByRole('button', { name: /Link a folder/ }).click();
  await expect(page.locator('.pcell')).toHaveCount(35);
  await page.keyboard.press('Escape');

  // The photo in focus is shown large on the side, with its print size.
  await page.locator('.pcell').nth(0).click();
  await expect(page.locator('.loupe img')).toBeVisible();
  await expect(page.locator('.loupe')).toContainText('Prints sharp up to');

  // U uses the photo in focus; the arrow keys move.
  await page.keyboard.press('u');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('u');
  await expect(page.locator('.pcell.picked')).toHaveCount(2);
  const toggle = page.locator('.loupe').getByRole('button', { name: 'Use in the book' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(page.locator('.pcell.picked')).toHaveCount(1);
  await page.locator('.pcell[data-photo="film-strip.jpg"] .pick').click();
  await expect(page.locator('.pcell.picked')).toHaveCount(2);
  await expect(page.locator('.photos-foot')).toContainText('2 picked for the book');

  // Filters
  await page.getByRole('radio', { name: 'Picked 2' }).click();
  await expect(page.locator('.pcell')).toHaveCount(2);
  await page.getByRole('radio', { name: 'Not picked 33' }).click();
  await expect(page.locator('.pcell')).toHaveCount(33);
  await page.getByRole('radio', { name: 'All 35' }).click();

  // Square cells in rows that do not overlap, even for a 1:12 scan
  await expectSquare(page.locator('.pcell[data-photo="film-strip.jpg"]'));
  await expectRowsapart(page.locator('.photos-grid .pcell'));

  // Large view: Enter opens it with every photo in the strip below; Esc goes back.
  await page.keyboard.press('Enter');
  await expect(page.locator('.film-main img')).toBeVisible();
  await expect(page.locator('.film-strip .pcell')).toHaveCount(35);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Escape');
  await expect(page.locator('.photos-grid')).toBeVisible();

  // Step 3: the tray shows the picked photos, in square cells, as a column or a strip.
  await goStep(page, 'Layout');
  await expect(page.locator('.thumb')).toHaveCount(2);
  await expectSquare(page.locator('.thumb[data-photo="film-strip.jpg"]'));
  await page.getByRole('button', { name: 'Photos in a strip' }).click();
  await expect(page.locator('.editor.tray-strip')).toBeVisible();
  await expectSquare(page.locator('.thumb[data-photo="film-strip.jpg"]'));
  await page.locator('.tray').getByRole('radio', { name: 'All', exact: true }).click();
  await expect(page.locator('.thumb')).toHaveCount(35);
  await page.getByRole('button', { name: 'Photos in a column' }).click();
  await expect(page.locator('.editor.tray-strip')).toHaveCount(0);
  await expectSquare(page.locator('.thumb[data-photo="film-strip.jpg"]'));
  await expectRowsapart(page.locator('.tray-grid .thumb'));

  // The step bar keeps count, and reopening the album lands on Layout.
  await expect(page.locator('.stepper .step', { hasText: 'Photos' })).toContainText('2 of 35 picked');
  const url = page.url().replace(/\/layout$/, '');
  await page.goto(url);
  await expect(page.locator('.stepper .step.active')).toContainText('Layout');
  expect(errors).toEqual([]);
});
