import type { CSSProperties } from 'react';
import type { PaperSpec } from '../../model/types';

/**
 * Approximate on-screen simulation of a paper: tint of the paper white,
 * contrast/black point of the finish, a procedural texture and a gloss
 * sheen. Screen only; never used in exports.
 */

const FINISH_FILTER: Record<PaperSpec['finish'], string> = {
  uncoated: 'contrast(0.86) saturate(0.84) brightness(1.03)',
  matte: 'contrast(0.92) saturate(0.92) brightness(1.02)',
  textured: 'contrast(0.89) saturate(0.88) brightness(1.03)',
  satin: 'contrast(0.97) saturate(0.97)',
  lustre: 'contrast(0.99)',
  gloss: 'contrast(1.03) saturate(1.04)',
};

const TEXTURE: Record<PaperSpec['texture'], { freq: string; octaves: number; alpha: number } | null> = {
  none: null,
  smooth: { freq: '1.1', octaves: 2, alpha: 0.025 },
  felt: { freq: '0.75', octaves: 3, alpha: 0.05 },
  watercolour: { freq: '0.09 0.1', octaves: 4, alpha: 0.06 },
  laid: { freq: '0.012 0.9', octaves: 2, alpha: 0.04 },
  fibre: { freq: '0.02 0.35', octaves: 3, alpha: 0.06 },
  washi: { freq: '0.015 0.25', octaves: 4, alpha: 0.09 },
};

function noiseUrl(freq: string, octaves: number, alpha: number): string {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='${freq}' numOctaves='${octaves}' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.25  0 0 0 0 0.22  0 0 0 0 0.18  0 0 0 ${alpha * 4} -${alpha * 1.2}'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>`;
  return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
}

export function paperFilter(paper: PaperSpec): string {
  return FINISH_FILTER[paper.finish];
}

export function paperOverlays(paper: PaperSpec): CSSProperties[] {
  const layers: CSSProperties[] = [{ background: paper.tone, mixBlendMode: 'multiply' }];
  const tex = TEXTURE[paper.texture];
  if (tex) layers.push({ backgroundImage: noiseUrl(tex.freq, tex.octaves, tex.alpha), backgroundSize: '240px 240px', mixBlendMode: 'multiply' });
  if (paper.texture === 'laid') layers.push({ backgroundImage: 'repeating-linear-gradient(90deg, rgba(90,80,60,0.06) 0 1px, transparent 1px 7px)', mixBlendMode: 'multiply' });
  if (paper.finish === 'gloss' || paper.finish === 'lustre' || paper.finish === 'satin') {
    const a = paper.finish === 'gloss' ? 0.16 : paper.finish === 'lustre' ? 0.08 : 0.05;
    layers.push({ background: `linear-gradient(115deg, rgba(255,255,255,0) 28%, rgba(255,255,255,${a}) 44%, rgba(255,255,255,0) 60%)`, mixBlendMode: 'screen' });
  }
  return layers;
}
