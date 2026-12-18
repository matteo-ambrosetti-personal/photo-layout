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

/** Open the paper type in the Book step's Paper section (it stays folded until wanted). */
export async function openPaperType(page: Page) {
  const change = page.getByRole('button', { name: 'Change the paper type' });
  if (await change.count()) await change.click();
  await expect(page.getByRole('radiogroup', { name: 'Paper', exact: true })).toBeVisible();
}

export interface BookPick {
  /** Design card name, such as 'Folded booklet', 'Zine from one sheet' or 'Lab photo book'. */
  kind?: string;
  /** One of the design's options, such as 'Glued spine'. */
  option?: string;
  /** Paper size card, such as 'A4' or 'A3'. */
  paperSize?: string;
  /** Paper type label, such as 'Office paper'. */
  paper?: string;
  orientation?: 'Portrait' | 'Landscape' | 'Square';
  /** Quick-pick size, such as '14.8 × 21 cm'. */
  size?: string;
  /** Or a page size of your own, in mm. */
  custom?: { w: number; h: number };
  pages?: number;
  copies?: number;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Choose the book on the Book step, in the order the step asks: design, paper, size, pages and copies. */
export async function chooseBook(page: Page, b: BookPick) {
  await goStep(page, 'Book');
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
  if (b.paperSize) {
    const card = page.getByRole('radiogroup', { name: 'Paper size' }).getByRole('radio', { name: new RegExp(`^${escapeRe(b.paperSize)},`) });
    await card.click();
    await expect(card).toHaveAttribute('aria-checked', 'true');
  }
  if (b.paper) {
    await openPaperType(page);
    const paper = page.getByRole('radiogroup', { name: 'Paper', exact: true }).getByRole('radio', { name: new RegExp(`^${escapeRe(b.paper)}`) });
    await paper.click();
    await expect(paper).toHaveAttribute('aria-checked', 'true');
  }
  if (b.orientation) await page.getByRole('radiogroup', { name: 'Page orientation' }).getByRole('radio', { name: b.orientation }).click();
  if (b.size) {
    const size = page.getByRole('radiogroup', { name: 'Page size' }).getByRole('radio', { name: new RegExp(`^${escapeRe(b.size)}`) });
    await size.click();
    await expect(size).toHaveAttribute('aria-checked', 'true');
  } else if (b.custom) {
    await page.getByLabel('Page width in mm').fill(String(b.custom.w));
    await page.getByLabel('Page height in mm').fill(String(b.custom.h));
    await page.getByRole('button', { name: 'Use this size' }).click();
  }
  if (b.pages) await stepTo(page, '.pages-count', 'pages', b.pages);
  if (b.copies) await stepTo(page, '.copies-count', 'copies', b.copies);
}

/** Clicks "Fewer ..." / "More ..." until a counter shows the wanted number. */
async function stepTo(page: Page, selector: string, what: 'pages' | 'copies', want: number) {
  const count = page.locator(selector);
  for (let i = 0; i < 200; i++) {
    const n = Number((await count.textContent())!.match(/\d+/)![0]);
    if (n === want) break;
    await page.getByRole('button', { name: n > want ? `Fewer ${what}` : `More ${what}`, exact: true }).click();
    await expect(count).not.toHaveText(new RegExp(`^${n} `));
  }
  await expect(count).toHaveText(new RegExp(`^${want} `));
}

/** The album check pops up on Print & make when something would print wrong: close it. */
export async function closeChecks(page: Page) {
  const checks = page.getByRole('dialog', { name: 'Check the album' });
  if (await checks.count()) {
    await page.keyboard.press('Escape');
    await expect(checks).toHaveCount(0);
  }
}

/**
 * Open the export dialog on one file from the Print & make step: a button such as
 * 'Printed sheets PDF', or one under "Other files" (past "Export anyway" when the check found errors).
 */
export async function openExport(page: Page, title: string) {
  await goStep(page, 'Print & make');
  await closeChecks(page);
  const button = page.locator('.export-card, .other-file').filter({ has: page.getByText(title, { exact: true }) });
  if (!(await button.isVisible())) await page.locator('.other-files > summary').click();
  await button.click();
  const anyway = page.getByRole('dialog', { name: 'Check the album' }).getByRole('button', { name: 'Export anyway' });
  const dialog = page.getByRole('dialog', { name: `Export: ${title}` });
  await expect(anyway.or(dialog)).toBeVisible();
  if (await anyway.count()) await anyway.click();
  await expect(dialog).toBeVisible();
}

/** Open the export dialog's options (range, resolution, bleed), folded away by default. */
export async function exportOptions(page: Page) {
  const details = page.getByRole('dialog').locator('details.export-options');
  if ((await details.getAttribute('open')) === null) await details.locator('> summary').click();
  await expect(details).toHaveAttribute('open', '');
}
