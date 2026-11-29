import type { AlbumFormat, Binding } from './types';

export interface FormatPreset {
  id: string;
  name: string;
  group: 'Square' | 'Landscape' | 'Portrait';
  widthMm: number;
  heightMm: number;
}

const IN = 25.4;

export const FORMAT_PRESETS: FormatPreset[] = [
  { id: 'sq-20', name: '20 × 20 cm', group: 'Square', widthMm: 200, heightMm: 200 },
  { id: 'sq-25', name: '25 × 25 cm', group: 'Square', widthMm: 250, heightMm: 250 },
  { id: 'sq-30', name: '30 × 30 cm', group: 'Square', widthMm: 300, heightMm: 300 },
  { id: 'sq-8in', name: '8 × 8 in', group: 'Square', widthMm: 8 * IN, heightMm: 8 * IN },
  { id: 'sq-10in', name: '10 × 10 in', group: 'Square', widthMm: 10 * IN, heightMm: 10 * IN },
  { id: 'sq-12in', name: '12 × 12 in', group: 'Square', widthMm: 12 * IN, heightMm: 12 * IN },
  { id: 'ls-a4', name: 'A4 landscape', group: 'Landscape', widthMm: 297, heightMm: 210 },
  { id: 'ls-a3', name: 'A3 landscape', group: 'Landscape', widthMm: 420, heightMm: 297 },
  { id: 'ls-30x20', name: '30 × 20 cm', group: 'Landscape', widthMm: 300, heightMm: 200 },
  { id: 'ls-11x8', name: '11 × 8.5 in', group: 'Landscape', widthMm: 11 * IN, heightMm: 8.5 * IN },
  { id: 'ls-14x11', name: '14 × 11 in', group: 'Landscape', widthMm: 14 * IN, heightMm: 11 * IN },
  { id: 'pt-a4', name: 'A4 portrait', group: 'Portrait', widthMm: 210, heightMm: 297 },
  { id: 'pt-a3', name: 'A3 portrait', group: 'Portrait', widthMm: 297, heightMm: 420 },
  { id: 'pt-20x30', name: '20 × 30 cm', group: 'Portrait', widthMm: 200, heightMm: 300 },
  { id: 'pt-8x11', name: '8.5 × 11 in', group: 'Portrait', widthMm: 8.5 * IN, heightMm: 11 * IN },
];

export function presetById(id: string | null): FormatPreset | undefined {
  return FORMAT_PRESETS.find((p) => p.id === id);
}

export function makeFormat(preset: FormatPreset | { widthMm: number; heightMm: number; id?: string }, binding: Binding): AlbumFormat {
  return {
    presetId: 'id' in preset && preset.id ? preset.id : null,
    widthMm: round2(preset.widthMm),
    heightMm: round2(preset.heightMm),
    binding,
    bleedMm: 3,
    safeMm: 5,
    marginMm: 10,
    gapMm: 4,
    exportDpi: 300,
    spineMm: 10,
  };
}

export function describeFormat(f: AlbumFormat): string {
  const preset = presetById(f.presetId);
  const size = preset ? preset.name : `${fmtMm(f.widthMm)} × ${fmtMm(f.heightMm)} mm`;
  return `${size}, ${f.binding === 'spreads' ? 'layflat spreads' : 'single pages'}`;
}

export function fmtMm(mm: number): string {
  return String(Math.round(mm * 10) / 10);
}

export function mmToUnit(mm: number, units: 'mm' | 'in'): number {
  return units === 'in' ? mm / IN : mm;
}

export function unitToMm(v: number, units: 'mm' | 'in'): number {
  return units === 'in' ? v * IN : v;
}

export function fmtLength(mm: number, units: 'mm' | 'in'): string {
  if (units === 'in') return `${(mm / IN).toFixed(2)} in`;
  return `${fmtMm(mm)} mm`;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}
