import { zip, type Zippable } from 'fflate';
import { getBlob, db } from '../db/db';
import type { Photo, Project, Sheet } from '../model/types';
import { buildRenderSpec } from './renderSpec';
import type { RenderPiece, RenderRequest, RenderSource } from './render.worker';
import { WorkerPool } from '../imaging/workerPool';
import { PdfWriter } from './pdfWriter';
import { openPrintFile } from '../files/linker';
import { chooseExportFolder, exportFolderName, newExportSubfolder, supportsFolderAccess, writeFile } from '../files/fsAccess';
import { exportFonts } from '../ui/localFonts';
import { buildManifest, manifestCsv } from './manifest';
import { safeName } from './archive';
import { bookPages } from '../model/bookPages';
import { pdfOptions, runPrintExport } from './printExports';
import { loadCmykSetup } from './cmyk/profiles';

export type ExportKind = 'pdf' | 'jpeg' | 'proof' | 'manifest' | 'imposed' | 'pages' | 'dummy' | 'templates' | 'shift-test';

export interface ExportOptions {
  kind: ExportKind;
  sheetIndices: number[];
  dpi: number;
  quality: number;
  includeBleed: boolean;
  splitSpreads: boolean;
  /** The exports folder (each export makes a new subfolder in it); null asks for one. */
  folder: FileSystemDirectoryHandle | null;
  onProgress(done: number, total: number, label: string): void;
  signal?: AbortSignal;
}

export interface ExportResult {
  files: string[];
  folder: string | null;
}

