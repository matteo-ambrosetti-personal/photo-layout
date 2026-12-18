import { expect, test, type Page } from '@playwright/test';
import { pickerMockScript, tiffBase64, writeFixtures } from './fixtures';
import { chooseBook, goStep, importAndPickAll } from './steps';

async function booklet(page: Page) {
  await page.addInitScript(pickerMockScript);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.evaluate(writeFixtures, tiffBase64(1200, 800));
  await page.getByRole('button', { name: 'New album' }).first().click();
  await page.getByRole('button', { name: 'Create album' }).click();
  await importAndPickAll(page);
  await chooseBook(page, { kind: 'Folded booklet', paperSize: 'A4', size: '14.8 × 21 cm', pages: 8 });
  await goStep(page, 'Layout');
}

type Store = { getState(): { project: { sheets: { kind: string; regions: { background: string }[] }[] } } };

/** The background of every page, read from the app's own store (the dev server serves it by path). */
const backgrounds = (page: Page) =>
  page.evaluate(async () => {
    const path = '/src/store/projectStore.ts';
    const { useProjectStore } = (await import(/* @vite-ignore */ path)) as { useProjectStore: Store };
    return useProjectStore
      .getState()
      .project.sheets.filter((s) => s.kind === 'page')
      .flatMap((s) => s.regions.map((r) => r.background));
  });

test('Layout: a background for the whole book, the full-screen preview and panels that keep their size', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await booklet(page);

  // Background from the toolbar: this page, then the whole book
  const toolbar = page.locator('.canvas-toolbar');
  await toolbar.getByRole('button', { name: 'Background' }).click();
  const pop = page.getByRole('dialog', { name: 'Page background' });
  await expect(pop).toBeVisible();
  await pop.getByRole('radiogroup', { name: 'Apply background to' }).getByRole('radio', { name: 'This page' }).click();
  await pop.getByRole('button', { name: 'Background #ece4d4' }).click();
  expect((await backgrounds(page)).filter((b) => b === '#ece4d4')).toHaveLength(1);
  await pop.getByRole('radiogroup', { name: 'Apply background to' }).getByRole('radio', { name: 'Whole book' }).click();
  await pop.getByRole('button', { name: 'Background #111111' }).click();
  expect(new Set(await backgrounds(page))).toEqual(new Set(['#111111']));
  // one step to undo, and the popover closes with Esc
  await page.keyboard.press('Escape');
  await expect(pop).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  expect((await backgrounds(page)).filter((b) => b === '#ece4d4')).toHaveLength(1);
  // the inspector uses the same choice
  await expect(page.locator('.inspector').getByRole('radiogroup', { name: 'Apply background to' }).getByRole('radio', { name: 'Whole book' })).toHaveAttribute('aria-checked', 'true');

  // Photo adjustments fold away, and stay open once opened
  await page.locator('.thumb[data-photo="port.jpg"]').dblclick();
  await page.locator('.canvas-stage .frame').first().click();
  const adjust = page.locator('details.adjust-photo');
  await expect(page.getByRole('slider', { name: 'Brightness' })).toBeHidden();
  await adjust.locator('summary').click();
  await expect(page.getByRole('slider', { name: 'Brightness' })).toBeVisible();

  // Full-screen preview: one page at a time or spreads, keys to turn, Esc to close
  await toolbar.getByRole('button', { name: 'Preview' }).click();
  const preview = page.getByRole('dialog', { name: 'Book preview' });
  await expect(preview).toBeVisible();
  await preview.getByRole('radiogroup', { name: 'Show' }).getByRole('radio', { name: 'One page' }).click();
  const count = preview.locator('.fp-count');
  await expect(count).toHaveText('Page 1 · 1 of 8');
  await page.keyboard.press('ArrowRight');
  await expect(count).toHaveText('Page 2 · 2 of 8');
  await page.keyboard.press('End');
  await expect(count).toHaveText('Page 8 · 8 of 8');
  await page.keyboard.press('Home');
  await expect(count).toHaveText('Page 1 · 1 of 8');
  // the page under the preview did not move
  await expect(page.locator('.canvas-toolbar strong').first()).toHaveText('Page 1');
  await preview.getByRole('radiogroup', { name: 'Show' }).getByRole('radio', { name: 'Spreads' }).click();
  await expect(count).toHaveText('Opening 1 of 5');
  await page.keyboard.press('ArrowRight');
  await expect(count).toHaveText('Opening 2 of 5');
  await expect(preview.locator('.fb-label')).toHaveText('Pages 2-3');
  await page.keyboard.press('Escape');
  await expect(preview).toHaveCount(0);
  // P opens it again
  await page.locator('.canvas-stage').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('p');
  await expect(preview).toBeVisible();
  await preview.getByRole('button', { name: 'Close preview' }).click();
  await expect(preview).toHaveCount(0);

  // The inspector is wider after dragging its edge, and stays so after a reload
  const inspector = page.locator('.inspector');
  const w0 = (await inspector.boundingBox())!.width;
  const edge = page.getByRole('separator', { name: 'Inspector width' });
  const e = (await edge.boundingBox())!;
  await page.mouse.move(e.x + e.width / 2, e.y + 200);
  await page.mouse.down();
  await page.mouse.move(e.x + e.width / 2 - 100, e.y + 200, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => Math.round((await inspector.boundingBox())!.width)).toBe(Math.round(w0 + 100));
  await page.reload();
  await expect.poll(async () => Math.round((await page.locator('.inspector').boundingBox())!.width)).toBe(Math.round(w0 + 100));
  // a double-click gives it its usual size back
  await page.getByRole('separator', { name: 'Inspector width' }).dblclick();
  await expect.poll(async () => Math.round((await page.locator('.inspector').boundingBox())!.width)).toBe(Math.round(w0));
  expect(errors).toEqual([]);
});
