import { instantiate, INTENT_PERCEPTUAL, INTENT_RELATIVE_COLORIMETRIC, TYPE_CMYK_8, TYPE_RGB_8, cmsFLAGS_BLACKPOINTCOMPENSATION, cmsFLAGS_SOFTPROOFING } from 'lcms-wasm';

/** LittleCMS (WASM) helpers for RGB to CMYK conversion and soft proofing. Works in workers and in Node. */

type Lcms = Awaited<ReturnType<typeof instantiate>>;
let lcmsPromise: Promise<Lcms> | null = null;

export function loadLcms(wasmUrl?: string): Promise<Lcms> {
  if (!lcmsPromise) lcmsPromise = instantiate(wasmUrl ? { locateFile: () => wasmUrl } : undefined);
  return lcmsPromise;
}

const transforms = new Map<string, { lcms: Lcms; t: number }>();

async function transformFor(key: string, build: (lcms: Lcms) => number, wasmUrl?: string) {
  let entry = transforms.get(key);
  if (!entry) {
    const lcms = await loadLcms(wasmUrl);
    const t = build(lcms);
    if (!t) throw new Error('Could not create the colour transform (is the profile a valid CMYK printer profile?)');
    entry = { lcms, t };
    transforms.set(key, entry);
  }
  return entry;
}

function openProfile(lcms: Lcms, bytes: Uint8Array): number {
  const p = lcms.cmsOpenProfileFromMem(bytes, bytes.byteLength);
  if (!p) throw new Error('Could not read the ICC profile');
  return p;
}

const CHUNK = 1 << 18; // pixels per call, keeps WASM memory small

/** sRGB RGBA pixels to CMYK (interleaved, 4 bytes per pixel). */
export async function rgbaToCmyk(rgba: Uint8ClampedArray | Uint8Array, profileId: string, profile: Uint8Array, intent: 'relative' | 'perceptual', wasmUrl?: string): Promise<Uint8Array> {
  const { lcms, t } = await transformFor(
    `cmyk:${profileId}:${intent}`,
    (l) => l.cmsCreateTransform(l.cmsCreate_sRGBProfile(), TYPE_RGB_8, openProfile(l, profile), TYPE_CMYK_8, intent === 'perceptual' ? INTENT_PERCEPTUAL : INTENT_RELATIVE_COLORIMETRIC, cmsFLAGS_BLACKPOINTCOMPENSATION),
    wasmUrl,
  );
  const n = rgba.length / 4;
  const out = new Uint8Array(n * 4);
  const rgb = new Uint8Array(Math.min(n, CHUNK) * 3);
  for (let start = 0; start < n; start += CHUNK) {
    const count = Math.min(CHUNK, n - start);
    for (let i = 0; i < count; i++) {
      const s = (start + i) * 4;
      rgb[i * 3] = rgba[s];
      rgb[i * 3 + 1] = rgba[s + 1];
      rgb[i * 3 + 2] = rgba[s + 2];
    }
    const res = lcms.cmsDoTransform(t, rgb.subarray(0, count * 3), count) as Uint8Array;
    out.set(res.subarray(0, count * 4), start * 4);
  }
  return out;
}

/** Simulates the print on screen: sRGB to CMYK and back, in place on RGBA pixels. */
export async function softProofRgba(rgba: Uint8ClampedArray, profileId: string, profile: Uint8Array, intent: 'relative' | 'perceptual', wasmUrl?: string): Promise<void> {
  const { lcms, t } = await transformFor(
    `proof:${profileId}:${intent}`,
    (l) => {
      const srgb = l.cmsCreate_sRGBProfile();
      return l.cmsCreateProofingTransform(srgb, TYPE_RGB_8, srgb, TYPE_RGB_8, openProfile(l, profile), intent === 'perceptual' ? INTENT_PERCEPTUAL : INTENT_RELATIVE_COLORIMETRIC, INTENT_RELATIVE_COLORIMETRIC, cmsFLAGS_SOFTPROOFING | cmsFLAGS_BLACKPOINTCOMPENSATION);
    },
    wasmUrl,
  );
  const n = rgba.length / 4;
  const rgb = new Uint8Array(Math.min(n, CHUNK) * 3);
  for (let start = 0; start < n; start += CHUNK) {
    const count = Math.min(CHUNK, n - start);
    for (let i = 0; i < count; i++) {
      const s = (start + i) * 4;
      rgb[i * 3] = rgba[s];
      rgb[i * 3 + 1] = rgba[s + 1];
      rgb[i * 3 + 2] = rgba[s + 2];
    }
    const res = lcms.cmsDoTransform(t, rgb.subarray(0, count * 3), count) as Uint8Array;
    for (let i = 0; i < count; i++) {
      const s = (start + i) * 4;
      rgba[s] = res[i * 3];
      rgba[s + 1] = res[i * 3 + 1];
      rgba[s + 2] = res[i * 3 + 2];
    }
  }
}
