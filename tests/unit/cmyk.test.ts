import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodeCmykJpeg } from '../../src/export/cmyk/jpegCmyk';
import { rgbaToCmyk, softProofRgba } from '../../src/export/cmyk/transform';
import { profileInfo } from '../../src/export/cmyk/profiles';

const profile = new Uint8Array(readFileSync('tests/fixtures/test-cmyk.icc'));

describe('CMYK pipeline', () => {
  it('reads a CMYK printer profile header', () => {
    const info = profileInfo(profile);
    expect(info.colorSpace).toBe('CMYK');
    expect(info.deviceClass).toBe('prtr');
    expect(info.name).toContain('test CMYK');
  });

  it('converts sRGB to CMYK with LittleCMS (red needs magenta and yellow, white no ink)', async () => {
    const rgba = new Uint8Array([200, 40, 40, 255, 255, 255, 255, 255, 20, 20, 20, 255]);
    const cmyk = await rgbaToCmyk(rgba, 'test', profile, 'relative');
    const [c, m, y] = [cmyk[0], cmyk[1], cmyk[2]];
    expect(m).toBeGreaterThan(150);
    expect(y).toBeGreaterThan(150);
    expect(c).toBeLessThan(40);
    expect(Array.from(cmyk.subarray(4, 8))).toEqual([0, 0, 0, 0]);
    expect(cmyk[11]).toBeGreaterThan(200); // dark grey is mostly black ink
  });

  it('soft proof keeps colours close for in-gamut values', async () => {
    const rgba = new Uint8ClampedArray([40, 120, 220, 255]);
    await softProofRgba(rgba, 'test', profile, 'relative');
    expect(Math.abs(rgba[0] - 40)).toBeLessThan(12);
    expect(Math.abs(rgba[2] - 220)).toBeLessThan(12);
  });

  it('encodes a 4-channel JPEG that decodes back to the same inks', () => {
    const w = 24;
    const h = 16;
    const data = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      data[i * 4] = 0;
      data[i * 4 + 1] = 200;
      data[i * 4 + 2] = 180;
      data[i * 4 + 3] = i % w < 12 ? 0 : 255;
    }
    const jpg = encodeCmykJpeg(data, w, h, 95);
    expect(jpg[0]).toBe(0xff);
    expect(jpg[jpg.length - 1]).toBe(0xd9);
    // Decode with Pillow (libjpeg): no Adobe marker, so values come back as stored.
    let pixels: number[][];
    try {
      const dir = mkdtempSync(join(tmpdir(), 'cmyk-'));
      const file = join(dir, 'c.jpg');
      writeFileSync(file, jpg);
      const out = execFileSync('python3', ['-I', '-c', 'import sys,json;from PIL import Image;im=Image.open(sys.argv[1]);print(im.mode, im.size[0]);print(json.dumps([list(im.getpixel((3,3))), list(im.getpixel((20,3)))]))', file]).toString().trim().split('\n');
      expect(out[0]).toBe(`CMYK ${w}`);
      pixels = JSON.parse(out[1]);
    } catch (e) {
      if (String(e).includes('ENOENT') || String(e).includes('No module named')) return; // decoder not available
      throw e;
    }
    // Pillow reads CMYK JPEGs with Adobe's inverted convention (255 - ink).
    const px = (x: number, _y: number, c: number) => 255 - (x === 3 ? pixels[0] : pixels[1])[c];
    expect(Math.abs(px(3, 3, 1) - 200)).toBeLessThan(6);
    expect(Math.abs(px(3, 3, 2) - 180)).toBeLessThan(6);
    expect(px(3, 3, 3)).toBeLessThan(8);
    expect(px(20, 3, 3)).toBeGreaterThan(247);
  });
});
