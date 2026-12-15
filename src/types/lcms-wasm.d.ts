// Minimal typings for the parts of lcms-wasm (LittleCMS) used here.
declare module 'lcms-wasm' {
  export interface LcmsModule {
    cmsOpenProfileFromMem(data: Uint8Array, size: number): number;
    cmsCloseProfile(profile: number): void;
    cmsCreate_sRGBProfile(): number;
    cmsCreateTransform(input: number, inputFormat: number, output: number, outputFormat: number, intent: number, flags: number): number;
    cmsCreateProofingTransform(input: number, inputFormat: number, output: number, outputFormat: number, proofing: number, intent: number, proofingIntent: number, flags: number): number;
    cmsDeleteTransform(transform: number): void;
    cmsDoTransform(transform: number, input: Uint8Array, size: number): Uint8Array;
    cmsGetProfileInfoASCII(profile: number, info: number, language: string, country: string): string;
    cmsGetColorSpaceASCII(profile: number): string;
  }
  export function instantiate(opts?: { locateFile?(name: string): string }): Promise<LcmsModule>;
  export const TYPE_RGB_8: number;
  export const TYPE_RGBA_8: number;
  export const TYPE_CMYK_8: number;
  export const INTENT_PERCEPTUAL: number;
  export const INTENT_RELATIVE_COLORIMETRIC: number;
  export const cmsFLAGS_BLACKPOINTCOMPENSATION: number;
  export const cmsFLAGS_SOFTPROOFING: number;
  export const cmsInfoDescription: number;
}
