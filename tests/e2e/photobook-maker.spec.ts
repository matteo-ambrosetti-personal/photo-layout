import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

test.use({ baseURL: 'http://localhost:5174/' });

const COLOURS = ['#e03030', '#30b040', '#3050e0', '#e0c020', '#b030c0', '#20b0b0', '#e07020', '#707070'];

/** One plain colour per photo, so a printed page can be recognised by its colour. */
async function photos(page: Page, n: number, w = 1500, h = 1000) {
  const data = await page.evaluate(
    async ({ colours, w: W, h: H }) =>
      Promise.all(
        colours.map(async (c) => {
          const cv = new OffscreenCanvas(W, H);
          const g = cv.getContext('2d')!;
          g.fillStyle = c;
          g.fillRect(0, 0, W, H);
          const bytes = new Uint8Array(await (await cv.convertToBlob({ type: 'image/jpeg', quality: 0.95 })).arrayBuffer());
          return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));
        }),
      ),
    { colours: COLOURS.slice(0, n), w, h },
  );
  return data.map((b64, i) => ({ name: `photo-${i + 1}.jpg`, mimeType: 'image/jpeg', buffer: Buffer.from(b64, 'base64') }));
}

async function add(page: Page, n: number) {
  await page.getByTestId('file-input').first().setInputFiles(await photos(page, n));
  await expect(page.getByText(new RegExp(`^${n} photos?`))).toBeVisible({ timeout: 20_000 });
}

async function download(page: Page, button: string) {
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60_000 }), page.getByRole('button', { name: button, exact: true }).click()]);
  const path = join(mkdtempSync(join(tmpdir(), 'zine-')), d.suggestedFilename());
  await d.saveAs(path);
  return path;
}

