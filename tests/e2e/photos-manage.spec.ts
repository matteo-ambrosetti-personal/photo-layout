import { expect, test } from '@playwright/test';
import { pickerMockScript, tiffBase64, writeFixtures } from './fixtures';

/** Puts a copy of land.jpg in a subfolder (the same file twice) and one new photo next to it. */
async function writeCopies(): Promise<void> {
  const root = await navigator.storage.getDirectory();
  const album = await (await root.getDirectoryHandle('ssd')).getDirectoryHandle('Album');
  const land = await (await album.getFileHandle('land.jpg')).getFile();
  const copies = await album.getDirectoryHandle('Copies', { create: true });
  const w = await (await copies.getFileHandle('land copy.jpg', { create: true })).createWritable();
  await w.write(land);
  await w.close();
  const c = new OffscreenCanvas(1500, 1000);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#5a7';
  ctx.fillRect(0, 0, 1500, 1000);
  const n = await (await album.getFileHandle('new.jpg', { create: true })).createWritable();
  await n.write(await c.convertToBlob({ type: 'image/jpeg' }));
  await n.close();
}

test('Photos: no duplicates, linked folders to browse, several photos removed at once', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => void d.accept());
  await page.addInitScript(pickerMockScript);
  await page.goto('/');
  await page.evaluate(writeFixtures, tiffBase64(600, 400));
  await page.getByRole('button', { name: 'New album' }).first().click();
  await page.getByRole('button', { name: 'Create album' }).click();

  await page.getByRole('button', { name: 'Add photos' }).first().click();
  await expect(page.getByText('Preview copies for new imports')).toBeVisible();
  await page.getByRole('button', { name: /Link a folder/ }).click();
  await expect(page.locator('.pcell')).toHaveCount(4);

  // The same file again, in another folder and under another name, is not added twice.
  await page.evaluate(writeCopies);
  const row = page.locator('.dialog .row.card', { hasText: 'Album' });
  await expect(row.getByRole('button', { name: /Import new \(standard previews\)/ })).toBeVisible();
  await row.getByRole('button', { name: /Import new/ }).click();
  await expect(page.locator('.pcell')).toHaveCount(5);
  await expect(page.locator('.pcell[data-photo="land copy.jpg"]')).toHaveCount(0);
  await row.getByRole('button', { name: /Import new/ }).click();
  await expect(page.getByText(/already in the album/).first()).toBeVisible();
  await expect(page.locator('.pcell')).toHaveCount(5);
  await page.keyboard.press('Escape');

  // Remove two photos at once: Cmd-click selects, Delete removes after one question.
  await page.locator('.pcell[data-photo="land.jpg"]').click();
  await page.locator('.pcell[data-photo="scan.tif"]').click({ modifiers: ['ControlOrMeta'] });
  await expect(page.locator('.pcell.selected')).toHaveCount(2);
  await expect(page.locator('.photos-foot .selection-bar')).toContainText('2 selected');
  await page.keyboard.press('Delete');
  await expect(page.locator('.pcell')).toHaveCount(3);
  await expect(page.locator('.selection-bar')).toHaveCount(0);

  // The bin on a photo removes just that one.
  await page.locator('.pcell[data-photo="new.jpg"]').hover();
  await page.getByRole('button', { name: 'Remove new.jpg from the album' }).click();
  await expect(page.locator('.pcell')).toHaveCount(2);

  // Folders: open the linked folder, see what is in the album, tick a photo and import it.
  await page.getByRole('button', { name: 'Folders' }).click();
  const dialog = page.locator('.dialog', { hasText: 'Linked folders' });
  await dialog.locator('.folder-open', { hasText: 'Album' }).click();
  await expect(dialog.locator('.browse-cell')).toHaveCount(4);
  await expect(dialog.locator('.browse-cell[data-file="raw.NEF"]')).toContainText('In the album');
  await expect(dialog.locator('.browse-cell[data-file="land.jpg"]')).not.toContainText('In the album');
  await expect(dialog.locator('.browse-cell[data-file="land.jpg"] img')).toBeVisible();
  await dialog.getByRole('checkbox', { name: 'Import land.jpg' }).check();
  await dialog.getByRole('button', { name: 'Import 1 ticked' }).click();
  await expect(page.locator('.pcell')).toHaveCount(3);
  await expect(dialog.locator('.browse-cell[data-file="land.jpg"]')).toContainText('In the album');

  // Subfolders open from the chips, and the path leads back.
  await dialog.getByRole('button', { name: 'Day 2' }).click();
  await expect(dialog.locator('.browse-cell[data-file="port.jpg"]')).toContainText('In the album');
  await dialog.locator('.crumbs').getByRole('button', { name: 'Album' }).click();
  await expect(dialog.locator('.browse-cell')).toHaveCount(4);

  // Removing the link leaves the photos in the album, shown as not linked.
  await dialog.getByRole('button', { name: 'Remove the link to Album' }).click();
  await expect(dialog.getByText('No folder is linked yet')).toBeVisible();
  await expect(page.locator('.pcell')).toHaveCount(3);
  expect(errors).toEqual([]);
});
