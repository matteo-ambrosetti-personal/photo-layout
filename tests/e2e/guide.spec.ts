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

  // Steps: nothing moves until Play, which runs the animation once from the start and stops at the end
  const position = page.getByLabel('Animation position');
  await expect.poll(() => stageSize(page)).toBeGreaterThan(500);
  const rest = await position.inputValue();
  const still = await stageSize(page);
  await page.waitForTimeout(700);
  await expect(position).toHaveValue(rest);
  expect(await stageSize(page)).toBe(still);
  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.getByRole('button', { name: 'Replay' })).toBeVisible({ timeout: 15_000 });
  await expect(position).toHaveValue('1000');
  await page.waitForTimeout(700);
  await expect(position).toHaveValue('1000');
  // On the slider the arrow keys move the animation, not the step
  const current = await page.locator('.step-list button.active').textContent();
  await position.fill('500');
  await position.press('ArrowRight');
  await expect(position).not.toHaveValue('500');
  await expect(page.locator('.step-list button.active')).toHaveText(current!);

  // Jump to a step; the card, the legend and the check follow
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
  await page.locator('.step-list button', { hasText: 'Fold back and forth' }).click();
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
  await expect(page.locator('.step-legend')).toContainText('Mountain fold');
  await expect.poll(() => stageSize(page)).toBeGreaterThan(500);
  expect(errors).toEqual([]);
});

test('Print & make puts the files first, checks the album and plays the steps by hand', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'New album' }).first().click();
  await page.getByRole('button', { name: 'Create album' }).click();
  await chooseBook(page, { kind: 'Photo paper, one side', option: 'Japanese fold', paperSize: 'A4', orientation: 'Portrait', size: '10 × 15 cm', pages: 12 });
  await goStep(page, 'Print & make');
  // Nothing would print wrong: no pop-up, and no question about who prints it
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Who prints it?')).toHaveCount(0);

  // The export buttons come first, then the one-line check
  const cards = page.locator('.export-card');
  await expect(cards).toHaveText([/Printed sheets PDF/, /Folding dummy/, /Test sheets/]);
  await expect(cards.first()).toContainText('actual size (100 %)');
  const status = page.locator('.check-line');
  await expect(status).toContainText(/Ready to print|to look at/);
  expect((await cards.first().boundingBox())!.y).toBeLessThan((await status.boundingBox())!.y);

  // Other files fold away
  const others = page.locator('.other-file');
  await expect(others.first()).toBeHidden();
  await page.locator('.other-files > summary').click();
  await expect(others).toHaveText([/Pages PDF/, /Spreads PDF/, /JPEG per page or spread/, /Proof PDF/, /Layout manifest/, /Project backup/]);

  // A button opens the export on its file: it names the files, and the options are folded
  await others.filter({ hasText: 'Pages PDF' }).click();
  const dialog = page.getByRole('dialog', { name: 'Export: Pages PDF' });
  await expect(dialog.getByRole('list', { name: 'Files' }).locator('li')).toHaveText(['My album-pages.pdf', 'PRINT-INSTRUCTIONS.txt']);
  await expect(dialog.getByRole('radio', { name: 'Printed sheets PDF' })).toHaveCount(0);
  await expect(dialog.getByLabel('Resolution')).toBeHidden();
  await dialog.locator('details.export-options > summary').click();
  await expect(dialog.getByLabel('Resolution')).toBeVisible();
  await page.keyboard.press('Escape');

  // How to make it: the first step shows its picture and waits for Play
  await expect(page.getByRole('heading', { name: 'How to make it' })).toBeVisible();
  await expect(page.locator('.step-info')).toContainText(/Print 6 sheets on one side/);
  const position = page.getByLabel('Animation position');
  const rest = await position.inputValue();
  await page.waitForTimeout(700);
  await expect(position).toHaveValue(rest);
  await page.getByRole('button', { name: 'Play' }).click();
  await expect(page.getByRole('button', { name: 'Replay' })).toBeVisible({ timeout: 15_000 });
  await expect(position).toHaveValue('1000');
  await page.getByRole('button', { name: 'Next step' }).click();
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
  await expect(position).not.toHaveValue('1000');

  // Something that would print wrong (CMYK without the printer's profile): the check pops up
  await goStep(page, 'Book');
  await page.getByRole('radio', { name: 'CMYK (printer profile)' }).click();
  await goStep(page, 'Print & make');
  const checks = page.getByRole('dialog', { name: 'Check the album' });
  await expect(checks).toBeVisible();
  await expect(checks).toContainText('1 to fix before printing');
  await expect(checks.locator('.issue.error')).toContainText("CMYK output needs the printer's ICC profile");
  // Fix goes where it is fixed
  await checks.locator('.issue.error').getByRole('button', { name: 'Fix' }).click();
  await expect(page.locator('.stepper .step.active')).toContainText('Book');
  await goStep(page, 'Print & make');
  await expect(checks).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(status).toContainText('1 to fix before printing');
  // Exporting the printed sheets asks first, and can go on anyway
  await cards.filter({ hasText: 'Printed sheets PDF' }).click();
  await expect(checks.getByRole('button', { name: 'Export anyway' })).toBeVisible();
  await checks.getByRole('button', { name: 'Export anyway' }).click();
  await expect(page.getByRole('dialog', { name: 'Export: Printed sheets PDF' })).toBeVisible();
  await page.keyboard.press('Escape');
  // The folding dummy prints no photos: no question
  await cards.filter({ hasText: 'Folding dummy' }).click();
  await expect(page.getByRole('dialog', { name: 'Export: Folding dummy' })).toBeVisible();
  await page.keyboard.press('Escape');
  // Review opens the check again
  await status.getByRole('button', { name: /Review/ }).click();
  await expect(checks).toBeVisible();
  await page.keyboard.press('Escape');

  // The full guide uses the album, waits for Play too, and comes back here
  await page.getByRole('button', { name: 'Open the full guide' }).click();
  await expect(page).toHaveURL(/#\/p\/[^/]+\/guide\/japanese-fold$/);
  await expect(page.getByText(/with this technique/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
  await page.locator('.step-list button', { hasText: 'Print the' }).click();
  await expect(page.locator('.step-info')).toContainText(/Print 6 sheets on one side/);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/#\/p\/[^/]+\/print$/);
  await expect(page.locator('.stepper .step.active')).toContainText('Print & make');
  expect(errors).toEqual([]);
});
