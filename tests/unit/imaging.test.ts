import { describe, expect, it } from 'vitest';
import jpeg from 'jpeg-js';
import { findEmbeddedJpegs, largestEmbeddedJpeg } from '../../src/imaging/raw';
import { injectIcc } from '../../src/export/jpegIcc';
import { iccDescription, isSrgbName } from '../../src/imaging/icc';
import { srgbIcc } from '../../src/export/srgbIcc';
import { kindFromName, stemOf } from '../../src/imaging/kinds';
import { normaliseStem } from '../../src/files/linker';

function makeJpeg(w: number, h: number, progressive = false): Uint8Array {
  const data = Buffer.alloc(w * h * 4, 128);
  const out = jpeg.encode({ data, width: w, height: h }, 80).data;
  void progressive;
  return new Uint8Array(out);
}

describe('RAW embedded preview extraction', () => {
  it('finds every baseline JPEG and picks the largest', () => {
    const small = makeJpeg(160, 120);
    const big = makeJpeg(640, 480);
    const tiffHeader = new Uint8Array([0x49, 0x49, 0x2a, 0x00, 8, 0, 0, 0]);
    const junk = new Uint8Array(3000).map((_, i) => (i * 13) & 0xff);
    const file = new Uint8Array([...tiffHeader, ...junk, ...small, ...junk, ...big, ...junk]);
    const found = findEmbeddedJpegs(file);
    expect(found.map((j) => [j.width, j.height])).toEqual([
      [160, 120],
      [640, 480],
    ]);
    const best = largestEmbeddedJpeg(file)!;
    expect(best.width).toBe(640);
    expect(file.slice(best.start, best.end)).toEqual(big);
  });

  it('ignores truncated streams', () => {
    const big = makeJpeg(64, 64);
    expect(findEmbeddedJpegs(big.slice(0, big.length - 200))).toEqual([]);
  });
});

describe('ICC profile', () => {
  it('embedded sRGB profile is a valid v2 profile', () => {
    const icc = srgbIcc();
    expect(new DataView(icc.buffer, icc.byteOffset).getUint32(0)).toBe(icc.length);
    expect(String.fromCharCode(...icc.subarray(36, 40))).toBe('acsp');
    expect(iccDescription(icc)).toBe('sRGB IEC61966-2.1');
    expect(isSrgbName('sRGB IEC61966-2.1')).toBe(true);
    expect(isSrgbName('Adobe RGB (1998)')).toBe(false);
  });

  it('injects an APP2 ICC segment that decoders accept', () => {
    const j = makeJpeg(32, 24);
    const tagged = injectIcc(j);
    expect(tagged.length).toBe(j.length + 18 + srgbIcc().length);
    expect(new TextDecoder('latin1').decode(tagged.subarray(0, 64))).toContain('ICC_PROFILE');
    const decoded = jpeg.decode(Buffer.from(tagged));
    expect(decoded.width).toBe(32);
  });
});

describe('file names', () => {
  it('detects kinds', () => {
    expect(kindFromName('IMG_1.CR3')).toBe('raw');
    expect(kindFromName('a.tiff')).toBe('tiff');
    expect(kindFromName('a.HEIC')).toBe('heic');
    expect(kindFromName('._IMG_1.jpg')).toBeNull();
    expect(kindFromName('notes.txt')).toBeNull();
    expect(stemOf('Day 2/IMG_0001.JPG')).toBe('IMG_0001');
  });

  it('normalises developed-file names to match RAW originals', () => {
    const suf = ['-Edit', '_Edit', ' copy', '-HDR'];
    expect(normaliseStem('IMG_1234-Edit', suf)).toBe('img_1234');
    expect(normaliseStem('IMG_1234-Edit-2', suf)).toBe('img_1234');
    expect(normaliseStem('IMG_1234 copy', suf)).toBe('img_1234');
    expect(normaliseStem('DSC01234 (1)', suf)).toBe('dsc01234');
    expect(normaliseStem('IMG_1234', suf)).toBe('img_1234');
    // A date-like name keeps its trailing number
    expect(normaliseStem('2026-07-14', suf)).toBe('2026-07-14');
  });
});
