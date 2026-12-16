import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createProject } from '../../src/model/ops';
import { makeFormat, presetById } from '../../src/model/formats';
import { preflight } from '../../src/export/preflight';
import { DEFAULT_FONT, fontCss, fontStack } from '../../src/model/text';
import { newTextBox } from '../../src/model/graphics';
import type { Project } from '../../src/model/types';

// The browser pieces the font code touches, faked for Node: Chrome's Local Font Access, the
// document's FontFaceSet and FontFace.
const added: { family: string; source: unknown; weight?: string; style?: string }[] = [];
const localFonts = [
  { family: 'Futura', fullName: 'Futura Medium', postscriptName: 'Futura-Medium', style: 'Medium' },
  { family: 'Futura', fullName: 'Futura Bold', postscriptName: 'Futura-Bold', style: 'Bold' },
  { family: 'Futura', fullName: 'Futura Medium Italic', postscriptName: 'Futura-MediumItalic', style: 'Medium Italic' },
  { family: 'Futura', fullName: 'Futura Condensed ExtraBold', postscriptName: 'Futura-CondensedExtraBold', style: 'Condensed ExtraBold' },
  { family: 'Didot', fullName: 'Didot', postscriptName: 'Didot', style: 'Regular' },
].map((f) => ({ ...f, blob: async () => new Blob([new TextEncoder().encode(f.postscriptName)]) }));

beforeAll(() => {
  vi.stubGlobal('window', { queryLocalFonts: async () => localFonts });
  vi.stubGlobal('document', { baseURI: 'https://example.test/app/', fonts: { add: () => undefined } });
  vi.stubGlobal(
    'FontFace',
    class {
      constructor(family: string, source: unknown, d: { weight?: string; style?: string }) {
        added.push({ family, source, ...d });
      }
      load() {
        return Promise.resolve(this);
      }
    },
  );
});
afterAll(() => vi.unstubAllGlobals());

function album(): Project {
  return createProject('Fonts', makeFormat(presetById('sq-20')!, 'spreads'), 2);
}

function withText(p: Project, family: string, source: 'bundled' | 'local' | undefined, text = 'Hello'): Project {
  const region = p.sheets[1].regions[0];
  const t = newTextBox('t' + region.texts.length, region, { w: 200, h: 200 });
  region.texts.push({ ...t, fontFamily: family, fontSource: source, text });
  return p;
}

describe('font styles', () => {
  it('reads weight and slant from style names', async () => {
    const { parseStyle } = await import('../../src/ui/localFonts');
    expect(parseStyle('Regular')).toEqual({ weight: 400, italic: false });
    expect(parseStyle('Bold Italic')).toEqual({ weight: 700, italic: true });
    expect(parseStyle('Light Oblique')).toEqual({ weight: 300, italic: true });
    expect(parseStyle('SemiBold')).toEqual({ weight: 600, italic: false });
    expect(parseStyle('Condensed ExtraBold')).toEqual({ weight: 800, italic: false });
    expect(parseStyle('Black')).toEqual({ weight: 900, italic: false });
  });

  it('picks regular, bold and italic faces, and no bold that is only a little heavier', async () => {
    const { pickFaces } = await import('../../src/ui/localFonts');
    const faces = pickFaces(localFonts.filter((f) => f.family === 'Futura'));
    expect(faces.map((f) => [f.weight, f.style, f.font.style])).toEqual([
      [400, 'normal', 'Medium'],
      [400, 'italic', 'Medium Italic'],
      [700, 'normal', 'Bold'],
    ]);
    const light = pickFaces([{ style: 'Light' }, { style: 'Medium' }]);
    // Medium (500) stands in for regular; nothing is heavy enough for bold.
    expect(light.map((f) => [f.weight, f.font.style])).toEqual([[400, 'Medium']]);
  });
});

