/**
 * Baseline JPEG encoder for 4-channel CMYK data (no chroma subsampling, no
 * colour transform, no Adobe marker), so PDF readers use the values as they
 * are. Browsers can only encode RGB JPEGs, hence this small encoder.
 */

const ZIGZAG = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];

const STD_LUMA_Q = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99];

const DC_BITS = [0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0];
const DC_VALS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const AC_BITS = [0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 0x7d];
const AC_VALS = [
  0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12, 0x21, 0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07, 0x22, 0x71, 0x14, 0x32, 0x81, 0x91, 0xa1, 0x08, 0x23, 0x42, 0xb1, 0xc1, 0x15, 0x52, 0xd1, 0xf0, 0x24, 0x33, 0x62, 0x72, 0x82, 0x09, 0x0a, 0x16, 0x17, 0x18, 0x19, 0x1a, 0x25, 0x26, 0x27, 0x28, 0x29, 0x2a, 0x34, 0x35, 0x36,
  0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69, 0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89, 0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98,
  0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7, 0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5, 0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda, 0xe1, 0xe2, 0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xf1, 0xf2,
  0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8, 0xf9, 0xfa,
];

interface Huff {
  code: Uint16Array;
  size: Uint8Array;
}

function buildHuff(bits: number[], vals: number[]): Huff {
  const code = new Uint16Array(256);
  const size = new Uint8Array(256);
  let c = 0;
  let k = 0;
  for (let len = 1; len <= 16; len++) {
    for (let i = 0; i < bits[len - 1]; i++) {
      code[vals[k]] = c;
      size[vals[k]] = len;
      c++;
      k++;
    }
    c <<= 1;
  }
  return { code, size };
}

const DC = buildHuff(DC_BITS, DC_VALS);
const AC = buildHuff(AC_BITS, AC_VALS);

// cos table for the separable DCT
const COS = new Float64Array(64);
for (let x = 0; x < 8; x++) for (let u = 0; u < 8; u++) COS[x * 8 + u] = Math.cos(((2 * x + 1) * u * Math.PI) / 16);
const C0 = 1 / Math.SQRT2;

class BitWriter {
  private buf: Uint8Array;
  private len = 0;
  private acc = 0;
  private nbits = 0;
  constructor(size: number) {
    this.buf = new Uint8Array(size);
  }
  private byte(b: number) {
    if (this.len + 2 > this.buf.length) {
      const nb = new Uint8Array(this.buf.length * 2);
      nb.set(this.buf);
      this.buf = nb;
    }
    this.buf[this.len++] = b;
  }
  raw(bytes: number[] | Uint8Array) {
    for (const b of bytes) this.byte(b);
  }
  bits(value: number, count: number) {
    this.acc = (this.acc << count) | (value & ((1 << count) - 1));
    this.nbits += count;
    while (this.nbits >= 8) {
      const b = (this.acc >> (this.nbits - 8)) & 0xff;
      this.byte(b);
      if (b === 0xff) this.byte(0);
      this.nbits -= 8;
      this.acc &= (1 << this.nbits) - 1;
    }
  }
  flush() {
    if (this.nbits > 0) this.bits((1 << (8 - this.nbits)) - 1, 8 - this.nbits);
  }
  result(): Uint8Array {
    return this.buf.subarray(0, this.len);
  }
}

function category(v: number): number {
  let a = Math.abs(v);
  let n = 0;
  while (a) {
    n++;
    a >>= 1;
  }
  return n;
}

function writeValue(w: BitWriter, v: number, n: number) {
  w.bits(v < 0 ? v + (1 << n) - 1 : v, n);
}

/**
 * @param data interleaved CMYK bytes (0 = no ink, 255 = full ink), width*height*4
 * @param quality 1..100
 */
export function encodeCmykJpeg(data: Uint8Array, width: number, height: number, quality = 92): Uint8Array {
  const q = Math.max(1, Math.min(100, quality));
  const scale = q < 50 ? 5000 / q : 200 - q * 2;
  const qt = STD_LUMA_Q.map((v) => Math.max(1, Math.min(255, Math.floor((v * scale + 50) / 100))));
  const w = new BitWriter(Math.max(4096, (width * height * 4) / 6));
  // SOI
  w.raw([0xff, 0xd8]);
  // DQT
  w.raw([0xff, 0xdb, 0x00, 0x43, 0x00]);
  w.raw(ZIGZAG.map((z) => qt[z]));
  // SOF0: 4 components, 1x1 sampling, quant table 0
  w.raw([0xff, 0xc0, 0x00, 8 + 3 * 4, 8, height >> 8, height & 0xff, width >> 8, width & 0xff, 4]);
  for (let c = 1; c <= 4; c++) w.raw([c, 0x11, 0]);
  // DHT: DC 0 and AC 0
  w.raw([0xff, 0xc4, 0x00, 3 + 16 + DC_VALS.length, 0x00, ...DC_BITS, ...DC_VALS]);
  w.raw([0xff, 0xc4, 0x00, 3 + 16 + AC_VALS.length, 0x10, ...AC_BITS, ...AC_VALS]);
  // SOS
  w.raw([0xff, 0xda, 0x00, 6 + 2 * 4, 4]);
  for (let c = 1; c <= 4; c++) w.raw([c, 0x00]);
  w.raw([0, 63, 0]);

  const pred = [0, 0, 0, 0];
  const block = new Float64Array(64);
  const tmp = new Float64Array(64);
  const coef = new Int32Array(64);
  for (let by = 0; by < height; by += 8)
    for (let bx = 0; bx < width; bx += 8)
      for (let comp = 0; comp < 4; comp++) {
        for (let y = 0; y < 8; y++) {
          const sy = Math.min(height - 1, by + y);
          for (let x = 0; x < 8; x++) {
            const sx = Math.min(width - 1, bx + x);
            // samples are stored as ink amounts (0 = no ink), read as-is by PDF DeviceCMYK / ICCBased
            block[y * 8 + x] = data[(sy * width + sx) * 4 + comp] - 128;
          }
        }
        // rows
        for (let y = 0; y < 8; y++)
          for (let u = 0; u < 8; u++) {
            let sum = 0;
            for (let x = 0; x < 8; x++) sum += block[y * 8 + x] * COS[x * 8 + u];
            tmp[y * 8 + u] = sum * (u === 0 ? C0 : 1) * 0.5;
          }
        // columns + quantise
        for (let u = 0; u < 8; u++)
          for (let v = 0; v < 8; v++) {
            let sum = 0;
            for (let y = 0; y < 8; y++) sum += tmp[y * 8 + u] * COS[y * 8 + v];
            const val = sum * (v === 0 ? C0 : 1) * 0.5;
            coef[v * 8 + u] = Math.round(val / qt[v * 8 + u]);
          }
        // DC
        const diff = coef[0] - pred[comp];
        pred[comp] = coef[0];
        const n = category(diff);
        w.bits(DC.code[n], DC.size[n]);
        if (n) writeValue(w, diff, n);
        // AC
        let run = 0;
        for (let k = 1; k < 64; k++) {
          const v = coef[ZIGZAG[k]];
          if (v === 0) {
            run++;
            continue;
          }
          while (run > 15) {
            w.bits(AC.code[0xf0], AC.size[0xf0]);
            run -= 16;
          }
          const s = category(v);
          const sym = (run << 4) | s;
          w.bits(AC.code[sym], AC.size[sym]);
          writeValue(w, v, s);
          run = 0;
        }
        if (run > 0) w.bits(AC.code[0], AC.size[0]);
      }
  w.flush();
  w.raw([0xff, 0xd9]);
  return w.result().slice();
}
