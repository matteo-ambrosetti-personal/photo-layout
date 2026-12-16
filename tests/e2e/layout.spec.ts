import { expect, test } from '@playwright/test';
import { pickerMockScript, tiffBase64, writeFixtures } from './fixtures';
import { chooseBook, goStep, importAndPickAll } from './steps';

test('layout views: design, printed sheet and finished book for a booklet', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(pickerMockScript);
  await page.goto('/');
  await page.evaluate(writeFixtures, tiffBase64(1200, 800));
  await page.getByRole('button', { name: 'New album' }).first().click();
  await page.getByRole('button', { name: 'Create album' }).click();
  await importAndPickAll(page);
  await chooseBook(page, { shape: 'A4 shape', size: '14.8 × 21 cm', kind: 'Folded booklet', paper: 'Office paper', pages: 8 });
  await goStep(page, 'Layout');
  await page.getByRole('button', { name: 'Autofill' }).click();
  await page.getByRole('radio', { name: /Picked, not placed/ }).click();
  await page.getByRole('radio', { name: 'First page' }).click();
  await page.getByRole('button', { name: /Place 4 photo/ }).click();

  // Design: page 1 alone, no panorama across the fold of a stapled booklet
  await expect(page.locator('.canvas-toolbar strong').first()).toHaveText('Page 1');
  await expect(page.locator('.canvas-stage .region')).toHaveCount(1);
  await expect(page.locator('.where-printed')).toContainText('Page 1 prints on sheet 1 of 2, front');
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.locator('.canvas-stage .region')).toHaveCount(2);
  await expect(page.getByRole('button', { name: /Separate pages|One layout across spread/ })).toHaveCount(0);
  // In a folded booklet the two pages of an opening print on different sheets
  await expect(page.locator('.where-printed')).toContainText('These pages print on different sheets');
  await expect(page.locator('.where-printed figcaption')).toHaveText(['Page 2: sheet 1 of 2, back', 'Page 3: sheet 2 of 2, front']);

  // Basic tools only until Advanced is on
  await expect(page.getByRole('button', { name: 'Edit frames' })).toHaveCount(0);
  await expect(page.getByText('Margin', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Advanced', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Edit frames' })).toBeVisible();
  await expect(page.getByText('Margin', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Advanced', exact: true }).click();

  // Print sheet: front and back of sheet 1 with the photos, pages 2-3 outlined where they are
  const views = page.getByRole('radiogroup', { name: 'View' });
  await views.getByRole('radio', { name: 'Print sheet' }).click();
  await expect(page.locator('.psv-side')).toHaveCount(2);
  await expect(page.locator('.psv-head')).toContainText('Printed sheet 1 of 2');
  await expect(page.locator('.psv-slot.page.current')).toHaveCount(1);
  await expect(page.locator('.psv-slot.page .frame img').first()).toBeVisible();
  await page.getByRole('button', { name: 'Next printed sheet' }).click();
  await expect(page.locator('.psv-head')).toContainText('Printed sheet 2 of 2');
  // Clicking a page on the sheet edits it
  await page.locator('.psv-slot.page', { has: page.locator('.psv-num', { hasText: /^5$/ }) }).click();
  await expect(page.locator('.canvas-toolbar strong').first()).toHaveText('Pages 4-5');

  // Finished book: leaf through with the buttons and the arrow keys
  await views.getByRole('radio', { name: 'Finished book' }).click();
  await expect(page.locator('.fb-label')).toHaveText('Pages 4-5');
  await page.getByRole('button', { name: 'Next pages' }).click();
  await expect(page.locator('.fb-label')).toHaveText('Pages 6-7');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.fb-label')).toHaveText('Page 8');
  await page.getByRole('slider', { name: 'Opening' }).fill('0');
  await expect(page.locator('.fb-label')).toHaveText('Page 1');
  await expect(page.locator('.fb-page.right .frame img').first()).toBeVisible();

  // Back to design keeps the page
  await views.getByRole('radio', { name: 'Design' }).click();
  await expect(page.locator('.canvas-toolbar strong').first()).toHaveText('Pages 4-5');
  expect(errors).toEqual([]);
});
