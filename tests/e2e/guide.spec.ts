import { goStep } from './steps';
import { expect, test, type Page } from '@playwright/test';

// WebGL in headless Chromium needs the software rasteriser
test.use({ launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } });

/** Share of the canvas covered by light paper-coloured pixels (the background and table are dark). */
async function paperShare(page: Page, label: string | RegExp): Promise<number> {
  const canvas = page.getByLabel(label);
  await expect(canvas).toBeVisible();
  return canvas.evaluate((el) => {
    const c = el as HTMLCanvasElement;
    const tmp = document.createElement('canvas');
    tmp.width = c.width;
    tmp.height = c.height;
    const g = tmp.getContext('2d')!;
    g.drawImage(c, 0, 0);
    const d = g.getImageData(0, 0, tmp.width, tmp.height).data;
    let light = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 450) light++;
    return light / (d.length / 4);
  });
}

test('technique guide: catalogue, 3D steps, 3D book and 2D sheets', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'Binding techniques' }).click();
  await expect(page.getByRole('heading', { name: 'Bookbinding techniques' })).toBeVisible();
  await expect(page.locator('.project-card')).toHaveCount(14);

  await page.locator('.project-card', { hasText: 'Saddle stitch' }).click();
  await expect(page).toHaveURL(/#\/guide\/saddle$/);
  await expect(page.getByText('Showing a sample book')).toBeVisible();

  // Step by step: pause, jump to a step, the caption and the animation follow
  await page.getByRole('button', { name: 'Pause' }).click();
  const steps = page.locator('.step-list button');
  expect(await steps.count()).toBeGreaterThanOrEqual(5);
  await steps.filter({ hasText: 'Nest the sheets' }).click();
  await expect(page.locator('.guide-steps .card strong')).toContainText('Nest the sheets');
  await expect.poll(() => paperShare(page, /^Animation: Nest the sheets/), { timeout: 20_000 }).toBeGreaterThan(0.01);
  await page.getByRole('button', { name: 'Next step' }).click();
  await expect(page.locator('.step-list button.active')).not.toContainText('Nest the sheets');
  await page.getByRole('radio', { name: 'Diagram' }).click();
  await expect(page.locator('.step-diagram svg')).toBeVisible();

  // 3D book and its exploded view
  await page.getByRole('tab', { name: '3D', exact: true }).click();
  await expect.poll(() => paperShare(page, '3D view of the book'), { timeout: 20_000 }).toBeGreaterThan(0.02);
  await page.getByRole('tab', { name: 'Exploded 3D' }).click();
  await expect.poll(() => paperShare(page, '3D view of the book'), { timeout: 20_000 }).toBeGreaterThan(0.02);

  // 2D printed sheets and the cross-section
  await page.getByRole('tab', { name: 'Printed sheets (2D)' }).click();
  await expect(page.locator('.imposition-preview svg').first()).toBeVisible();
  await page.getByRole('tab', { name: 'Exploded 2D' }).click();
  await expect(page.locator('.imposition-preview svg')).toBeVisible();

  // Another family through the technique picker (the chosen view stays, to compare techniques)
  await page.getByLabel('Technique').selectOption('accordion');
  await expect(page).toHaveURL(/#\/guide\/accordion$/);
  await expect(page.getByRole('heading', { name: 'Accordion / concertina' })).toBeVisible();
  await expect(page.locator('.imposition-preview svg')).toBeVisible();
  await page.getByRole('tab', { name: 'Step by step' }).click();
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.locator('.step-list button', { hasText: 'Fold back and forth' }).click();
  await expect.poll(() => paperShare(page, /^Animation: Fold back and forth/), { timeout: 20_000 }).toBeGreaterThan(0.01);
  expect(errors).toEqual([]);
});

test('guide for a project opens from Print & bind and uses its pages', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'New album' }).first().click();
  await page.getByLabel('How will it be made?').selectOption('japanese-fold');
  await page.getByLabel('Pages', { exact: true }).fill('12');
  await page.getByLabel('Pages', { exact: true }).blur();
  await page.getByRole('button', { name: 'Create album' }).click();
  await goStep(page, 'Print & make');
  await page.getByRole('button', { name: 'Open the steps' }).click();
  await expect(page).toHaveURL(/#\/p\/[^/]+\/guide\/japanese-fold$/);
  await expect(page.getByText(/with this technique/)).toBeVisible();
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.locator('.step-list button', { hasText: 'Print the sheets' }).click();
  await expect(page.locator('.guide-steps .card')).toContainText(/Print 6 sheets on one side/);
  await expect.poll(() => paperShare(page, /^Animation: Print the sheets/), { timeout: 20_000 }).toBeGreaterThan(0.01);
  // back to the Print & make step
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/#\/p\/[^/]+\/print$/);
  await expect(page.locator('.stepper .step.active')).toContainText('Print & make');
  expect(errors).toEqual([]);
});
