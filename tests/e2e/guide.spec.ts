import { chooseBook, goStep } from './steps';
import { expect, test, type Page } from '@playwright/test';

/** How much is drawn in the step animation right now (the stage is an SVG updated every frame). */
async function stageSize(page: Page): Promise<number> {
  return page
    .locator('.step-stage svg g')
    .first()
    .evaluate((g) => g.innerHTML.length);
}

test('technique guide: catalogue, 2D steps, printed sheets and finished book', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'Binding techniques' }).click();
  await expect(page.getByRole('heading', { name: 'Bookbinding techniques' })).toBeVisible();
  await expect(page.locator('.project-card')).toHaveCount(14);

  await page.locator('.project-card', { hasText: 'Saddle stitch' }).click();
  await expect(page).toHaveURL(/#\/guide\/saddle$/);
  await expect(page.getByText('Showing a sample book')).toBeVisible();
  // only 2D views are left
  await expect(page.getByRole('tab')).toHaveText(['Steps', 'Printed sheets', 'Finished book', 'About']);

  // Steps: pause, jump to a step; the card, the legend and the check follow
  await page.getByRole('button', { name: 'Pause' }).click();
  const steps = page.locator('.step-list button');
  expect(await steps.count()).toBeGreaterThanOrEqual(5);
  await steps.filter({ hasText: 'Fold each sheet in half' }).click();
  await expect(page.locator('.step-info h3')).toContainText('Fold each sheet in half');
  await expect(page.locator('.step-legend')).toContainText('Valley fold');
  await expect(page.locator('.step-check')).toContainText('You should now have');
  await expect.poll(() => stageSize(page)).toBeGreaterThan(500);
  // scrubbing redraws the animation
  const before = await stageSize(page);
  await page.getByLabel('Animation position').fill('900');
  await expect.poll(() => stageSize(page)).not.toBe(before);
  await page.getByRole('button', { name: 'Next step' }).click();
  await expect(page.locator('.step-list button.active')).not.toContainText('Fold each sheet in half');

  // 2D printed sheets
  await page.getByRole('tab', { name: 'Printed sheets' }).click();
  await expect(page.locator('.imposition-preview svg').first()).toBeVisible();

  // the finished book leafs through the sample pages
  await page.getByRole('tab', { name: 'Finished book' }).click();
  await expect(page.locator('.fb-stage img').first()).toBeVisible();
  await page.getByRole('button', { name: 'Next pages' }).click();
  await expect(page.locator('.fb-stage img[alt="Page 2"]')).toBeVisible();

  // Another family through the technique picker (the chosen view stays, to compare techniques)
  await page.getByLabel('Technique').selectOption('accordion');
  await expect(page).toHaveURL(/#\/guide\/accordion$/);
  await expect(page.getByRole('heading', { name: 'Accordion / concertina' })).toBeVisible();
  await expect(page.locator('.fb-strip .fb-panel')).toHaveCount(8);
  await page.getByRole('tab', { name: 'Steps' }).click();
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.locator('.step-list button', { hasText: 'Fold back and forth' }).click();
  await expect(page.locator('.step-legend')).toContainText('Mountain fold');
  await expect.poll(() => stageSize(page)).toBeGreaterThan(500);
  expect(errors).toEqual([]);
});

test('Print & make shows the checks, the files and the steps for the album', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'New album' }).first().click();
  await page.getByRole('button', { name: 'Create album' }).click();
  await chooseBook(page, { kind: 'Photo paper, one side', option: 'Japanese fold', paperSize: 'A4', orientation: 'Portrait', size: '10 × 15 cm', pages: 12 });
  await goStep(page, 'Print & make');
  await expect(page.getByRole('radio', { name: 'Copy shop or my printer' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.export-card')).toContainText(['Printed sheets PDF', 'Folding dummy', 'Templates and duplex test']);
  await expect(page.getByRole('heading', { name: 'How to make it' })).toBeVisible();
  await expect(page.locator('.step-info')).toContainText(/Print 6 sheets on one side/);

  // a printer that binds for you wants single pages, and there is nothing to make
  await page.getByRole('radio', { name: 'Online printer or lab' }).click();
  await expect(page.locator('.export-card').first()).toContainText('Pages PDF');
  await expect(page.getByRole('heading', { name: 'How to make it' })).toHaveCount(0);

  // the export cards open the dialog on their file
  await page.locator('.export-card', { hasText: 'Pages PDF' }).click();
  await expect(page.getByRole('radio', { name: 'Pages PDF', exact: true })).toBeChecked();
  await page.keyboard.press('Escape');

  // the full guide uses the album and comes back here
  await page.getByRole('radio', { name: 'Copy shop or my printer' }).click();
  await page.getByRole('button', { name: 'Open the full guide' }).click();
  await expect(page).toHaveURL(/#\/p\/[^/]+\/guide\/japanese-fold$/);
  await expect(page.getByText(/with this technique/)).toBeVisible();
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.locator('.step-list button', { hasText: 'Print the' }).click();
  await expect(page.locator('.step-info')).toContainText(/Print 6 sheets on one side/);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/#\/p\/[^/]+\/print$/);
  await expect(page.locator('.stepper .step.active')).toContainText('Print & make');
  expect(errors).toEqual([]);
});
