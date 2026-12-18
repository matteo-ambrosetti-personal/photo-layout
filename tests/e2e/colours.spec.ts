import { expect, test, type Page } from '@playwright/test';
import { pickerMockScript, tiffBase64, writeFixtures } from './fixtures';
import { goStep, importAndPickAll } from './steps';

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const albumList = (page: Page) => page.getByRole('list', { name: /^Album colours: / });
const field = (page: Page, label: string) => page.locator('.colour-field', { has: page.getByLabel(label, { exact: true }) });

test('album colours: a preset, one click on a line, colours from the photos, a style', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(pickerMockScript);
  await page.goto('/');
  await page.evaluate(writeFixtures, tiffBase64(1200, 800));
  await page.getByRole('button', { name: 'New album' }).first().click();
  await page.getByRole('button', { name: 'Create album' }).click();
  await importAndPickAll(page);
  await goStep(page, 'Layout');
  // The red and blue photo on the first page.
  await page.locator('.thumb[data-photo="port.jpg"]').dblclick();
  await expect(page.locator('.canvas-stage .frame img')).toHaveCount(1);

  // A new album starts with the Classic colours; Ocean replaces them.
  await expect(albumList(page)).toHaveAccessibleName('Album colours: Classic');
  await page.getByRole('button', { name: 'Change colours' }).click();
  const dialog = page.getByRole('dialog', { name: 'Album colours' });
  await dialog.getByRole('button', { name: 'Ocean', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Ocean', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByRole('button', { name: 'Use these colours' }).click();
  await expect(dialog).toBeHidden();
  await expect(albumList(page)).toHaveAccessibleName('Album colours: Ocean');
  await expect(albumList(page).getByRole('listitem')).toHaveCount(7);
  await expect(albumList(page).getByRole('listitem').first()).toHaveAttribute('aria-label', '#03045e');

  // One click gives a line an album colour; undo takes it back.
  await page.getByRole('button', { name: 'Add line', exact: true }).click();
  const line = page.locator('.canvas-stage svg.shape[data-kind="line"] line').first();
  const before = await line.getAttribute('stroke');
  await field(page, 'Line colour').getByRole('group', { name: 'Album colours' }).getByRole('button', { name: '#0077b6' }).click();
  await expect(line).toHaveAttribute('stroke', '#0077b6');
  await expect(field(page, 'Line colour').getByRole('button', { name: '#0077b6' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(line).toHaveAttribute('stroke', before!);

  // More colours: the page's photo gives a red and a blue.
  await field(page, 'Line colour').getByRole('button', { name: 'More colours' }).click();
  const fromPhotos = page.getByRole('group', { name: "From this page's photos" }).getByRole('button');
  await expect(fromPhotos.first()).toBeVisible();
  const found = await fromPhotos.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')!));
  const red = found.find((c) => rgb(c)[0] > 150 && rgb(c)[2] < 100);
  const blue = found.find((c) => rgb(c)[2] > 150 && rgb(c)[0] < 100);
  expect(red, found.join(' ')).toBeTruthy();
  expect(blue, found.join(' ')).toBeTruthy();
  await page.getByRole('group', { name: "From this page's photos" }).getByRole('button', { name: red! }).click();
  await expect(line).toHaveAttribute('stroke', red!);
  // Escape closes the list, not the selection.
  await page.getByRole('group', { name: 'Greys' }).getByRole('button').first().focus();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'More colours' })).toBeHidden();
  await expect(page.locator('.inspector .shape-panel')).toBeVisible();

  // The system picker is one undo step however many colours it passes over.
  await page.getByLabel('Line colour', { exact: true }).fill('#00ff00');
  await expect(line).toHaveAttribute('stroke', '#00ff00');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(line).toHaveAttribute('stroke', red!);
  // Colours picked recently come back in More colours.
  await field(page, 'Line colour').getByRole('button', { name: 'More colours' }).click();
  await expect(page.getByRole('group', { name: 'Recent colours' }).getByRole('button', { name: red! })).toBeVisible();
  await page.keyboard.press('Escape');

  // Colours from every placed photo, in black and white: greys only.
  await page.getByRole('button', { name: 'Change colours' }).click();
  await dialog.getByRole('radiogroup', { name: 'Photos to use' }).getByRole('radio', { name: 'Every placed photo' }).click();
  await dialog.getByRole('button', { name: 'Get colours' }).click();
  await expect(dialog.getByRole('button', { name: 'From your photos' })).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByRole('radiogroup', { name: 'Style' }).getByRole('radio', { name: 'B&W' }).click();
  const chosen = await dialog
    .getByRole('list', { name: 'Chosen colours' })
    .getByRole('listitem')
    .evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')!));
  expect(chosen.length).toBeGreaterThan(0);
  for (const c of chosen) expect(Math.max(...rgb(c)) - Math.min(...rgb(c)), c).toBeLessThanOrEqual(2);
  await dialog.getByRole('button', { name: 'Use these colours' }).click();
  await expect(albumList(page)).toHaveAccessibleName('Album colours: From your photos, B&W');

  // A colour can be taken out of the album's colours.
  const n = await albumList(page).getByRole('listitem').count();
  await albumList(page).getByRole('listitem').first().hover();
  await albumList(page).getByRole('button').first().click();
  await expect(albumList(page).getByRole('listitem')).toHaveCount(n - 1);
  expect(errors).toEqual([]);
});
