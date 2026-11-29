import type { PhotoKind } from '../model/types';

export const RAW_EXTENSIONS = ['cr2', 'cr3', 'crw', 'nef', 'nrw', 'arw', 'srf', 'sr2', 'dng', 'orf', 'rw2', 'raf', 'pef', 'srw', 'x3f', '3fr', 'iiq', 'erf', 'kdc', 'mrw', 'rwl'];

const MAP: Record<string, PhotoKind> = {
  jpg: 'jpeg',
  jpeg: 'jpeg',
  jpe: 'jpeg',
  png: 'png',
  webp: 'webp',
  avif: 'avif',
  tif: 'tiff',
  tiff: 'tiff',
  heic: 'heic',
  heif: 'heic',
  hif: 'heic',
};
for (const r of RAW_EXTENSIONS) MAP[r] = 'raw';

export function extOf(name: string): string {
  const i = name.lastIndexOf('.');
  return i < 0 ? '' : name.slice(i + 1).toLowerCase();
}

export function stemOf(name: string): string {
  const base = name.split('/').pop() ?? name;
  const i = base.lastIndexOf('.');
  return i <= 0 ? base : base.slice(0, i);
}

export function kindFromName(name: string): PhotoKind | null {
  if (name.startsWith('._')) return null; // macOS resource forks on external drives
  return MAP[extOf(name)] ?? null;
}

export const ACCEPT_TYPES: FilePickerAcceptType[] = [
  {
    description: 'Photos',
    accept: {
      'image/jpeg': ['.jpg', '.jpeg'],
      'image/png': ['.png'],
      'image/webp': ['.webp'],
      'image/avif': ['.avif'],
      'image/tiff': ['.tif', '.tiff'],
      'image/heic': ['.heic', '.heif', '.hif'],
      'image/x-raw': RAW_EXTENSIONS.map((e) => `.${e}`),
    },
  },
];

export const KIND_LABEL: Record<PhotoKind, string> = {
  jpeg: 'JPEG',
  png: 'PNG',
  webp: 'WebP',
  avif: 'AVIF',
  tiff: 'TIFF',
  heic: 'HEIC',
  raw: 'RAW',
};
