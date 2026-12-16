import { create } from 'zustand';
import type { FontDef, FontFaceDef } from './fonts-registry';
import type { Project } from '../model/types';
import { absoluteFonts, bundledFont, loadFamily, useFontEpoch } from './fonts';
import { DEFAULT_FONT } from '../model/text';

/**
 * Fonts installed on this computer, through Chrome's Local Font Access (the browser asks the
 * user first). Each family keeps up to four faces: regular, bold, italic and bold italic.
 */

interface LocalFontData {
  family: string;
  fullName: string;
  postscriptName: string;
  style: string;
  blob(): Promise<Blob>;
}

type Face = { weight: 400 | 700; style: 'normal' | 'italic'; font: LocalFontData; data?: ArrayBuffer };

export type LocalStatus = 'unsupported' | 'idle' | 'asking' | 'ready' | 'denied';

export const useLocalFonts = create<{ status: LocalStatus; families: string[]; error: string | null }>(() => ({
  status: localFontsSupported() ? 'idle' : 'unsupported',
  families: [],
  error: null,
}));

const faces = new Map<string, Face[]>();
const registered = new Map<string, Promise<void>>();

export function localFontsSupported(): boolean {
  return typeof window !== 'undefined' && 'queryLocalFonts' in window;
}

const WEIGHTS: [RegExp, number][] = [
  [/thin|hairline/i, 100],
  [/extra ?light|ultra ?light/i, 200],
  [/light/i, 300],
  [/medium/i, 500],
  [/semi ?bold|demi ?bold/i, 600],
  [/extra ?bold|ultra ?bold/i, 800],
  [/black|heavy/i, 900],
  [/bold/i, 700],
];

/** The weight and slant a style name such as "Bold Italic" or "Light Oblique" stands for. */
export function parseStyle(style: string): { weight: number; italic: boolean } {
  const italic = /italic|oblique|slanted/i.test(style);
  const w = WEIGHTS.find(([re]) => re.test(style));
  return { weight: w ? w[1] : 400, italic };
}

/** Picks the faces closest to regular, bold, italic and bold italic among a family's styles. */
export function pickFaces<T extends { style: string }>(fonts: T[]): { weight: 400 | 700; style: 'normal' | 'italic'; font: T }[] {
  const out: { weight: 400 | 700; style: 'normal' | 'italic'; font: T }[] = [];
  for (const weight of [400, 700] as const)
    for (const italic of [false, true]) {
      let best: T | null = null;
      let bestD = Infinity;
      for (const f of fonts) {
        const s = parseStyle(f.style);
        if (s.italic !== italic) continue;
        // Prefer the plain names ("Regular", "Bold") over near weights, and heavier over lighter (as CSS does).
        const d = Math.abs(s.weight - weight) + (/^(regular|roman|book|normal|plain|bold|italic|bold italic)$/i.test(f.style.trim()) ? 0 : 1) + (s.weight < weight ? 0.5 : 0);
        if (d < bestD) {
          bestD = d;
          best = f;
        }
      }
      // A bold face must be clearly heavier than the regular one, else the browser emboldens.
      if (best && (weight === 400 ? bestD < 202 : bestD < 102)) out.push({ weight, style: italic ? 'italic' : 'normal', font: best });
    }
  return out;
}

async function query(): Promise<void> {
  const q = (window as unknown as { queryLocalFonts(): Promise<LocalFontData[]> }).queryLocalFonts;
  const all = await q.call(window);
  const byFamily = new Map<string, LocalFontData[]>();
  for (const f of all) byFamily.set(f.family, [...(byFamily.get(f.family) ?? []), f]);
  faces.clear();
  for (const [family, list] of byFamily) faces.set(family, pickFaces(list));
  useLocalFonts.setState({ status: 'ready', families: [...byFamily.keys()].sort((a, b) => a.localeCompare(b)), error: null });
}

/** Asks for the fonts on this computer (call from a click: Chrome shows its permission prompt). */
export async function askForLocalFonts(): Promise<boolean> {
  if (!localFontsSupported()) return false;
  useLocalFonts.setState({ status: 'asking' });
  try {
    await query();
    return true;
  } catch (e) {
    const denied = e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
    useLocalFonts.setState({ status: denied ? 'denied' : 'idle', error: denied ? 'Chrome did not allow access to the fonts on this computer.' : String(e) });
    return false;
  }
}

let restoring: Promise<void> | null = null;

/** Lists the local fonts without asking, when the user already allowed it before. */
export function restoreLocalFonts(): Promise<void> {
  if (!localFontsSupported() || useLocalFonts.getState().status === 'ready') return Promise.resolve();
  restoring ??= (async () => {
    try {
      const p = await navigator.permissions.query({ name: 'local-fonts' as PermissionName });
      if (p.state === 'granted') await query();
    } catch {
      // Permission name unknown to this browser: wait for a click.
    } finally {
      restoring = null;
    }
  })();
  return restoring;
}

export function hasLocalFamily(family: string): boolean {
  return faces.has(family);
}

async function faceData(face: Face): Promise<ArrayBuffer> {
  face.data ??= await (await face.font.blob()).arrayBuffer();
  return face.data;
}

/** Makes a local family usable on screen (reads its files once). */
export function loadLocalFamily(family: string): Promise<void> {
  const list = faces.get(family);
  if (!list) return Promise.resolve();
  let p = registered.get(family);
  if (!p) {
    p = (async () => {
      for (const f of list) {
        const ff = new FontFace(family, await faceData(f), { weight: String(f.weight), style: f.style });
        document.fonts.add(ff);
        await ff.load().catch(() => undefined);
      }
      useFontEpoch.getState().bump();
    })();
    registered.set(family, p);
  }
  return p;
}

/** Families used by the album's text, by where they come from. */
export function projectFamilies(project: Project): { bundled: Set<string>; local: Set<string> } {
  const bundled = new Set<string>();
  const local = new Set<string>();
  for (const s of project.sheets)
    for (const r of s.regions)
      for (const t of r.texts) {
        if (!t.text.trim()) continue;
        if (t.fontSource === 'local' && !bundledFont(t.fontFamily)) local.add(t.fontFamily);
        else bundled.add(t.fontFamily);
      }
  return { bundled, local };
}

/** The fonts the render worker needs for this album: bundled files by URL, local ones by their bytes. */
export async function exportFonts(project: Project): Promise<FontDef[]> {
  const { bundled, local } = projectFamilies(project);
  // The default font stands in for a font that is missing.
  if (bundled.size || local.size) bundled.add(DEFAULT_FONT);
  if (local.size) await restoreLocalFonts();
  // Text is measured on this thread when the pages are laid out, so the fonts load here too.
  await Promise.all([...[...bundled].map(loadFamily), ...[...local].map(loadLocalFamily)]);
  const out = absoluteFonts(bundled);
  for (const family of local) {
    const list = faces.get(family);
    if (!list) continue;
    const defs: FontFaceDef[] = [];
    for (const f of list) defs.push({ weight: f.weight, style: f.style, url: '', data: await faceData(f) });
    out.push({ family, label: family, group: 'On this computer', faces: defs });
  }
  return out;
}

/** Whether text in this font prints as designed here: bundled fonts always do, local ones once read. */
export function fontAvailable(family: string, source: 'bundled' | 'local' | undefined): boolean {
  return source !== 'local' || !!bundledFont(family) || hasLocalFamily(family);
}
