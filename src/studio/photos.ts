import Dexie, { type Table } from 'dexie';
import { decodeFile, encodeJpeg, readMeta, resizeBitmap } from '../imaging/decode';
import { kindFromName } from '../imaging/kinds';
import type { PhotoKind } from '../model/types';
import { emptyFrame, upgrade } from './book';
import type { BookDoc, BookKind, PageContent, PhotoInfo } from './types';

interface FileRow {
  id: string;
  kind: PhotoKind;
  orientation: number;
  original: Blob;
  preview: Blob;
}

/** Saved work, one book per kind, with the full-size photos: everything stays in this browser. */
class BookDb extends Dexie {
  docs!: Table<{ id: string; doc: BookDoc }, string>;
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

  async open(): Promise<BookDoc | null> {
    const row = await this.db.docs.get('current');
    const keep = new Set(row?.doc.photos.map((p) => p.id));
    for (const f of await this.db.files.toArray()) {
      if (keep.has(f.id)) this.urls.set(f.id, URL.createObjectURL(f.preview));
      else await this.db.files.delete(f.id);
    }
    if (!row) return null;
    // A photo whose file is gone cannot be shown or printed: leave its place empty instead of failing later.
    const doc = upgrade(this.kind, row.doc);
    const kept = (c: PageContent) => ({ ...c, frames: c.frames.map((f) => (f.photo && !this.urls.has(f.photo) ? emptyFrame() : f)) });
    return { ...doc, photos: doc.photos.filter((p) => this.urls.has(p.id)), pages: doc.pages.map(kept), posterPage: kept(doc.posterPage) };
  }

  async save(doc: BookDoc): Promise<void> {
    await this.db.docs.put({ id: 'current', doc });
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

  async source(id: string): Promise<{ file: Blob; kind: PhotoKind; orientation: number }> {
    const f = await this.db.files.get(id);
    if (!f) throw new Error('A photo is missing. Add it again.');
    return { file: f.original, kind: f.kind, orientation: f.orientation };
  }
}

export const photoKey = (f: File) => `${f.name}|${f.size}|${f.lastModified}`;
