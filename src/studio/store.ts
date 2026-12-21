import { createStore, type StoreApi } from 'zustand';
import { contentOf, designOf, emptyPage, fillEmpty, fitPages, newDoc, ownerOf, partnerOf, planOf, upgrade, usedPhotos, withPhoto } from './book';
import { exportBook, saveFile, type Output } from './export';
import { Library, photoKey } from './photos';
import type { BookDoc, BookKind, PageContent } from './types';

export interface StudioState {
  ready: boolean;
  doc: BookDoc;
  past: BookDoc[];
  future: BookDoc[];
  /** Selected page; 0 is the poster. */
  selected: number | null;
  busy: { label: string; done: number; total: number } | null;
  notice: string | null;
}

export interface Studio {
  kind: BookKind;
  lib: Library;
  store: StoreApi<StudioState>;
  edit(change: (d: BookDoc) => BookDoc, group?: string): void;
  setPage(page: number, patch: Partial<PageContent>, group?: string): void;
  putPhoto(page: number, photo: string | null): void;
  swap(a: number, b: number): void;
  setWide(page: number, wide: boolean): void;
  /** Gives every page the look of this page's words, or its colour. */
  copyToAll(page: number, what: 'words' | 'background'): void;
  setDesign(id: string): void;
  setCount(count: number): void;
  setPoster(on: boolean): void;
  removePhoto(id: string): void;
  addPhotos(files: File[]): Promise<void>;
  undo(): void;
  redo(): void;
  startOver(): void;
  select(page: number | null): void;
  dismiss(): void;
  download(what: Output): Promise<void>;
}

const HISTORY = 60;