let pool: WorkerPool<RenderRequest, RenderPiece[]> | null = null;
export function renderPool() {
  pool ??= new WorkerPool(() => new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' }), 1);
  return pool;
}

export interface Output {
  folderName: string | null;
  write(name: string, data: Blob): Promise<void>;
  stream(name: string): Promise<{ write(c: Uint8Array): Promise<void>; close(): Promise<void> }>;
  finish(): Promise<void>;
}

/** Names of the export kinds, as used for the folder each export goes in. */
export const EXPORT_LABEL: Record<ExportKind, string> = {
  imposed: 'Printed sheets',
  dummy: 'Folding dummy',
  templates: 'Templates',
  'shift-test': 'Page shift test',
  pages: 'Pages PDF',
  pdf: 'Spreads PDF',
  jpeg: 'JPEG',
  proof: 'Proof',
  manifest: 'Layout manifest',
};

/** Where an export goes: a new subfolder of the exports folder (Chrome), or a zip download elsewhere. */
export interface Destination {
  folder: FileSystemDirectoryHandle | null;
  album: string;
  kind: ExportKind;
}

/** Writes into a new subfolder of the exports folder (Chrome), or collects a zip download elsewhere. */
export async function openOutput(zipName: string, dest: Destination): Promise<Output> {
  if (supportsFolderAccess()) {
    const parent = dest.folder ?? (await chooseExportFolder());
    const dir = await newExportSubfolder(parent, exportFolderName(dest.album, EXPORT_LABEL[dest.kind], new Date()));
    return {
      folderName: `${parent.name}/${dir.name}`,
      write: (name, data) => writeFile(dir, name, data),
      async stream(name) {
        const fh = await dir.getFileHandle(name, { create: true });
        const w = await fh.createWritable();
        return { write: (c) => w.write(c as Uint8Array<ArrayBuffer>), close: () => w.close() };
      },
      async finish() {},
    };
  }
  const files: Zippable = {};
  return {
    folderName: null,
    async write(name, data) {
      files[name] = [new Uint8Array(await data.arrayBuffer()), { level: 0 }];
    },
    async stream(name) {
      const parts: Uint8Array[] = [];
      return {
        write: async (c) => void parts.push(c),
        close: async () => {
          files[name] = [new Uint8Array(await new Blob(parts as Uint8Array<ArrayBuffer>[]).arrayBuffer()), { level: 0 }];
        },
      };
    },
    async finish() {
      const bytes = await new Promise<Uint8Array>((res, rej) => zip(files, (e, d) => (e ? rej(e) : res(d))));
      const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/zip' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${zipName}.zip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    },
  };
}

function pageNumbers(project: Project, index: number): number[] {
  return bookPages(project).pages.filter((p) => p.sheetIndex === index).map((p) => p.number);
}

const p3 = (n: number) => String(n).padStart(3, '0');

function pieceName(project: Project, index: number, suffix: string, ext: string): string {
  const sheet = project.sheets[index];
  if (sheet.kind === 'cover') return `cover.${ext}`;
  const nums = pageNumbers(project, index);
  const map = bookPages(project);
  const half = map.pages.find((p) => p.sheetIndex === index && p.half === suffix);
  if (suffix === 'L' || suffix === 'R') return half ? `page-${p3(half.number)}.${ext}` : `inside-cover-${suffix === 'L' ? 'front' : 'back'}.${ext}`;
  if (nums.length === 2) return `spread-${String(index + 1).padStart(2, '0')}_pages-${p3(nums[0])}-${p3(nums[1])}.${ext}`;
  return `page-${p3(nums[0])}.${ext}`;
}

export async function sourcesFor(sheet: Sheet, photos: Record<string, Photo>, proof: boolean, only?: Set<string>): Promise<Record<string, RenderSource>> {
  const out: Record<string, RenderSource> = {};
  for (const r of sheet.regions)
    for (const f of r.frames) {
      const p = f.placement && photos[f.placement.photoId];
      if (!p || out[p.id] || (only && !only.has(p.id))) continue;
      if (proof) {
        const blob = await getBlob(p.id, 'proxy');
        if (blob) out[p.id] = { file: blob, kind: 'jpeg', orientation: 1 };
      } else {
        const { file, kind } = await openPrintFile(p);
        out[p.id] = { file, kind, orientation: p.orientation };
      }
    }
  return out;
}

const PT = 72 / 25.4;

export async function runExport(project: Project, photos: Record<string, Photo>, opts: ExportOptions): Promise<ExportResult> {
  if (opts.kind === 'imposed' || opts.kind === 'pages' || opts.kind === 'dummy' || opts.kind === 'templates' || opts.kind === 'shift-test') return runPrintExport(project, photos, { ...opts, kind: opts.kind });
  const base = safeName(project.name);
  if (opts.kind === 'manifest') {
    const out = await openOutput(`${base}-layout`, { folder: opts.folder, album: project.name, kind: 'manifest' });
    const folders = Object.fromEntries((await db.folders.toArray()).map((f) => [f.id, f.name]));
    const m = buildManifest(project, photos, folders);
    await out.write(`${base}-layout.json`, new Blob([JSON.stringify(m, null, 2)], { type: 'application/json' }));
    await out.write(`${base}-layout.csv`, new Blob([manifestCsv(m)], { type: 'text/csv' }));
    await out.finish();
    return { files: [`${base}-layout.json`, `${base}-layout.csv`], folder: out.folderName };
  }

  const proof = opts.kind === 'proof';
  const dpi = proof ? Math.min(opts.dpi, 120) : opts.dpi;
  const quality = proof ? 0.8 : opts.quality;
  const includeBleed = proof ? false : opts.includeBleed;
  const out = await openOutput(proof ? `${base}-proof` : base, { folder: opts.folder, album: project.name, kind: opts.kind });
  const fonts = await exportFonts(project);
  const c = project.production.colour;
  const cmyk = !proof && opts.kind === 'pdf' && c.mode === 'cmyk' && c.profileId ? { profileId: c.profileId, intent: c.intent, profile: (await loadCmykSetup(c.profileId)).profile } : undefined;
  const files: string[] = [];
  const indices = opts.sheetIndices;
  const covers = indices.filter((i) => project.sheets[i].kind === 'cover');
  const pages = indices.filter((i) => project.sheets[i].kind !== 'cover');
  const total = indices.length;
  let done = 0;

  const renderSheet = async (i: number): Promise<RenderPiece[]> => {
    if (opts.signal?.aborted) throw new Error('Export cancelled');
    const sheet = project.sheets[i];
    opts.onProgress(done, total, `Reading originals for sheet ${i + 1}...`);
    const sources = await sourcesFor(sheet, photos, proof);
    const spec = buildRenderSpec(project.format, sheet, photos, { dpi, includeBleed, splitSpreads: opts.kind === 'jpeg' && opts.splitSpreads });
    opts.onProgress(done, total, `Rendering sheet ${i + 1} (${spec.widthPx} × ${spec.heightPx} px)...`);
    const pieces = await renderPool().run({ spec, sources, quality, fonts, cmyk });
    done++;
    opts.onProgress(done, total, `Sheet ${i + 1} done`);
    return pieces;
  };

  if (opts.kind === 'jpeg') {
    for (const i of indices) {
      const pieces = await renderSheet(i);
      for (const piece of pieces) {
        const name = pieceName(project, i, piece.suffix, 'jpg');
        await out.write(name, new Blob([piece.jpeg as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }));
        files.push(name);
      }
    }
  } else {
    const writePdf = async (name: string, list: number[]) => {
      if (!list.length) return;
      const s = await out.stream(name);
      const pdf = new PdfWriter((chunk) => s.write(chunk), proof ? {} : await pdfOptions(project));
      try {
        await pdf.begin();
        for (const i of list) {
          for (const piece of await renderSheet(i)) {
            const mediaW = (piece.widthPx / dpi) * 25.4 * PT;
            const mediaH = (piece.heightPx / dpi) * 25.4 * PT;
            const k = mediaW / piece.widthPx;
            const t = piece.trim;
            await pdf.addPage({ jpeg: piece.jpeg, widthPx: piece.widthPx, heightPx: piece.heightPx, mediaW, mediaH, trim: { x: t.x * k, y: mediaH - (t.y + t.h) * k, w: t.w * k, h: t.h * k } });
          }
        }
        await pdf.end(project.name);
      } finally {
        await s.close();
      }
      files.push(name);
    };
    const suffix = proof ? '-proof' : '';
    await writePdf(`${base}${suffix}.pdf`, pages);
    await writePdf(`${base}${suffix}-cover.pdf`, covers);
  }
  await out.finish();
  return { files, folder: out.folderName };
}
