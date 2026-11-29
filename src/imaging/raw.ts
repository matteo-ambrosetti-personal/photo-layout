/**
 * Extracts the largest embedded JPEG preview from a RAW file.
 *
 * Browsers cannot develop RAW data, but practically every RAW format (CR2,
 * CR3, NEF, ARW, DNG, ORF, RAF, RW2...) stores one or more baseline JPEG
 * previews, often at full sensor resolution. We scan for JPEG streams,
 * parse their markers to find the frame size and the end of the stream, and
 * keep the largest one. Lossless JPEG streams (SOF3, used for the raw data
 * itself in some formats) are skipped because browsers cannot decode them.
 */

export interface EmbeddedJpeg {
  start: number;
  end: number;
  width: number;
  height: number;
}

export function findEmbeddedJpegs(buf: Uint8Array): EmbeddedJpeg[] {
  const out: EmbeddedJpeg[] = [];
  const n = buf.length;
  let i = 0;
  while (i < n - 4) {
    if (buf[i] === 0xff && buf[i + 1] === 0xd8 && buf[i + 2] === 0xff) {
      const found = parseJpeg(buf, i);
      if (found) {
        out.push(found);
        i = found.end;
        continue;
      }
    }
    i++;
  }
  return out;
}

function parseJpeg(buf: Uint8Array, start: number): EmbeddedJpeg | null {
  const n = buf.length;
  let p = start + 2;
  let width = 0;
  let height = 0;
  let decodable = false;
  while (p < n - 4) {
    if (buf[p] !== 0xff) return null;
    let marker = buf[p + 1];
    while (marker === 0xff && p < n - 2) {
      p++;
      marker = buf[p + 1];
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      p += 2;
      continue;
    }
    if (marker === 0xd9) return null; // EOI before any scan: not an image
    const len = (buf[p + 2] << 8) | buf[p + 3];
    if (len < 2) return null;
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      height = (buf[p + 5] << 8) | buf[p + 6];
      width = (buf[p + 7] << 8) | buf[p + 8];
      decodable = marker === 0xc0 || marker === 0xc1 || marker === 0xc2;
    }
    if (marker === 0xda) {
      // Start of scan: entropy-coded data follows until the next real marker.
      let q = p + 2 + len;
      while (q < n - 1) {
        if (buf[q] === 0xff) {
          const m = buf[q + 1];
          if (m === 0x00 || (m >= 0xd0 && m <= 0xd7) || m === 0xff) {
            q += m === 0xff ? 1 : 2;
            continue;
          }
          if (m === 0xd9) {
            if (!decodable || !width || !height) return null;
            return { start, end: q + 2, width, height };
          }
          // Another segment (progressive JPEGs have several scans).
          p = q;
          break;
        }
        q++;
      }
      if (q >= n - 1) return null;
      continue;
    }
    p += 2 + len;
  }
  return null;
}

export function largestEmbeddedJpeg(buf: Uint8Array): EmbeddedJpeg | null {
  let best: EmbeddedJpeg | null = null;
  for (const j of findEmbeddedJpegs(buf)) if (!best || j.width * j.height > best.width * best.height) best = j;
  return best;
}
