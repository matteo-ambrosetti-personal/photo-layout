import { describe, expect, it } from 'vitest';
import { PRESETS, STYLES, albumPalette, contrastText, hexToOklch, hexToRgb, oklchToHex, styleColour, stylePalette } from '../../src/model/palette';
import { extractPalette, greyPixels } from '../../src/imaging/palette';

/** An image made of flat areas: [colour, share of the pixels]. */
function image(parts: [string, number][], n = 10000): Uint8ClampedArray {
  const px = new Uint8ClampedArray(n * 4);
  let i = 0;
  for (const [hex, share] of parts) {
    const [r, g, b] = hexToRgb(hex);
    for (let j = 0; j < Math.round(share * n) && i < n; j++, i++) px.set([r, g, b, 255], i * 4);
  }
  return px;
}
const spread = (hex: string) => {
  const [r, g, b] = hexToRgb(hex);
  return Math.max(r, g, b) - Math.min(r, g, b);
};

describe('colour maths', () => {
  it('hex to OKLCH and back gives the same colour', () => {
    for (const p of PRESETS) for (const c of p.palette.colours) expect(oklchToHex(hexToOklch(c))).toBe(c);
    expect(hexToOklch('#ffffff').l).toBeCloseTo(1, 3);
    expect(hexToOklch('#000000').l).toBeCloseTo(0, 3);
    expect(hexToOklch('#808080').c).toBeLessThan(1e-4);
  });

  it('colours a screen cannot show lose chroma, not lightness or hue', () => {
    const wild = oklchToHex({ l: 0.7, c: 0.4, h: 145 });
    const back = hexToOklch(wild);
    expect(back.l).toBeCloseTo(0.7, 2);
    expect(Math.abs(back.h - 145)).toBeLessThan(3);
    expect(back.c).toBeLessThan(0.4);
  });

  it('text colour reads on the background', () => {
    expect(contrastText('#03045e')).toBe('#f2f0ea');
    expect(contrastText('#fdffb6')).toBe('#222222');
  });

  it('albums without colours use the Classic preset', () => {
    expect(albumPalette({}).name).toBe('Classic');
    expect(albumPalette({ palette: { name: 'Mine', colours: ['#123456'] } }).colours).toEqual(['#123456']);
  });
});

describe('styles', () => {
  const colours = PRESETS.flatMap((p) => p.palette.colours);

  it('every style gives valid colours and keeps greys grey', () => {
    for (const { value } of STYLES) {
      for (const c of colours) expect(styleColour(c, value)).toMatch(/^#[0-9a-f]{6}$/);
      for (const g of ['#000000', '#4d4d4d', '#b3b3b3', '#ffffff']) expect(spread(styleColour(g, value))).toBeLessThanOrEqual(2);
    }
  });

  it('pastel is light and soft, matte is muted, vivid is stronger, deep is darker, B&W is grey', () => {
    for (const c of colours) {
      const o = hexToOklch(c);
      const at = (s: Parameters<typeof styleColour>[1]) => hexToOklch(styleColour(c, s));
      expect(at('pastel').l).toBeGreaterThanOrEqual(0.79);
      expect(at('pastel').c).toBeLessThanOrEqual(Math.max(o.c, 0.071) + 1e-3);
      expect(at('matte').c).toBeLessThanOrEqual(o.c * 0.5 + 2e-3);
      expect(at('deep').l).toBeLessThanOrEqual(Math.max(o.l, 0.12) + 4e-3);
      expect(at('deep').l).toBeLessThanOrEqual(0.501);
      expect(spread(styleColour(c, 'bw'))).toBeLessThanOrEqual(2);
      // Vivid adds chroma where the screen has room for it.
      if (o.c > 0.03 && o.l > 0.2 && o.l < 0.85) expect(at('vivid').c).toBeGreaterThan(o.c - 2e-3);
    }
  });

  it('a style never repeats a colour', () => {
    const out = stylePalette(['#808080', '#818181', '#ff0000'], 'bw');
    expect(new Set(out).size).toBe(out.length);
  });
});

describe('colours from photos', () => {
  it('a red and blue photo gives red first, then blue', () => {
    const out = extractPalette(
      image([
        ['#d01010', 0.7],
        ['#1030d0', 0.3],
      ]),
    );
    expect(out.slice(0, 2)).toEqual(['#d01010', '#1030d0']);
  });

  it('small areas count, tiny specks and near-identical colours do not', () => {
    const out = extractPalette(
      image([
        ['#f0e8d8', 0.6],
        ['#f1e9d9', 0.1],
        ['#2a5a3a', 0.25],
        ['#e0c030', 0.04],
        ['#ff00ff', 0.01],
      ]),
    );
    expect(out).toHaveLength(3);
    expect(hexToRgb(out[0])[0]).toBeGreaterThan(235);
    expect(out).toContain('#2a5a3a');
    expect(out).toContain('#e0c030');
    expect(out).not.toContain('#ff00ff');
  });

  it('the same photo always gives the same colours', () => {
    const px = new Uint8ClampedArray(64 * 64 * 4).map((_, i) => (i % 4 === 3 ? 255 : (i * 2654435761) % 251));
    expect(extractPalette(px)).toEqual(extractPalette(px));
  });

  it('photos printed in black and white give greys', () => {
    const px = image([
      ['#d01010', 0.5],
      ['#10d030', 0.5],
    ]);
    greyPixels(px);
    const out = extractPalette(px);
    expect(out.length).toBeGreaterThan(0);
    for (const c of out) expect(spread(c)).toBeLessThanOrEqual(1);
  });
});
