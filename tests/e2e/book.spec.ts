import { expect, test } from '@playwright/test';
import { chooseBook, goStep } from './steps';

test('book step offers only books that print, and says how to fix the rest', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'New album' }).first().click();
  // A new album asks only for a name
  await expect(page.getByLabel('Name')).toBeVisible();
  await expect(page.getByLabel('How will it be made?')).toHaveCount(0);
  await page.getByRole('button', { name: 'Create album' }).click();
  await expect(page).toHaveURL(/#\/p\/[^/]+\/photos$/);

  // A4 landscape pages: fine for a lab book, too big for a zine folded from one sheet
  await chooseBook(page, { shape: 'A4 shape', landscape: true, size: '29.7 × 21 cm' });
  const zine = page.locator('.kind-card', { has: page.locator('b', { hasText: 'Zine from one sheet' }) });
  await expect(zine).toHaveClass(/blocked/);
  await expect(zine.locator('.kind-main')).toBeDisabled();
  await expect(zine).toContainText(/Too big/);
  // One click makes it work at the largest size that does
  await zine.getByRole('button', { name: 'Use A7 · 10.5 × 7.4 cm instead' }).click();
  await expect(zine.locator('.kind-main')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('radio', { name: /10.5 × 7.4 cm/ })).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.pages-row')).toContainText('8 pages');
  await expect(page.getByRole('button', { name: 'More pages', exact: true })).toHaveCount(0);
  await expect(page.locator('.banner.warn')).toHaveCount(0);
  await expect(page.locator('.sheet-nav')).toContainText('Sheet 1 of 1');

  // Larger sizes are disabled for the zine, with the reason
  const a4 = page.getByRole('radio', { name: /29.7 × 21 cm/ });
  await expect(a4).toBeDisabled();
  await expect(a4).toContainText('Too big for zine from one sheet');

  // A booklet counts pages in fours
  await chooseBook(page, { shape: 'A4 shape', size: '10.5 × 14.8 cm', kind: 'Folded booklet', paper: 'Office paper' });
  await expect(page.locator('.pages-row')).toContainText('In steps of 4');
  const before = Number((await page.locator('.pages-count').textContent())!.match(/\d+/)![0]);
  await page.getByRole('button', { name: 'More pages', exact: true }).click();
  await expect(page.locator('.pages-count')).toHaveText(`${before + 4} pages`);

  // The layout step follows the book
  await goStep(page, 'Layout');
  await expect(page.getByText('Page 1').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('a book set beyond the guided options shows a warning and a way back', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New album' }).first().click();
  await page.getByRole('button', { name: 'Create album' }).click();
  await chooseBook(page, { shape: 'A4 shape', size: '7.4 × 10.5 cm', kind: 'Zine from one sheet' });
  await expect(page.locator('.banner.warn')).toHaveCount(0);
  // Advanced: an exact size that no zine sheet can hold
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
  await page.getByRole('radio', { name: /7.4 × 10.5 cm/ }).click();
  await expect(page.locator('.banner.warn')).toHaveCount(0);
});
