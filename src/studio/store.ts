import { createStore, type StoreApi } from 'zustand';
import { contentOf, designOf, emptyFrame, emptyPage, fillEmpty, fitPages, isCover, newDoc, ownerOf, partnerOf, planOf, shownFrames, withFrame, withPhoto } from './book';
import { exportBook, saveFile, type Output } from './export';
import { Library, photoKey } from './photos';
import type { BookDoc, BookKind, PageContent, PhotoFrame } from './types';

export type View = 'pages' | 'single' | 'sheets' | 'book';
export interface Spot {
  page: number;
  frame: number;
}

export interface StudioState {
  ready: boolean;
  doc: BookDoc;
  past: BookDoc[];
  future: BookDoc[];
  /** Selected page; 0 is the poster. */
  selected: number | null;
  /** Selected place for a photo on that page. */
  frame: number;
  view: View;
  /** Draw on the printed sheet how far the paper's thickness moves the pages. */
  showShift: boolean;
  busy: { label: string; done: number; total: number } | null;
  notice: string | null;
}

export interface Studio {
  kind: BookKind;
  lib: Library;
  store: StoreApi<StudioState>;
  edit(change: (d: BookDoc) => BookDoc, group?: string): void;
  setPage(page: number, patch: Partial<PageContent>, group?: string): void;
  setFrame(at: Spot, patch: Partial<PhotoFrame>, group?: string): void;
  putPhoto(at: Spot, photo: string | null): void;
  swap(a: Spot, b: Spot): void;
  setAcross(at: Spot, on: boolean): void;
  setLayout(page: number, layout: string): void;
  /** Gives every page the look of this page's words, its colour, or its layout. */
  copyToAll(page: number, what: 'words' | 'background' | 'layout'): void;
  setDesign(id: string): void;
  setCount(count: number): void;
  setPoster(on: boolean): void;
  removePhoto(id: string): void;
  addPhotos(files: File[]): Promise<void>;
  undo(): void;
  redo(): void;
  startOver(): void;
  select(page: number | null, frame?: number): void;
  show(view: View): void;
  setShowShift(on: boolean): void;
  dismiss(): void;
  download(what: Output): Promise<void>;
}

const HISTORY = 60;

export function createStudio(kind: BookKind): Studio {
  const lib = new Library(kind);
  const store = createStore<StudioState>(() => ({ ready: false, doc: newDoc(kind), past: [], future: [], selected: null, frame: 0, view: 'pages', showShift: false, busy: null, notice: null }));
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
      set({ ready: true, doc: { ...saved, design: design.id, count, pages: fitPages(saved.pages, count) } });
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
  const put = (d: BookDoc, { page, frame }: Spot, photo: string | null): BookDoc =>
    patch(d, page, (c) => {
      const next = withPhoto(c, photo, frame);
      const info = d.photos.find((p) => p.id === photo);
      if (page !== 0 || !info || shownFrames(c).length > 1) return next;
      const { sheet } = planOf(kind, d);
      return withFrame(next, frame, { turn: info.width > info.height === sheet.w > sheet.h ? 0 : 90 });
    });

  /** Where a photo shown at a spot is kept: a page may show its neighbour's. */
  const kept = (d: BookDoc, at: Spot): Spot => {
    const page = ownerOf(d, at.page);
    const c = contentOf(d, page);
    return { page, frame: page === at.page && c.across === null ? at.frame : (c.across ?? at.frame) };
  };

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
    setFrame: (at, p, group) =>
      edit((d) => {
        const { page, frame } = kept(d, at);
        return patch(d, page, (c) => withFrame(c, frame, p));
      }, group && `${group}-${at.page}-${at.frame}`),
    putPhoto: (at, photo) => edit((d) => put(d, kept(d, at), photo)),
    swap: (a, b) =>
      edit((d) => {
        const x = kept(d, a);
        const y = kept(d, b);
        if (x.page === y.page && x.frame === y.frame) return d;
        // Only the photos trade places: words and layouts belong to their page.
        const A = contentOf(d, x.page).frames[x.frame] ?? emptyFrame();
        const B = contentOf(d, y.page).frames[y.frame] ?? emptyFrame();
        const give = (c: PageContent, frame: number, f: PhotoFrame) => ({ ...withFrame(c, frame, f), across: f.photo || c.across !== frame ? c.across : null });
        return patch(patch(d, x.page, (c) => give(c, x.frame, B)), y.page, (c) => give(c, y.frame, A));
      }),
    setAcross: (at, on) =>
      edit((d) => {
        const { page, frame } = kept(d, at);
        const other = partnerOf(page, d.count);
        const next = patch(d, page, (c) => ({ ...withFrame(c, frame, { zoom: 1, cx: 0.5, cy: 0.5 }), across: on && c.frames[frame]?.photo ? frame : null }));
        // The neighbour keeps its own photos underneath: they show again when this one stops running across.
        if (on) return patch(next, other, (c) => ({ ...c, across: null }));
        const c = contentOf(next, other);
        return c.frames.some((f) => f.photo) || c.text.trim() ? next : fillEmpty(next, hasPoster(next), other);
      }),
    setLayout: (page, layout) => {
      edit((d) => {
        const owner = ownerOf(d, page);
        const next = patch(d, owner, (c) => ({ ...c, layout, across: null }));
        return owner === 0 ? next : fillEmpty(next, hasPoster(next), owner);
      });
      set({ frame: 0 });
    },
    copyToAll: (page, what) =>
      edit((d) => {
        const c = contentOf(d, page);
        const all = (change: (x: PageContent) => PageContent) => ({ ...d, pages: d.pages.map(change), posterPage: change(d.posterPage) });
        if (what === 'background') return { ...all((x) => ({ ...x, background: null })), background: c.background ?? d.background };
        if (what === 'layout') {
          // The front, the back and the poster keep their own.
          const next = { ...d, pages: d.pages.map((x, i) => (isCover(d, i + 1) ? x : { ...x, layout: c.layout, bleed: c.bleed, across: null })) };
          return fillEmpty(next, hasPoster(next));
        }
        const { scale, bold, italic, align, valign, place, room, color } = c;
        return { ...all((x) => ({ ...x, font: null, scale, bold, italic, align, valign, place, room, color })), font: c.font ?? d.font };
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
      if (selected !== null && (selected > count || selected === 0)) set({ selected: null, frame: 0 });
    },
    setCount: (count) => {
      edit((d) => {
        const next = { ...d, count, pages: fitPages(d.pages, count) };
        return fillEmpty(next, hasPoster(next));
      });
      if ((get().selected ?? 0) > count) set({ selected: null, frame: 0 });
    },
    setPoster: (on) => {
      edit((d) => ({ ...d, poster: on }));
      set(on ? { selected: 0, frame: 0 } : get().selected === 0 ? { selected: null, frame: 0 } : {});
    },
    removePhoto: (id) =>
      edit((d) => {
        const drop = (c: PageContent) => ({ ...c, frames: c.frames.map((f) => (f.photo === id ? emptyFrame() : f)), across: c.across !== null && c.frames[c.across]?.photo === id ? null : c.across });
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
      set({ selected: null, frame: 0 });
    },
    select: (selected, frame = 0) => set({ selected, frame }),
    show: (view) => set(view === 'single' && get().selected === null ? { view, selected: 1, frame: 0 } : { view }),
    setShowShift: (showShift) => set({ showShift }),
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
