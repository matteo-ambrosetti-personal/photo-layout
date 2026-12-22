import Dexie, { type Table } from 'dexie';
import { decodeFile, encodeJpeg, readMeta, resizeBitmap } from '../imaging/decode';
import { kindFromName } from '../imaging/kinds';
import type { PhotoKind } from '../model/types';
import { emptyFrame, upgrade } from './book';
import { packFile, textEntry, unpackFile } from './projectFile';
import type { BookDoc, BookKind, PageContent, PhotoInfo } from './types';

interface FileRow {
  id: string;
  kind: PhotoKind;
  orientation: number;
  original: Blob;
  preview: Blob;
}

interface DocRow {
  id: string;
  doc: BookDoc;
  /** Given by the person. Without one a project goes by its title. */
  name?: string;
  /** When it was last changed. */
  at?: number;
}

export interface Project {
  id: string;
  name: string;
  doc: BookDoc;
}

/** Saved work, many projects per kind of book, with the full-size photos: everything stays in this browser. */
class BookDb extends Dexie {
  docs!: Table<DocRow, string>;
  files!: Table<FileRow, string>;
  constructor(kindId: string) {
    super(`book-maker-${kindId}`);
    this.version(1).stores({ docs: 'id', files: 'id' });
  }
}

const MIME: Record<string, PhotoKind> = { 'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif', 'image/tiff': 'tiff', 'image/heic': 'heic', 'image/heif': 'heic' };
const PREVIEW_EDGE = 1600;

export class Library {
  private db: BookDb;
  /** Addresses of the on-screen copies, by photo id. */
  readonly urls = new Map<string, string>();

  constructor(private kind: BookKind) {
    this.db = new BookDb(kind.id);
  }

  /** The project asked for, or the one worked on last. Null when there is none. */
  async open(id?: string | null): Promise<Project | null> {
    const row = (id && (await this.db.docs.get(id))) || (await this.rows())[0];
    if (!row) return null;
    // A photo whose file is gone cannot be shown or printed: leave its place empty instead of failing later.
    const doc = upgrade(this.kind, row.doc);
    await this.show(doc.photos.map((p) => p.id));
    const kept = (c: PageContent) => ({ ...c, frames: c.frames.map((f) => (f.photo && !this.urls.has(f.photo) ? emptyFrame() : f)) });
    return { id: row.id, name: row.name ?? '', doc: { ...doc, photos: doc.photos.filter((p) => this.urls.has(p.id)), pages: doc.pages.map(kept), posterPage: kept(doc.posterPage) } };
  }

  /** Every saved project, the last one changed first, with what is needed to draw its front. */
  async list(): Promise<Project[]> {
    const all = (await this.rows()).map((r) => ({ id: r.id, name: r.name ?? '', doc: upgrade(this.kind, r.doc) }));
    await this.show(all.flatMap(({ doc }) => [1, doc.count].flatMap((p) => doc.pages[p - 1]?.frames.flatMap((f) => f.photo ?? []) ?? [])));
    return all;
  }

  private rows = async () => (await this.db.docs.toArray()).sort((a, b) => (b.at ?? 0) - (a.at ?? 0));

  private async show(ids: string[]) {
    const files = await this.db.files.bulkGet([...new Set(ids)].filter((id) => !this.urls.has(id)));
    for (const f of files) if (f) this.urls.set(f.id, URL.createObjectURL(f.preview));
  }

  async save({ id, name, doc }: Project): Promise<void> {
    await this.db.docs.put({ id, name, doc, at: Date.now() });
  }

  /** Deletes a project, and its photos unless another project uses them too. */
  async remove(id: string): Promise<void> {
    const row = await this.db.docs.get(id);
    await this.db.docs.delete(id);
    const used = await this.photosInUse();
    await this.db.files.bulkDelete((row?.doc.photos ?? []).map((p) => p.id).filter((p) => !used.has(p)));
  }

  private photosInUse = async () => new Set((await this.db.docs.toArray()).flatMap((r) => r.doc.photos.map((p) => p.id)));