describe('fonts on this computer', () => {
  it('lists the families once allowed and sends their files to the export', async () => {
    const lf = await import('../../src/ui/localFonts');
    expect(lf.localFontsSupported()).toBe(true);
    const p = withText(withText(album(), 'Futura', 'local'), 'Lora', 'bundled');
    expect(lf.fontAvailable('Futura', 'local')).toBe(false);
    await expect(lf.exportFonts(p).then((f) => f.map((x) => x.family).sort())).resolves.toEqual([DEFAULT_FONT, 'Lora'].sort());

    expect(await lf.askForLocalFonts()).toBe(true);
    expect(lf.useLocalFonts.getState().status).toBe('ready');
    expect(lf.useLocalFonts.getState().families).toEqual(['Didot', 'Futura']);
    expect(lf.fontAvailable('Futura', 'local')).toBe(true);
    // Bundled fonts never need permission, even when marked local by an older version.
    expect(lf.fontAvailable('Lora', 'local')).toBe(true);
    expect(lf.fontAvailable('Lora', undefined)).toBe(true);

    const fonts = await lf.exportFonts(p);
    const futura = fonts.find((f) => f.family === 'Futura')!;
    expect(futura.group).toBe('On this computer');
    expect(futura.faces.map((f) => [f.weight, f.style])).toEqual([
      [400, 'normal'],
      [400, 'italic'],
      [700, 'normal'],
    ]);
    expect(new TextDecoder().decode(futura.faces[2].data!)).toBe('Futura-Bold');
    // Bundled fonts go by absolute URL, for the worker.
    const lora = fonts.find((f) => f.family === 'Lora')!;
    expect(lora.faces[0].url.startsWith('https://example.test/')).toBe(true);
    expect(fonts.some((f) => f.family === DEFAULT_FONT)).toBe(true);
    // The screen got the local faces too.
    expect(added.filter((a) => a.family === 'Futura').length).toBe(3);
  });

  it('leaves empty text out of the fonts to load', async () => {
    const { projectFamilies } = await import('../../src/ui/localFonts');
    const p = withText(withText(album(), 'Bebas Neue', 'bundled', '  '), 'Didot', 'local');
    const f = projectFamilies(p);
    expect([...f.bundled]).toEqual([]);
    expect([...f.local]).toEqual(['Didot']);
  });
});

describe('preflight and fonts', () => {
  it('warns once per missing font on this computer', () => {
    const p = withText(withText(withText(album(), 'Optima', 'local'), 'Optima', 'local'), 'Lora', 'bundled');
    const missing = (family: string, source: 'bundled' | 'local' | undefined) => !(source === 'local' && family === 'Optima');
    const issues = preflight(p, {}, {}, { fontAvailable: missing }).filter((i) => /Optima/.test(i.message));
    expect(issues).toHaveLength(1);
    expect(issues[0].severity).toBe('warning');
    expect(issues[0].message).toMatch(/Use fonts on this computer/);
    expect(issues[0].textId).toBeDefined();
    // Without the check (older callers), nothing is said.
    expect(preflight(p, {}, {}).some((i) => /Optima/.test(i.message))).toBe(false);
  });
});

describe('text', () => {
  it('falls back to the default font', () => {
    expect(fontStack('Lora')).toBe(`"Lora", "${DEFAULT_FONT}", serif`);
    expect(fontStack(DEFAULT_FONT)).toBe(`"${DEFAULT_FONT}", serif`);
    expect(fontCss({ fontFamily: 'Lora', weight: 700, italic: true }, 12)).toBe(`italic 700 12px "Lora", "${DEFAULT_FONT}", serif`);
  });

  it('places new text where the page was double-clicked, inside the page', () => {
    const region = { side: 'left' as const, background: '#ffffff', fill: null };
    const t = newTextBox('a', region, { w: 200, h: 200 }, { x: 0.5, y: 0.25 });
    expect(t.rect.x + t.rect.w / 2).toBeCloseTo(0.5);
    expect(t.rect.y + t.rect.h / 2).toBeCloseTo(0.25);
    const corner = newTextBox('b', region, { w: 200, h: 200 }, { x: 0.98, y: 0.99 });
    expect(corner.rect.x + corner.rect.w).toBeCloseTo(1);
    expect(corner.rect.y + corner.rect.h).toBeCloseTo(1);
    expect(corner.color).toBe('#222222');
    expect(newTextBox('c', { side: 'left', background: '#000000', fill: null }, { w: 200, h: 200 }).color).toBe('#f2f0ea');
    expect(newTextBox('d', { side: 'spine', background: '#ffffff', fill: null }, { w: 10, h: 200 }).rotation).toBe(-90);
  });
});
