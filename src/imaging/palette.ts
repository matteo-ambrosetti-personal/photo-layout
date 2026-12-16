import { rgbToHex, rgbToOklab } from '../model/palette';

/** A small fixed-seed random generator, so the same photos always give the same colours. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Lab = [number, number, number];
const dist2 = (a: Lab, b: Lab) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

/**
 * The main colours of an image (RGBA pixels), most common first: k-means in OKLab, where
 * distances follow how different colours look. Near-identical colours are merged and colours
 * covering under 2% of the pixels are dropped.
 */
export function extractPalette(px: Uint8ClampedArray, k = 6): string[] {
  const n = px.length / 4;
  const step = Math.max(1, Math.floor(n / 6000));
  const pts: { lab: Lab; rgb: [number, number, number] }[] = [];
  for (let i = 0; i < n; i += step) {
    if (px[i * 4 + 3] < 128) continue;
    const rgb: [number, number, number] = [px[i * 4], px[i * 4 + 1], px[i * 4 + 2]];
    pts.push({ lab: rgbToOklab(...rgb), rgb });
  }
  if (!pts.length) return [];
  // k-means++ seeding
  const rand = mulberry32(7);
  const centres: Lab[] = [pts[Math.floor(rand() * pts.length)].lab];
  const d = pts.map((p) => dist2(p.lab, centres[0]));
  while (centres.length < Math.min(k, pts.length)) {
    const total = d.reduce((a, b) => a + b, 0);
    if (total === 0) break;
    let r = rand() * total;
    let i = 0;
    while (i < d.length - 1 && (r -= d[i]) > 0) i++;
    centres.push(pts[i].lab);
    pts.forEach((p, j) => (d[j] = Math.min(d[j], dist2(p.lab, pts[i].lab))));
  }
  const assign = new Array<number>(pts.length).fill(0);
  for (let iter = 0; iter < 16; iter++) {
    let moved = false;
    pts.forEach((p, j) => {
      let best = 0;
      let bd = Infinity;
      centres.forEach((c, ci) => {
        const dd = dist2(p.lab, c);
        if (dd < bd) [bd, best] = [dd, ci];
      });
      if (assign[j] !== best) [assign[j], moved] = [best, true];
    });
    centres.forEach((_, ci) => {
      const sum: Lab = [0, 0, 0];
      let cnt = 0;
      pts.forEach((p, j) => {
        if (assign[j] !== ci) return;
        sum[0] += p.lab[0];
        sum[1] += p.lab[1];
        sum[2] += p.lab[2];
        cnt++;
      });
      if (cnt) centres[ci] = [sum[0] / cnt, sum[1] / cnt, sum[2] / cnt];
    });
    if (!moved && iter > 0) break;
  }
  // Each cluster's colour is the average of its pixels in sRGB (exact for flat areas).
  let clusters = centres.map((lab, ci) => {
    const rgb = [0, 0, 0];
    let count = 0;
    pts.forEach((p, j) => {
      if (assign[j] !== ci) return;
      rgb[0] += p.rgb[0];
      rgb[1] += p.rgb[1];
      rgb[2] += p.rgb[2];
      count++;
    });
    return { lab, rgb: rgb.map((v) => v / Math.max(1, count)) as [number, number, number], count };
  });
  // Merge colours that look the same.
  clusters.sort((a, b) => b.count - a.count);
  const merged: typeof clusters = [];
  for (const c of clusters) {
    const same = merged.find((m) => dist2(m.lab, c.lab) < 0.035 ** 2);
    if (same) {
      const t = same.count + c.count;
      same.rgb = same.rgb.map((v, i) => (v * same.count + c.rgb[i] * c.count) / t) as [number, number, number];
      same.count = t;
    } else merged.push({ ...c });
  }
  clusters = merged.filter((c) => c.count / pts.length >= 0.02);
  return clusters.sort((a, b) => b.count - a.count).map((c) => rgbToHex(...c.rgb));
}

/** Turns RGBA pixels grey in place (Rec. 709 luma), for photos printed in black and white. */
export function greyPixels(px: Uint8ClampedArray): void {
  for (let i = 0; i < px.length; i += 4) {
    const y = 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
    px[i] = px[i + 1] = px[i + 2] = y;
  }
}