  /** Frees the space of photos that no project has any more. Only safe while no other tab is at work: it may still undo. */
  async tidy(): Promise<void> {
    const used = await this.photosInUse();
    await this.db.files.bulkDelete((await this.db.files.toCollection().primaryKeys()).filter((id) => !used.has(id)));
  }

  async add(file: File): Promise<PhotoInfo> {
    const kind = kindFromName(file.name) ?? MIME[file.type];
    if (!kind) throw new Error('not a photo');
    const meta = await readMeta(file, kind);
    const { bitmap } = await decodeFile(file, kind, meta.orientation);
    const small = await resizeBitmap(bitmap, PREVIEW_EDGE);
    const preview = await encodeJpeg(small, 0.85);
    const info: PhotoInfo = { id: crypto.randomUUID(), name: file.name, width: bitmap.width, height: bitmap.height, key: photoKey(file) };
    bitmap.close();
    small.close();
    // Copy the bytes: a File can stop being readable once the picker's folder changes.
    const original = new Blob([await file.arrayBuffer()], { type: file.type });
    await this.db.files.put({ id: info.id, kind, orientation: meta.orientation, original, preview });
    this.urls.set(info.id, URL.createObjectURL(preview));
    return info;
  }

  /** Everything a project needs, to open it again in any browser. */
  async pack({ name, doc }: Project, onPhoto: (done: number, total: number) => void): Promise<Blob> {
    const files: Omit<FileRow, 'original' | 'preview'>[] = [];
    const entries = [];
    for (const [i, { id }] of doc.photos.entries()) {
      onPhoto(i, doc.photos.length);
      const f = await this.db.files.get(id);
      if (!f) continue;
      files.push({ id, kind: f.kind, orientation: f.orientation });
      entries.push({ name: `photos/${id}`, data: f.original }, { name: `previews/${id}.jpg`, data: f.preview });
    }
    return packFile([textEntry('book.json', { format: 1, kind: this.kind.id, name, doc, files }), ...entries]);
  }

  /** Puts a packed project back, beside the others. */
  async unpack(file: Blob): Promise<Project> {
    const parts = await unpackFile(file);
    const text = await parts.get('book.json')?.text();
    const book = text ? (JSON.parse(text) as { kind: string; name: string; doc: BookDoc; files: Omit<FileRow, 'original' | 'preview'>[] }) : null;
    if (!book?.doc || book.kind !== this.kind.id) throw new Error('This is not a saved book.');
    for (const f of book.files) {
      const [original, preview] = [parts.get(`photos/${f.id}`), parts.get(`previews/${f.id}.jpg`)];
      if (!original || !preview || (await this.db.files.get(f.id))) continue;
      // Copied, so that nothing depends on the file staying where it is.
      const copy = async (b: Blob, type: string) => new Blob([await b.arrayBuffer()], { type });
      await this.db.files.put({ ...f, original: await copy(original, ''), preview: await copy(preview, 'image/jpeg') });
    }
    const project = { id: crypto.randomUUID(), name: book.name, doc: upgrade(this.kind, book.doc) };
    await this.save(project);
    return project;
  }

  /** The small copy, for the screen. */
  async preview(id: string): Promise<{ source: { file: Blob; kind: PhotoKind; orientation: number }; width: number; height: number }> {
    const f = await this.db.files.get(id);
    if (!f) throw new Error('A photo is missing. Add it again.');
    const bmp = await createImageBitmap(f.preview);
    const { width, height } = bmp;
    bmp.close();
    return { source: { file: f.preview, kind: 'jpeg', orientation: 1 }, width, height };
  }

  async source(id: string): Promise<{ file: Blob; kind: PhotoKind; orientation: number }> {
    const f = await this.db.files.get(id);
    if (!f) throw new Error('A photo is missing. Add it again.');
    return { file: f.original, kind: f.kind, orientation: f.orientation };
  }
}

export const photoKey = (f: File) => `${f.name}|${f.size}|${f.lastModified}`;
