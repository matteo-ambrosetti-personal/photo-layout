import { srgbIcc } from './srgbIcc';

/** Inserts an sRGB ICC profile (APP2) into a JPEG so printers read the colours correctly. */
export function injectIcc(jpeg: Uint8Array, icc: Uint8Array = srgbIcc()): Uint8Array {
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) throw new Error('Not a JPEG');
  // Insert after SOI and any APP0 (JFIF) segment.
  let at = 2;
  if (jpeg[2] === 0xff && jpeg[3] === 0xe0) at = 4 + ((jpeg[4] << 8) | jpeg[5]);
  const header = new TextEncoder().encode('ICC_PROFILE\0');
  const segLen = 2 + header.length + 2 + icc.length;
  const seg = new Uint8Array(2 + segLen);
  seg[0] = 0xff;
  seg[1] = 0xe2;
  seg[2] = segLen >> 8;
  seg[3] = segLen & 0xff;
  seg.set(header, 4);
  seg[4 + header.length] = 1;
  seg[5 + header.length] = 1;
  seg.set(icc, 6 + header.length);
  const out = new Uint8Array(jpeg.length + seg.length);
  out.set(jpeg.subarray(0, at), 0);
  out.set(seg, at);
  out.set(jpeg.subarray(at), at + seg.length);
  return out;
}
