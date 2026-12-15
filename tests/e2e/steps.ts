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

/** Open every print setting (the production dialog) from the Book step's Advanced section. */
export async function openProduction(page: Page) {
  await goStep(page, 'Book');
  const advanced = page.locator('details.book-advanced');
  if (!(await advanced.evaluate((d: HTMLDetailsElement) => d.open))) await advanced.locator('summary').click();
  await page.getByRole('button', { name: 'All print settings' }).click();
}

export interface BookPick {
  /** Shape card text, such as 'Square', '3:2' or 'A4 shape'. */
  shape: string;
  landscape?: boolean;
  /** Size card dimensions, such as '14.8 × 21 cm' or '10 × 15 cm'. */
  size?: string;
  /** Or a custom short side in mm. */
  shortSide?: number;
  /** Card name, such as 'Folded booklet' or 'Photo paper, one side'. */
  kind?: string;
  /** One of the card's options, such as 'Glued spine'. */
  option?: string;
  /** Paper card label, such as 'Office paper'. */
  paper?: string;
  pages?: number;
}

/** Choose the book on the Book step, in the order the step asks: shape, size, how it is made, paper, pages. */
export async function chooseBook(page: Page, b: BookPick) {
  await goStep(page, 'Book');
  await page.getByRole('radiogroup', { name: 'Page shape' }).getByRole('radio', { name: b.shape }).click();
  if (b.shape !== 'Square')
    await page
      .getByRole('radiogroup', { name: 'Orientation' })
      .getByRole('radio', { name: b.landscape ? 'Landscape' : 'Portrait' })
      .click();
  if (b.size) {
    const size = page.getByRole('radiogroup', { name: 'Page size' }).getByRole('radio', { name: b.size });
    await size.click();
    await expect(size).toHaveAttribute('aria-checked', 'true');
  } else if (b.shortSide) {
    await page.getByLabel('Short side in mm').fill(String(b.shortSide));
    await page.getByRole('button', { name: 'Use this size' }).click();
  }
  if (b.kind) {
    const card = page.locator('.kind-card', { has: page.locator('b', { hasText: b.kind }) }).locator('.kind-main');
    await card.click();
    await expect(card).toHaveAttribute('aria-pressed', 'true');
  }
  if (b.option) {
    const opt = page.getByRole('radiogroup', { name: `${b.kind} options` }).getByRole('radio', { name: b.option });
    await opt.click();
    await expect(opt).toHaveAttribute('aria-checked', 'true');
  }
  if (b.paper) {
    const paper = page.getByRole('radiogroup', { name: 'Paper' }).getByRole('radio', { name: new RegExp(`^${b.paper}`) });
    await paper.click();
    await expect(paper).toHaveAttribute('aria-checked', 'true');
  }
  if (b.pages) {
    const count = page.locator('.pages-count');
    for (let i = 0; i < 200; i++) {
      const n = Number((await count.textContent())!.match(/\d+/)![0]);
      if (n === b.pages) break;
      await page.getByRole('button', { name: n > b.pages ? 'Fewer pages' : 'More pages', exact: true }).click();
      await expect(count).not.toHaveText(`${n} pages`);
    }
    await expect(count).toHaveText(`${b.pages} pages`);
  }
}

/** Open the export dialog from the Print & make step. */
export async function openExport(page: Page) {
  await goStep(page, 'Print & make');
  await page.getByRole('button', { name: 'Proof, layout manifest or backup...' }).click();
}
