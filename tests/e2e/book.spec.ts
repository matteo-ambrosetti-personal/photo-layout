import { expect, test } from '@playwright/test';
import { chooseBook, goStep } from './steps';

test('book step asks for the design, then the paper, then a size that fits it', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'New album' }).first().click();
  // A new album asks only for a name
  await expect(page.getByLabel('Name')).toBeVisible();
  await expect(page.getByLabel('How will it be made?')).toHaveCount(0);
  await page.getByRole('button', { name: 'Create album' }).click();
  await expect(page).toHaveURL(/#\/p\/[^/]+\/photos$/);

  // The design comes first and is never blocked by the size: a zine on A4 paper gets the A7 pages that fill the sheet
  await chooseBook(page, { kind: 'Zine from one sheet' });
  await expect(page.getByRole('radiogroup', { name: 'Paper size' }).getByRole('radio', { name: /^A4,/ })).toHaveAttribute('aria-checked', 'true');
  const sizes = page.getByRole('radiogroup', { name: 'Page size' });
  const a7 = sizes.getByRole('radio', { name: /^7.4 × 10.5 cm,/ });
  await expect(a7).toHaveAttribute('aria-checked', 'true');
  await expect(a7).toContainText('Fills the A4 sheet');
  await expect(page.locator('.pages-row').first()).toContainText('8 pages');
  await expect(page.getByRole('button', { name: 'More pages', exact: true })).toHaveCount(0);
  await expect(page.locator('.banner.warn')).toHaveCount(0);
  await expect(page.locator('.sheet-nav')).toContainText('Sheet 1 of 1');
  // The book is drawn on its paper, with how much of the sheet it uses
  const readout = page.locator('.paper-readout');
  await expect(readout).toContainText('Your book: A7 · 7.4 × 10.5 cm');
  await expect(readout).toContainText('Paper: A4, 21 × 29.7 cm');
  await expect(readout).toContainText('Uses 100% of the width and 100% of the height of the A4 sheet');
  await expect(page.locator('.paper-view svg')).toBeVisible();
  // The paper type waits under Advanced
  await expect(page.locator('.paper-type-line')).toContainText('Printed on');
  await expect(page.getByRole('radiogroup', { name: 'Paper', exact: true })).toBeHidden();
  // The slider makes the book smaller; each step is applied when it is let go
  const slider = page.getByRole('slider', { name: 'Book size' });
  await expect(slider).toHaveAttribute('aria-valuetext', '7.4 × 10.5 cm');
  await slider.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(readout).toContainText('Your book: 7.4 × 10.4 cm');
  // the sizes between the largest page printed with crop marks and the pages that fill the sheet do not print
  await page.keyboard.press('ArrowLeft');
  await expect(readout).toContainText('Your book: 6.4 × 9 cm');
  await expect(page.locator('.book-summary')).toContainText('6.4 × 9 cm');
  await expect(readout).toContainText(/Uses 8\d% of the width/);
  // one step back with the undo button
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(readout).toContainText('Your book: 7.4 × 10.4 cm');
  await expect(page.getByRole('radiogroup', { name: 'Shape' }).getByRole('radio', { name: 'A sizes' })).toHaveAttribute('aria-checked', 'true');
  // Back to the size that fills the sheet
  await a7.click();
  await expect(readout).toContainText('Uses 100% of the width');
  // A size of your own says how big it can be on this paper
  await page.getByLabel('Page width in mm').fill('210');
  await page.getByLabel('Page height in mm').fill('297');
  await expect(page.getByRole('button', { name: 'Use this size' })).toBeDisabled();
  await expect(page.locator('.custom-reason')).toContainText('Too big for A4: 8 pages share one sheet');

  // On A3 the same zine fits twice: fill the sheet with two copies
  await chooseBook(page, { paperSize: 'A3' });
  await expect(a7).toHaveAttribute('aria-checked', 'true');
  await expect(a7).toContainText('2 per A3 sheet');
  await expect(readout).toContainText('Paper: A3, 29.7 × 42 cm');
  await expect(readout).toContainText('Room for 1 more copy on each sheet');
  await page.getByRole('button', { name: 'Fill the sheet: 2 copies on each A3' }).click();
  await expect(readout).toContainText('Uses 100% of the width and 100% of the height of the A3 sheet · 2 copies on each sheet');
  await expect(readout).not.toContainText('Room for');
  await expect(page.locator('.copies-count')).toHaveText('2 copies');
  await expect(page.locator('.book-preview')).toContainText('carries 2 zines');
  await expect(page.locator('.book-summary')).toContainText('2 copies');
  await page.getByRole('button', { name: 'Fewer copies' }).click();
  await expect(page.locator('.copies-count')).toHaveText('1 copy');

  // A booklet counts pages in fours, and keeps the size when it still prints
  await chooseBook(page, { kind: 'Folded booklet', paperSize: 'A4', paper: 'Office paper', size: '10.5 × 14.8 cm' });
  await expect(page.locator('.pages-row').first()).toContainText('In steps of 4');
  const before = Number((await page.locator('.pages-count').textContent())!.match(/\d+/)![0]);
  await page.getByRole('button', { name: 'More pages', exact: true }).click();
  await expect(page.locator('.pages-count')).toHaveText(`${before + 4} pages`);

  // The layout step follows the book
  await goStep(page, 'Layout');
  await expect(page.getByText('Page 1').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('two copies of a zine print side by side on one sheet', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New album' }).first().click();
  await page.getByRole('button', { name: 'Create album' }).click();
  await chooseBook(page, { kind: 'Zine from one sheet', paperSize: 'A3', size: '7.4 × 10.5 cm', copies: 2 });
  await goStep(page, 'Layout');
  await page.getByRole('radiogroup', { name: 'View' }).getByRole('radio', { name: 'Print sheet' }).click();
  // Each page appears twice on the sheet; picking page 7 outlines page 7 only, in both copies
  const slot = (n: number) => page.locator('.psv-slot.page', { has: page.locator('.psv-num', { hasText: new RegExp(`^${n}$`) }) });
  await expect(slot(7)).toHaveCount(2);
  await slot(7).first().click();
  await expect(page.locator('.psv-slot.page.current')).toHaveCount(2);
  await expect(slot(7).nth(1)).toHaveClass(/current/);
  await expect(slot(6).first()).not.toHaveClass(/current/);
});

test('a book set beyond the guided options shows a warning and a way back', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New album' }).first().click();
  await page.getByRole('button', { name: 'Create album' }).click();
  await chooseBook(page, { kind: 'Zine from one sheet', paperSize: 'A4', size: '7.4 × 10.5 cm' });
  await expect(page.locator('.banner.warn')).toHaveCount(0);
  // Advanced: an exact size that no zine on A4 can hold
  await page.locator('details.book-advanced summary').click();
  await page.getByRole('button', { name: 'Exact size, margins and bleed' }).click();
  const dialog = page.locator('.dialog');
  await dialog.getByLabel(/Page width/).fill('297');
  await dialog.getByLabel(/Page width/).blur();
  await dialog.getByLabel(/Page height/).fill('210');
  await dialog.getByLabel(/Page height/).blur();
  await dialog.locator('footer').getByRole('button', { name: 'Apply' }).click();
  await expect(page.locator('.banner.warn')).toContainText(/do not fit on A4/);
  // Choosing a size from the step clears it
  await page.getByRole('radiogroup', { name: 'Page orientation' }).getByRole('radio', { name: 'Portrait' }).click();
  await page.getByRole('radiogroup', { name: 'Page size' }).getByRole('radio', { name: /^7.4 × 10.5 cm,/ }).click();
  await expect(page.locator('.banner.warn')).toHaveCount(0);
});

test('the size slider redraws the paper while dragging and applies the size when let go', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New album' }).first().click();
  await page.getByRole('button', { name: 'Create album' }).click();
  await chooseBook(page, { kind: 'Zine from one sheet' });
  const slider = page.getByRole('slider', { name: 'Book size' });
  await slider.focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.book-summary')).toContainText('6.2 × 8.8 cm');
  // a drag with the mouse, let go once
  const box = (await slider.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 4, box.y + box.height / 2, { steps: 8 });
  await expect(page.locator('.paper-readout')).toContainText('Your book: 4.5 × 6.4 cm');
  await expect(page.locator('.book-summary')).toContainText('6.2 × 8.8 cm');
  await page.mouse.up();
  await expect(page.locator('.book-summary')).toContainText('4.5 × 6.4 cm');
});