export function createStudio(kind: BookKind): Studio {
  const lib = new Library(kind.id);
  const store = createStore<StudioState>(() => ({ ready: false, doc: newDoc(kind), past: [], future: [], selected: null, busy: null, notice: null }));
  const { getState: get, setState: set } = store;
  const hasPoster = (d: BookDoc) => d.poster && designOf(kind, d).posterBack;

  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    clearTimeout(saveTimer);
    saveTimer = undefined;
    lib.save(get().doc).catch(() => set({ notice: 'Your browser could not save this. It may be out of space, or in private mode.' }));
  };
  const changed = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 300);
  };
  if (typeof window !== 'undefined') window.addEventListener('pagehide', () => saveTimer && flush());

  void lib
    .open()
    .then((saved) => {
      if (!saved) return set({ ready: true });
      const design = kind.designs.find((d) => d.id === saved.design) ?? kind.designs[0];
      const ok = design.id === saved.design;
      const count = ok ? saved.count : design.pages.start;
      set({ ready: true, doc: { ...upgrade(kind, saved), design: design.id, count, pages: fitPages(upgrade(kind, saved).pages, count) } });
    })
    .catch(() => set({ ready: true, notice: 'This browser does not keep your work (private mode, perhaps). Download it before you close the page.' }));

  // Typing or dragging makes many small edits: those that share a group undo as one.
  let lastGroup: string | undefined;
  let lastAt = 0;
  const edit: Studio['edit'] = (change, group) => {
    const { doc, past } = get();
    const next = change(doc);
    if (next === doc) return;
    const now = Date.now();
    const joined = !!group && group === lastGroup && now - lastAt < 1200;
    lastGroup = group;
    lastAt = now;
    set({ doc: next, past: joined ? past : [...past.slice(1 - HISTORY), doc], future: [] });
    changed();
  };

  const patch = (d: BookDoc, page: number, fn: (c: PageContent) => PageContent): BookDoc => (page === 0 ? { ...d, posterPage: fn(d.posterPage) } : { ...d, pages: d.pages.map((c, i) => (i === page - 1 ? fn(c) : c)) });

  /** Turns a photo on its side when the poster and the photo are different shapes. */
  const put = (d: BookDoc, page: number, photo: string | null): BookDoc =>
    patch(d, page, (c) => {
      const next = withPhoto(c, photo);
      const info = d.photos.find((p) => p.id === photo);
      if (page !== 0 || !info) return next;
      const { sheet } = planOf(kind, d);
      return { ...next, turn: info.width > info.height === sheet.w > sheet.h ? 0 : 90 };
    });

  const step = (from: 'past' | 'future') => {
    const s = get();
    const list = s[from];
    if (!list.length) return;
    const doc = list[list.length - 1];
    lastGroup = undefined;
    set({ doc, past: from === 'past' ? list.slice(0, -1) : [...s.past, s.doc], future: from === 'past' ? [...s.future, s.doc] : list.slice(0, -1), selected: s.selected !== null && s.selected > doc.count ? null : s.selected });
    changed();
  };

  return {
    kind,
    lib,
    store,
    edit,
    setPage: (page, p, group) => edit((d) => patch(d, page, (c) => ({ ...c, ...p })), group && `${group}-${page}`),
    putPhoto: (page, photo) => edit((d) => put(d, ownerOf(d, page), photo)),
    swap: (a, b) =>
      edit((d) => {
        const x = ownerOf(d, a);
        const y = ownerOf(d, b);
        if (x === y) return d;
        // Only the photos trade places: words, like a title on the cover, belong to their page.
        const A = contentOf(d, x);
        const B = contentOf(d, y);
        const carry = (from: PageContent, to: PageContent): PageContent => ({ ...to, photo: from.photo, fit: from.fit, zoom: from.zoom, cx: from.cx, cy: from.cy, turn: from.turn, wide: to.wide && !!from.photo });
        return patch(patch(d, x, () => carry(B, A)), y, () => carry(A, B));
      }),
    setWide: (page, wide) =>
      edit((d) => {
        const owner = ownerOf(d, page);
        const other = partnerOf(owner, d.count);
        const next = patch(d, owner, (c) => ({ ...c, wide: wide && !!c.photo, zoom: 1, cx: 0.5, cy: 0.5 }));
        // The neighbour keeps its own photo underneath: it shows again when this one stops running across.
        if (wide) return patch(next, other, (c) => ({ ...c, wide: false }));
        const c = contentOf(next, other);
        const spare = c.photo || c.text.trim() ? undefined : d.photos.find((p) => !usedPhotos(next, hasPoster(next)).has(p.id));
        return spare ? put(next, other, spare.id) : next;
      }),
    copyToAll: (page, what) =>
      edit((d) => {
        const c = contentOf(d, page);
        if (what === 'background') {
          const plain = (x: PageContent) => ({ ...x, background: null });
          return { ...d, background: c.background ?? d.background, pages: d.pages.map(plain), posterPage: plain(d.posterPage) };
        }
        const { scale, bold, italic, align, valign, place, color } = c;
        const same = (x: PageContent) => ({ ...x, font: null, scale, bold, italic, align, valign, place, color });
        return { ...d, font: c.font ?? d.font, pages: d.pages.map(same), posterPage: same(d.posterPage) };
      }),
    setDesign: (id) => {
      const design = kind.designs.find((d) => d.id === id);
      if (!design || get().doc.design === id) return;
      const count = design.pages.start;
      edit((d) => {
        const next = { ...d, design: id, count, pages: fitPages(d.pages, count) };
        return fillEmpty(next, hasPoster(next));
      });
      const { selected } = get();
      if (selected !== null && (selected > count || selected === 0)) set({ selected: null });
    },
    setCount: (count) => {
      edit((d) => {
        const next = { ...d, count, pages: fitPages(d.pages, count) };
        return fillEmpty(next, hasPoster(next));
      });
      if ((get().selected ?? 0) > count) set({ selected: null });
    },
    setPoster: (on) => {
      edit((d) => ({ ...d, poster: on }));
      set({ selected: on ? 0 : get().selected === 0 ? null : get().selected });
    },
    removePhoto: (id) =>
      edit((d) => {
        const drop = (c: PageContent) => (c.photo === id ? withPhoto(c, null) : c);
        return { ...d, photos: d.photos.filter((p) => p.id !== id), pages: d.pages.map(drop), posterPage: drop(d.posterPage) };
      }),
    addPhotos: async (files) => {
      if (get().busy || !files.length) return;
      const known = new Set(get().doc.photos.map((p) => p.key));
      const list = files.filter((f) => !known.has(photoKey(f))).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      if (!list.length) return set({ notice: files.length === 1 ? 'That photo is already here.' : 'Those photos are already here.' });
      const failed: string[] = [];
      const added: BookDoc['photos'] = [];
      set({ notice: null });
      for (const [i, f] of list.entries()) {
        set({ busy: { label: 'Adding photos', done: i, total: list.length } });
        try {
          added.push(await lib.add(f));
        } catch (e) {
          failed.push(e instanceof DOMException && e.name === 'QuotaExceededError' ? `${f.name} (no space left in the browser)` : f.name);
        }
      }
      set({ busy: null });
      if (added.length)
        edit((d) => {
          const next = { ...d, photos: [...d.photos, ...added] };
          return fillEmpty(next, hasPoster(next));
        });
      if (failed.length) set({ notice: `Could not open ${failed.slice(0, 3).join(', ')}${failed.length > 3 ? ` and ${failed.length - 3} more` : ''}.` });
    },
    undo: () => step('past'),
    redo: () => step('future'),
    startOver: () => {
      edit((d) => ({ ...newDoc(kind), design: d.design, paper: d.paper, paperMm: d.paperMm, compensate: d.compensate, foldFront: d.foldFront, foldBack: d.foldBack, count: d.count, pages: fitPages([], d.count), posterPage: emptyPage() }));
      set({ selected: null });
    },
    select: (selected) => set({ selected }),
    dismiss: () => set({ notice: null }),
    download: async (what) => {
      if (get().busy) return;
      const label = what === 'practice' ? 'Making the practice sheet' : 'Making your file';
      set({ busy: { label, done: 0, total: 1 }, notice: null });
      try {
        saveFile(await exportBook(kind, get().doc, lib, what, (done, total) => set({ busy: { label, done, total } })));
      } catch (e) {
        set({ notice: `The file could not be made: ${e instanceof Error ? e.message : 'unknown problem'}` });
      } finally {
        set({ busy: null });
      }
    },
  };
}