/** Colour at a point of a printed side, as fractions of the sheet. */
function sampler(pdf: string, pageNo: number) {
  const out = pdf.replace(/\.pdf$/, `-${pageNo}`);
  execFileSync('pdftoppm', ['-r', '40', '-f', String(pageNo), '-l', String(pageNo), '-singlefile', pdf, out]);
  const ppm = readFileSync(`${out}.ppm`);
  const [, w, h] = ppm.subarray(0, 30).toString('latin1').match(/^P6\s+(\d+)\s+(\d+)\s+255\s/)!;
  const head = ppm.length - Number(w) * Number(h) * 3;
  return (x: number, y: number) => {
    const o = head + (Math.floor(y * Number(h)) * Number(w) + Math.floor(x * Number(w))) * 3;
    return [ppm[o], ppm[o + 1], ppm[o + 2]];
  };
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) < 14);
const hasPoppler = (() => {
  try {
    execFileSync('pdftoppm', ['-v'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

const view = (page: Page, name: string) => page.getByRole('radio', { name, exact: true }).check();
const open = async (page: Page, name: string) => {
  await view(page, 'Pages');
  await page.getByRole('button', { name, exact: true }).click();
  await view(page, 'Single page');
};
const pickDesign = async (page: Page, name: string) => {
  await page.getByRole('button', { name: 'Photobook design' }).click();
  await page.getByRole('radio', { name, exact: true }).check();
  await page.keyboard.press('Escape');
};
const words = (page: Page) => page.getByRole('textbox', { name: 'Words', exact: true });

test.beforeEach(async ({ page }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Photobook Maker' })).toBeVisible();
});

test('photos fill the mini zine and print where the folds need them', async ({ page }) => {
  test.skip(!hasPoppler, 'needs pdftoppm');
  await add(page, 8);
  const pdf = await download(page, 'Download PDF');
  expect(readFileSync(pdf).toString('latin1')).toContain('/PrintScaling /None');
  const at = sampler(pdf, 1);
  [[5, 4, 3, 2], [6, 7, 8, 1]].forEach((row, r) => row.forEach((p, c) => expect(near(at((c + 0.5) / 4, (r + 0.5) / 2), rgb(COLOURS[p - 1])), `page ${p}`).toBe(true)));
  // the white border, and the cut in the middle of the sheet only
  expect(near(at(0.01, 0.25), [255, 255, 255])).toBe(true);
});

test('work is still there after closing the page', async ({ page }) => {
  await add(page, 3);
  await open(page, 'Front');
  const title = page.getByRole('textbox', { name: 'Title', exact: true });
  await title.fill('Roma, di notte');
  await page.waitForTimeout(500);
  await page.reload();
  await view(page, 'Single page');
  await expect(title).toHaveValue('Roma, di notte');
  await view(page, 'Pages');
  await expect(page.getByText('3 photos')).toBeVisible();
});

test('one photo across two pages, and a poster on the back', async ({ page }) => {
  test.skip(!hasPoppler, 'needs pdftoppm');
  await add(page, 8);
  await open(page, 'Page 2');
  await page.getByRole('button', { name: 'Across both pages' }).click();
  await page.getByRole('button', { name: 'Poster on the back' }).click();
  await page.getByRole('navigation', { name: 'All pages' }).getByRole('button', { name: 'Poster' }).click();
  await expect(page.getByRole('heading', { name: 'Poster' })).toBeVisible();
  if (!(await page.getByRole('button', { name: 'Use photo-3.jpg' }).isVisible())) await page.getByRole('button', { name: 'Change the photo' }).click();
  await page.getByRole('button', { name: 'Use photo-3.jpg' }).click();
  const pdf = await download(page, 'Download PDF');
  const front = sampler(pdf, 1);
  expect(near(front(0.875, 0.25), rgb(COLOURS[1]))).toBe(true); // page 2
  expect(near(front(0.625, 0.25), rgb(COLOURS[1]))).toBe(true); // page 3 carries on
  expect(near(front(0.75, 0.25), rgb(COLOURS[1]))).toBe(true); // no gap at the fold
  expect(near(sampler(pdf, 2)(0.5, 0.5), rgb(COLOURS[2]))).toBe(true);
});

test('several photos on one page print where the layout puts them', async ({ page }) => {
  test.skip(!hasPoppler, 'needs pdftoppm');
  await add(page, 8);
  await open(page, 'Page 7');
  await page.getByRole('radio', { name: '4', exact: true }).check();
  await page.getByLabel('Single page').getByRole('img').click({ position: { x: 20, y: 20 } });
  const at = sampler(await download(page, 'Download PDF'), 1);
  expect(near(at(0.25 + 0.06, 0.6), rgb(COLOURS[6]))).toBe(true); // its own photo, in the first place
  await expect(page.getByRole('navigation', { name: 'All pages' }).getByRole('button')).toHaveText(['Front', '2', '3', '4', '5', '6', '7', 'Back']);
});

const DESIGNS = ['Mini zine', 'Folded card', 'Six-page zigzag', 'Quarto', 'Ten-page zigzag', 'Minibook', 'Snake book', 'Stapled booklet', 'Pocket booklet', 'Wide booklet', 'Square booklet', 'Tall leaflet', 'Accordion', 'Large accordion', 'Flat photo book', 'Japanese fold', 'Side-bound book', 'Small side-bound book'];
for (const designs of [DESIGNS.slice(0, 6), DESIGNS.slice(6, 12), DESIGNS.slice(12)])
test(`${designs[0]} to ${designs.at(-1)}: a PDF, a JPG and a practice sheet`, async ({ page }) => {
  test.setTimeout(180_000);
  await add(page, 8);
  for (const name of designs) {
    await pickDesign(page, name);
    const pdf = await download(page, 'Download PDF');
    expect(readFileSync(pdf).subarray(0, 5).toString()).toBe('%PDF-');
    await download(page, 'JPG');
    await page.getByRole('button', { name: 'How to fold' }).click();
    await download(page, 'Download a practice sheet');
    await page.getByRole('button', { name: 'Close' }).click();
  }
});

test('a file that is not a photo says so and leaves the rest alone', async ({ page }) => {
  const good = await photos(page, 1);
  const bad = join(mkdtempSync(join(tmpdir(), 'zine-')), 'broken.jpg');
  writeFileSync(bad, 'not a picture');
  await page.getByTestId('file-input').first().setInputFiles([{ name: 'broken.jpg', mimeType: 'image/jpeg', buffer: readFileSync(bad) }, ...good]);
  await expect(page.getByText('Could not open broken.jpg.')).toBeVisible();
  await expect(page.getByText('1 photo', { exact: true })).toBeVisible();
});

test('dragging a page onto another trades their photos', async ({ page }) => {
  await add(page, 4);
  const src = (name: string) => page.getByRole('button', { name, exact: true }).locator('image').first().getAttribute('href');
  const [two, four] = [await src('Page 2'), await src('Page 4')];
  await page.getByRole('button', { name: 'Page 2', exact: true }).dragTo(page.getByRole('button', { name: 'Page 4', exact: true }));
  expect(await src('Page 4')).toBe(two);
  expect(await src('Page 2')).toBe(four);
});

test('fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await add(page, 8);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await open(page, 'Page 2');
  await words(page).fill('Rome');
  await expect(page.getByRole('img', { name: /^Page 2/ })).toContainText('Rome');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('a photo across two pages gives the hidden one back', async ({ page }) => {
  await add(page, 8);
  await open(page, 'Page 3');
  const bar = page.getByRole('navigation', { name: 'All pages' });
  const src = (name: string) => bar.getByRole('button', { name, exact: true }).locator('image').first().getAttribute('href');
  const [two, three] = [await src('Page 2'), await src('Page 3')];
  const across = page.getByRole('button', { name: 'Across both pages' });
  await across.click();
  expect([await src('Page 2'), await src('Page 3')]).toEqual([three, three]);
  await across.click();
  expect([await src('Page 2'), await src('Page 3')]).toEqual([two, three]);
  await across.click();
  await page.getByRole('button', { name: 'Take the photo out' }).click();
  expect(await src('Page 2')).toBe(two);
});

test('page colour, border and a full page photo reach the print', async ({ page }) => {
  test.skip(!hasPoppler, 'needs pdftoppm');
  await add(page, 8);
  await page.getByRole('button', { name: 'Background colour' }).click();
  await page.getByRole('button', { name: 'Background: Black' }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Border', exact: true }).click();
  await page.getByRole('textbox', { name: 'Border, %' }).fill('20');
  await page.keyboard.press('Escape');
  await open(page, 'Page 6');
  await page.getByRole('radio', { name: 'Fill the full page' }).check();
  const at = sampler(await download(page, 'Download PDF'), 1);
  const middle = 0.75;
  expect(near(at(0.25 + 0.03, middle), rgb('#111111'))).toBe(true); // page 7, inside the wide border
  expect(near(at(0.375, middle), rgb(COLOURS[6]))).toBe(true);
  expect(near(at(0.03, middle), rgb(COLOURS[5]))).toBe(true); // page 6, to the edge
});

test('folding lines print on the back only when asked', async ({ page }) => {
  test.skip(!hasPoppler, 'needs pdftoppm');
  const sides = (pdf: string) => Number(/Pages:\s+(\d+)/.exec(execFileSync('pdfinfo', [pdf]).toString())![1]);
  await add(page, 8);
  expect(sides(await download(page, 'Download PDF'))).toBe(1);
  await page.getByRole('button', { name: 'Folding lines' }).click();
  await page.getByRole('radio', { name: 'On the back' }).check();
  expect(sides(await download(page, 'Download PDF'))).toBe(2);
});

test('the book view turns page by page', async ({ page }) => {
  await add(page, 8);
  await page.getByRole('radio', { name: 'Book', exact: true }).check();
  const book = page.getByRole('region', { name: 'The finished book' });
  await expect(book.getByText('Front')).toBeVisible();
  for (const name of ['Pages 2 and 3', 'Pages 4 and 5', 'Pages 6 and 7', 'Back']) {
    await page.waitForTimeout(700);
    await page.keyboard.press('ArrowRight');
    await expect(book.getByText(name)).toBeVisible();
  }
  await expect(page.getByRole('button', { name: 'Next pages' })).toBeDisabled({ timeout: 3000 });
});

test('symbols say what they do on hover', async ({ page }) => {
  await page.getByRole('button', { name: 'Paper thickness' }).hover();
  await expect(page.getByText('Moves the pictures and the folds to make up for it')).toBeVisible();
});

test('menus open beside the button they come from', async ({ page }) => {
  for (const name of ['Paper size', 'Automatic numbers', 'Folding lines']) {
    const button = page.getByRole('button', { name, exact: true });
    await button.click();
    const [b, f] = [(await button.boundingBox())!, (await page.locator('.flyout').boundingBox())!];
    expect(f.y).toBeLessThanOrEqual(b.y + 1);
    expect(f.y + f.height).toBeGreaterThan(b.y + b.height / 2);
    expect(f.x).toBeGreaterThan(b.x + b.width);
    await page.keyboard.press('Escape');
  }
});

test('the printed sheet shows how far the paper moves each page', async ({ page }) => {
  await add(page, 8);
  await page.getByRole('button', { name: 'Paper thickness' }).click();
  await page.getByRole('button', { name: 'See the shift' }).click();
  await expect(page.locator('.push')).toHaveCount(8);
  await expect(page.locator('.push').filter({ hasText: '0.27 mm' })).toHaveCount(1);
  // Heavier paper moves more. 160 g/m² of plain paper is twice as thick as 80.
  await page.getByRole('textbox', { name: 'Paper weight' }).fill('160');
  await expect(page.getByRole('textbox', { name: 'Paper thickness' })).toHaveValue('0.2');
  await expect(page.locator('.push').filter({ hasText: '0.55 mm' })).toHaveCount(1);
  await expect(page.getByText(/times larger/)).toBeVisible();
});

test('several projects live side by side', async ({ page, context }) => {
  await add(page, 3);
  await open(page, 'Front');
  await page.getByRole('textbox', { name: 'Title', exact: true }).fill('Roma');
  await page.getByRole('button', { name: 'New book' }).click();
  await expect(page.getByRole('heading', { name: /Add your photos/ })).toBeVisible();
  await add(page, 2);
  await page.getByRole('button', { name: /^Projects/ }).click();
  await page.getByRole('textbox', { name: 'Name of Untitled book' }).fill('Milano');
  await page.getByRole('button', { name: 'Open Roma' }).click();
  await expect(page.getByText('3 photos', { exact: true })).toBeVisible();
  // A second tab opens the other one, and each stays on its own after a reload.
  const other = await context.newPage();
  await other.goto('http://localhost:5174/');
  await other.getByRole('button', { name: /^Projects/ }).click();
  await other.getByRole('button', { name: 'Open Milano' }).click();
  await expect(other.getByText('2 photos', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('3 photos', { exact: true })).toBeVisible();
  await other.reload();
  await expect(other.getByText('2 photos', { exact: true })).toBeVisible();
  await expect(other.locator('.page image').first()).toHaveAttribute('href', /^blob:/);
  // Deleting one leaves the other.
  await other.getByRole('button', { name: /^Projects/ }).click();
  await other.getByRole('button', { name: 'Delete Milano' }).click();
  await other.getByRole('button', { name: 'Delete for good' }).click();
  await expect(other.getByRole('button', { name: 'Open Milano' })).toHaveCount(0);
  await expect(other.getByRole('button', { name: 'Open Roma' })).toBeVisible();
});

test('a copy of a project keeps its photos when the first one is deleted', async ({ page }) => {
  await add(page, 2);
  await page.getByRole('button', { name: /^Projects/ }).click();
  await page.getByRole('button', { name: 'Copy Untitled book' }).click();
  await expect(page.getByRole('button', { name: 'Open Untitled book copy' })).toBeVisible();
  await page.getByRole('button', { name: 'Delete Untitled book', exact: true }).click();
  await page.getByRole('button', { name: 'Delete for good' }).click();
  await page.getByRole('button', { name: 'Open Untitled book copy' }).click();
  await page.reload();
  await expect(page.getByText('2 photos')).toBeVisible();
  await download(page, 'Download PDF');
});

test('photos can be deleted a few at a time, or all at once', async ({ page }) => {
  await add(page, 5);
  await page.getByRole('button', { name: 'Choose photos to delete' }).click();
  await page.getByRole('button', { name: /photo-2/ }).click();
  await page.getByRole('button', { name: /photo-4/ }).click();
  await page.getByRole('button', { name: 'Delete 2' }).click();
  await expect(page.getByText('3 photos', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('5 photos', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Choose photos to delete' }).click();
  await page.getByRole('button', { name: 'All', exact: true }).click();
  await page.getByRole('button', { name: 'Delete 5' }).click();
  await expect(page.getByRole('heading', { name: /Add your photos/ })).toBeVisible();
});

test('a custom sheet prints at its size', async ({ page }) => {
  test.skip(!hasPoppler, 'needs pdftoppm');
  await add(page, 1);
  await page.getByRole('button', { name: 'Paper size' }).click();
  await page.getByRole('radio', { name: 'Custom' }).click();
  await page.getByRole('textbox', { name: 'Width, mm' }).fill('254');
  await page.getByRole('textbox', { name: 'Height, mm' }).fill('508');
  await page.keyboard.press('Escape');
  const info = execFileSync('pdfinfo', [await download(page, 'Download PDF')]).toString();
  expect(info).toMatch(/Page size:\s+1440 x 720/);
});

test('words go in the empty places of a layout, and stay off the photo', async ({ page }) => {
  await add(page, 8);
  await open(page, 'Page 2');
  await page.getByRole('radio', { name: '2', exact: true }).check();
  await page.getByRole('radio', { name: 'Two, offset', exact: true }).click();
  await words(page).fill('Upper');
  await page.getByRole('textbox', { name: 'Words, place 2' }).fill('Lower');
  const stage = page.getByRole('img', { name: /^Page 2/ });
  await expect(stage).toContainText('Upper');
  await expect(stage).toContainText('Lower');
  await page.getByRole('radio', { name: 'Beside the photo' }).check();
  await page.getByRole('radio', { name: 'Left of the photo' }).check();
  await page.getByRole('radio', { name: 'Middle', exact: true }).check();
  await expect(page.getByRole('radio', { name: 'Beside the photo' })).toBeChecked();
});

test('pages can be dragged into another order', async ({ page }) => {
  await add(page, 8);
  await open(page, 'Page 2');
  const bar = page.getByRole('navigation', { name: 'All pages' });
  const thumb = (name: string) => bar.getByRole('button', { name, exact: true });
  const srcs = () => bar.locator('li image').evaluateAll((l) => l.map((i) => i.getAttribute('href')));
  const [a, b, c, d, ...rest] = await srcs();
  const box = (await thumb('Page 4').boundingBox())!;
  await thumb('Page 2').dragTo(thumb('Page 4'), { targetPosition: { x: box.width - 4, y: 20 } });
  expect(await srcs()).toEqual([a, c, d, b, ...rest]);
  await expect(page.getByRole('heading', { name: 'Page 4' })).toBeVisible();
  await page.keyboard.press('Shift+ArrowLeft');
  expect(await srcs()).toEqual([a, c, b, d, ...rest]);
  // In the Pages view the name under a page moves it.
  await view(page, 'Pages');
  await page.locator('.move-page', { hasText: 'Page 3' }).dragTo(page.getByRole('button', { name: 'Page 2', exact: true }));
  await view(page, 'Single page');
  expect(await srcs()).toEqual([a, b, c, d, ...rest]);
});

const stage = (page: Page) => page.locator('svg.page-stage');
async function draw(page: Page, points: [number, number][]) {
  const b = (await stage(page).boundingBox())!;
  const at = points.map(([x, y]) => [b.x + x * b.width, b.y + y * b.height] as const);
  await page.mouse.move(...at[0]);
  await page.mouse.down();
  for (const p of at.slice(1)) await page.mouse.move(...p, { steps: 8 });
  await page.mouse.up();
}

test('pens draw on a page, print, and can be rubbed out', async ({ page }) => {
  await page.goto('/');
  await add(page, 8);
  await open(page, 'Page 2');
  await page.getByRole('button', { name: 'Pens', exact: true }).click();
  await page.getByRole('radio', { name: 'Marker', exact: true }).check();
  await page.getByRole('button', { name: 'Pen colour: Neon green' }).click();
  await draw(page, [[0.2, 0.5], [0.8, 0.5]]);
  const line = stage(page).locator('path[stroke="#4dff6a"]');
  await expect(line).toHaveCount(1);
  if (hasPoppler) {
    // Page 2 is the last of the top row, upside down.
    expect(near(sampler(await download(page, 'Download PDF'), 1)(7 / 8, 1 / 4), rgb('#4dff6a'))).toBe(true);
  }
  await page.getByRole('button', { name: 'Eraser', exact: true }).click();
  await draw(page, [[0.5, 0.4], [0.5, 0.6]]);
  await expect(line).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(line).toHaveCount(1);
});

test('Shift draws a straight line, and a changing pen can be rolled again', async ({ page }) => {
  await page.goto('/');
  await add(page, 8);
  await open(page, 'Page 2');
  await page.getByRole('button', { name: 'Pens', exact: true }).click();
  await page.getByRole('radio', { name: 'Marker', exact: true }).check();
  await page.keyboard.down('Shift');
  await draw(page, [[0.2, 0.3], [0.5, 0.6], [0.8, 0.31]]);
  await page.keyboard.up('Shift');
  const d = await stage(page).locator('path[stroke="#fff200"]').getAttribute('d');
  // From one end to the other, and level, since it was nearly so.
  const [x1, y1, x2, y2] = d!.match(/[\d.]+/g)!.map(Number);
  expect(d!.match(/[MLQ]/g)).toEqual(['M', 'L']);
  expect(x2).toBeGreaterThan(x1);
  expect(Math.abs(y2 - y1)).toBeLessThan(0.05);

  await page.getByRole('radio', { name: 'Broken glass', exact: true }).check();
  await draw(page, [[0.2, 0.7], [0.8, 0.7]]);
  const pieces = stage(page).locator('use');
  expect(await pieces.count()).toBeGreaterThan(10);
  const before = await pieces.first().getAttribute('transform');
  await page.keyboard.press('Escape');
  const b = (await stage(page).boundingBox())!;
  await page.mouse.click(b.x + b.width / 2, b.y + b.height * 0.7);
  await page.getByRole('button', { name: 'Another version', exact: true }).click();
  await expect(pieces.first()).not.toHaveAttribute('transform', before!);
});

test('a flick-book film runs on one side, and moves on all its pages at once', async ({ page }) => {
  await page.goto('/');
  await add(page, 8);
  await open(page, 'Page 2');
  await page.getByRole('button', { name: 'Flick-book', exact: true }).click();
  await page.getByRole('radio', { name: 'Left pages', exact: true }).check();
  await page.getByRole('radio', { name: 'The moon, in dots', exact: true }).click();
  await page.keyboard.press('Escape');
  const spot = stage(page).locator('.film-place');
  const at = async () => [Number(await spot.getAttribute('cx')), Number(await spot.getAttribute('cy'))];
  const [x, y] = await at();
  const b = (await spot.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + 60, b.y + b.height / 2 + 90, { steps: 4 });
  await page.mouse.up();
  const [x2, y2] = await at();
  expect(x2).toBeGreaterThan(x + 3);
  expect(y2).toBeGreaterThan(y + 3);
  // The page on the right has none. The next one on the left has it in the same place.
  await page.getByRole('button', { name: 'Next page', exact: true }).click();
  await expect(spot).toHaveCount(0);
  await page.getByRole('button', { name: 'Next page', exact: true }).click();
  const [x3, y3] = await at();
  expect([x3, y3].map(Math.round)).toEqual([x2, y2].map(Math.round));
});

test('a line already drawn can be picked, made see-through and removed', async ({ page }) => {
  await page.goto('/');
  await add(page, 8);
  await open(page, 'Page 2');
  await page.getByRole('button', { name: 'Pens', exact: true }).click();
  await page.getByRole('radio', { name: 'Zip', exact: true }).check();
  await page.getByRole('button', { name: 'Pen colour: Neon green' }).click();
  await draw(page, [[0.2, 0.5], [0.8, 0.5]]);
  await page.keyboard.press('Escape');
  const b = (await stage(page).boundingBox())!;
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  const own = page.getByRole('group', { name: 'This line' });
  await own.getByRole('textbox', { name: 'Transparency' }).fill('60');
  const zip = stage(page).locator('g[opacity="0.4"]');
  await expect(zip).toHaveCount(1);
  if (hasPoppler) {
    // The tape of the zip, over the photo of page 2.
    const seen = sampler(await download(page, 'Download PDF'), 1)(7 / 8, 1 / 4 + 0.0092);
    const photo = rgb(COLOURS[1]);
    const tape = rgb('#4dff6a');
    expect(near(seen, tape.map((v, i) => Math.round(v * 0.4 + photo[i] * 0.6)) as typeof tape)).toBe(true);
  }
  await own.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(zip).toHaveCount(0);
});

test('the colour brush leaves colour only where it went', async ({ page }) => {
  test.skip(!hasPoppler, 'needs poppler');
  await page.goto('/');
  await add(page, 8);
  await open(page, 'Page 2');
  await page.getByRole('button', { name: 'Bring back colour', exact: true }).click();
  await draw(page, [[0.2, 0.5], [0.8, 0.5]]);
  await expect(page.getByRole('radio', { name: 'Black and white', exact: true })).toBeChecked();
  const at = sampler(await download(page, 'Download PDF'), 1);
  expect(near(at(7 / 8, 1 / 4), rgb(COLOURS[1]))).toBe(true);
  const grey = at(7 / 8, 0.1);
  expect(Math.max(...grey) - Math.min(...grey)).toBeLessThan(6);
});

test('tiny words are placed with a click and stay sharp in the PDF', async ({ page }) => {
  await page.goto('/');
  await add(page, 8);
  await open(page, 'Page 3');
  await page.getByRole('button', { name: 'Tiny words', exact: true }).click();
  await stage(page).click({ position: { x: 90, y: 90 } });
  await page.getByRole('textbox', { name: 'Tiny words', exact: true }).fill('found me');
  await expect(stage(page).getByText('found me')).toHaveCount(1);
  await page.getByRole('textbox', { name: 'Tiny words', exact: true }).blur();
  await expect(page.getByRole('button', { name: 'Download PDF', exact: true })).toBeEnabled();
  const pdf = await download(page, 'Download PDF');
  if (!hasPoppler) return;
  const list = execFileSync('pdfimages', ['-list', pdf]).toString();
  expect(list).toMatch(/stencil.*\s2400\s+2400\s/);
});

test('the music lettering is used on the front and in the file', async ({ page }) => {
  await page.goto('/');
  await add(page, 8);
  await open(page, 'Front');
  await page.getByRole('textbox', { name: 'Title', exact: true }).fill('Loud');
  await page.getByRole('button', { name: /^Lettering/ }).click();
  await page.getByRole('radio', { name: 'Metal', exact: true }).click();
  await expect(stage(page).locator('text', { hasText: 'Loud' })).toHaveAttribute('font-family', /Music Metal/);
  expect(await page.evaluate(() => [...document.fonts].filter((f) => f.family.includes('Music') && f.status === 'loaded').length)).toBe(8);
});

test('saves the work to a file and opens it again as a new project', async ({ page }) => {
  await page.goto('/');
  await add(page, 3);
  const path = await download(page, 'Save to a file');
  expect(path).toMatch(/\.photobook$/);
  await page.getByRole('button', { name: /^Projects/ }).click();
  await page.getByTestId('book-file').setInputFiles(path);
  await expect(page.getByText(/^3 photos/)).toBeVisible();
  await page.getByRole('button', { name: /^Projects/ }).click();
  await expect(page.locator('.project-front')).toHaveCount(2);
});

test('folds the zine step by step on a model with its pictures', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await add(page, 8);
  await page.getByRole('radio', { name: 'Folding', exact: true }).check();
  const model = page.locator('canvas[data-printed]');
  await expect(model).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('1/5')).toBeVisible();
  await page.getByRole('button', { name: 'Next step' }).click();
  await expect(model).toHaveAttribute('data-place', '2.00');
  // A small window: without a graphics card every picture takes its time.
  await page.setViewportSize({ width: 760, height: 520 });
  await page.getByRole('slider', { name: 'Place in the folding' }).fill('5');
  await expect(page.getByText('5/5')).toBeVisible();
  await expect(model).toHaveAttribute('data-still', 'true', { timeout: 60_000 });
  // The finished book shows its front, in the colour of the first photo.
  const red = async () => {
    const png = (await model.screenshot()).toString('base64');
    return page.evaluate(async (b64) => {
      const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
      const g = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d')!;
      g.drawImage(bmp, 0, 0);
      const [r, gr, b] = g.getImageData(bmp.width / 2, bmp.height / 2, 1, 1).data;
      return r - Math.max(gr, b);
    }, png);
  };
  await expect.poll(red, { timeout: 30_000 }).toBeGreaterThan(90);
  // Its pages turn: with a button, a key, or by dragging one over.
  await page.getByRole('button', { name: 'Turn the page' }).click();
  await expect(model).toHaveAttribute('data-turned', '1', { timeout: 20_000 });
  await page.waitForTimeout(1500);
  await page.keyboard.press('ArrowRight');
  await expect(model).toHaveAttribute('data-turned', '2', { timeout: 20_000 });
  await expect(model).toHaveAttribute('data-still', 'true', { timeout: 60_000 });
  const box = (await model.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x - box.height * 0.25, y);
  await page.mouse.down();
  for (const k of [-0.1, 0.1, 0.25, 0.4]) await page.mouse.move(x + box.height * k, y, { steps: 4 });
  await expect(model).toHaveAttribute('data-turned', '1', { timeout: 20_000 });
  await page.mouse.up();
  await expect(model).toHaveAttribute('data-still', 'true', { timeout: 60_000 });
  await expect(model).toHaveAttribute('data-turned', '1');
  // A press on what can go wrong deals with it.
  await page.getByRole('button', { name: /^The folds are not at equal distances/ }).click();
  await expect(page.getByRole('button', { name: /Fold along the printed lines/ })).toBeVisible();
});

test('moves the back by what the test sheet says', async ({ page }) => {
  test.skip(!hasPoppler, 'needs pdftoppm');
  await page.goto('/');
  await add(page, 8);
  await page.locator('.rail button').first().click();
  await page.getByRole('radio', { name: 'Stapled booklet', exact: true }).check();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Border', exact: true }).click();
  await page.getByRole('textbox', { name: 'Border, %' }).fill('0');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Printer', exact: true }).click();
  const test_ = await download(page, 'Test sheet');
  expect(readFileSync(test_).toString('latin1').match(/\/Type\s*\/Page\b/g)).toHaveLength(2);
  await page.getByRole('textbox', { name: 'Across, mm' }).fill('5');
  await page.keyboard.press('Escape');
  const pdf = await download(page, 'Download PDF');
  // 5 mm of 297: the front stays, the left edge of the back is bare.
  expect(near(sampler(pdf, 1)(0.99, 0.5), [255, 255, 255])).toBe(false);
  expect(near(sampler(pdf, 2)(0.008, 0.5), [255, 255, 255])).toBe(true);
});
