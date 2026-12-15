import { expect, type Page } from '@playwright/test';

/** Click a step in the top bar: 'Photos', 'Book', 'Layout' or 'Print & make'. */
export async function goStep(page: Page, name: 'Photos' | 'Book' | 'Layout' | 'Print & make') {
  await page.locator('.stepper .step', { hasText: name }).click();
  await expect(page.locator('.stepper .step.active')).toContainText(name);
}

/** On the Photos step: link the fixture folder and use every photo. */
export async function importAndPickAll(page: Page, count = 4) {
  await page.getByRole('button', { name: 'Add photos' }).first().click();
  await page.getByRole('button', { name: /Link a folder/ }).click();
  await expect(page.locator('.pcell')).toHaveCount(count);
  await expect(page.locator('.toast')).toContainText(`${count} photos added`);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Use all shown' }).click();
  await expect(page.locator('.pcell.picked')).toHaveCount(count);
}

/** Open "How it is made" (the production settings) from the Book step. */
export async function openProduction(page: Page) {
  await goStep(page, 'Book');
  await page.locator('.step-card', { hasText: 'How it is made' }).getByRole('button', { name: 'Change' }).click();
}

/** Open the export dialog from the Print & make step. */
export async function openExport(page: Page) {
  await goStep(page, 'Print & make');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
}
