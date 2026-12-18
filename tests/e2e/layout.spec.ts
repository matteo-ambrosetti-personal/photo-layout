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
  await chooseBook(page, { kind: 'Folded booklet', paperSize: 'A4', paper: 'Office paper', size: '14.8 × 21 cm', pages: 8 });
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
  // The panel follows the page being edited: in a folded booklet the two pages of an opening print on different sheets
  await expect(page.locator('.where-printed')).toContainText('Page 2 prints on sheet 1 of 2, back');
  await page.getByLabel('Region').selectOption({ label: 'Right page' });
  await expect(page.locator('.where-printed')).toContainText('Page 3 prints on sheet 2 of 2, front');
  await page.getByLabel('Region').selectOption({ label: 'Left page' });

  // Margin and gap are always there; frames by hand sit with the page layout, and a bar on the canvas says what to do
  await expect(page.getByRole('slider', { name: 'Margin' })).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: 'Apply margin and gap to' })).toBeVisible();
  const toolbar = page.locator('.canvas-toolbar');
  const barBox = await toolbar.boundingBox();
  const byHand = page.getByRole('button', { name: 'Change frames by hand' });
  await byHand.click();
  await expect(byHand).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.canvas-bar')).toContainText('Drag frames to move them');
  await expect(page.locator('.canvas-bar').getByRole('button', { name: 'Add frame' })).toBeVisible();
  await page.locator('.canvas-bar').getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('.canvas-bar')).toHaveCount(0);
  // the toolbar keeps its place and size whatever is switched on
  await page.getByRole('button', { name: 'Paper', exact: true }).click();
  await page.getByRole('button', { name: 'Toggle guides' }).click();
  expect(await toolbar.boundingBox()).toEqual(barBox);
  await page.getByRole('button', { name: 'Paper', exact: true }).click();
  await page.getByRole('button', { name: 'Toggle guides' }).click();

  // Print sheet: front and back of sheet 1 with the photos, page 2 outlined where it is
  const views = page.getByRole('radiogroup', { name: 'View' });
  const slot = (n: number) => page.locator('.psv-slot.page', { has: page.locator('.psv-num', { hasText: new RegExp(`^${n}$`) }) });
  await views.getByRole('radio', { name: 'Print sheet' }).click();
  await expect(page.locator('.psv-side')).toHaveCount(2);
  await expect(page.locator('.psv-head')).toContainText('Printed sheet 1 of 2');
  await expect(page.locator('.psv-slot.page.current')).toHaveCount(1);
  await expect(slot(2)).toHaveClass(/current/);
  await expect(page.locator('.psv-slot.page .frame img').first()).toBeVisible();
  await page.getByRole('button', { name: 'Next printed sheet' }).click();
  await expect(page.locator('.psv-head')).toContainText('Printed sheet 2 of 2');
  // Clicking a page on the sheet edits that page alone: only it is outlined, here and in the panel
  await slot(5).click();
  await expect(page.locator('.canvas-toolbar strong').first()).toHaveText('Pages 4-5');
  await expect(page.locator('.psv-slot.page.current')).toHaveCount(1);
  await expect(slot(5)).toHaveClass(/current/);
  await expect(page.locator('.where-printed')).toContainText('Page 5 prints on sheet 2 of 2, back');
  await slot(4).click();
  await expect(slot(4)).toHaveClass(/current/);
  await expect(slot(5)).not.toHaveClass(/current/);
  await expect(page.locator('.where-printed')).toContainText('Page 4 prints on sheet 2 of 2, back');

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
