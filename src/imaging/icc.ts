/** Reads the human readable description of an ICC profile (v2 'desc' or v4 'mluc'). */
export function iccDescription(icc: Uint8Array): string | null {
  try {
    const dv = new DataView(icc.buffer, icc.byteOffset, icc.byteLength);
    const count = dv.getUint32(128);
    for (let i = 0; i < count; i++) {
      const base = 132 + i * 12;
      const sig = String.fromCharCode(icc[base], icc[base + 1], icc[base + 2], icc[base + 3]);
      if (sig !== 'desc') continue;
      const off = dv.getUint32(base + 4);
      const type = String.fromCharCode(icc[off], icc[off + 1], icc[off + 2], icc[off + 3]);
      if (type === 'desc') {
        const len = dv.getUint32(off + 8);
        return new TextDecoder('latin1').decode(icc.subarray(off + 12, off + 12 + len)).replace(/\0+$/, '');
      }
      if (type === 'mluc') {
        const strLen = dv.getUint32(off + 16 + 4);
        const strOff = dv.getUint32(off + 16 + 8);
        const bytes = icc.subarray(off + strOff, off + strOff + strLen);
        let s = '';
        for (let k = 0; k + 1 < bytes.length; k += 2) s += String.fromCharCode((bytes[k] << 8) | bytes[k + 1]);
        return s.replace(/\0+$/, '');
      }
    }
  } catch {
    /* malformed profile */
  }
  return null;
}

export function isSrgbName(name: string | null): boolean {
  if (!name) return true; // untagged images are treated as sRGB
  return /srgb|iec\s*61966|display p3|sRGB/i.test(name);
}
