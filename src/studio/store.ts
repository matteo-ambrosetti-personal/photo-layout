import { createStore, type StoreApi } from 'zustand';
import { contentOf, designOf, emptyFrame, fillEmpty, fitPages, hasWords, isCover, movePage, newDoc, ownerOf, partnerOf, planOf, shownFrames, withFrame, withPhoto } from './book';
import { bookName, exportBook, saveFile, type Output } from './export';
import { hasGaps } from './layouts';
import { Library, photoKey, type Project } from './photos';
import { PEN_START } from './pens';
import type { BookDoc, BookKind, Extra, PageContent, Pen, PhotoFrame } from './types';

export type View = 'pages' | 'single' | 'sheets' | 'book' | 'fold';
export interface Spot {
  page: number;
  frame: number;
}

export type Tool = 'pen' | 'colour' | 'words' | 'tiny' | 'secret' | 'erase' | 'loupe';
/** How the drawing tools are set. Kept between pages, not with the book. */
export interface Brushes {
  pen: Pen;
  /** How much the pen covers, from 0 to 1. */
  opacity: number;
  color: string;
  /** Widths, in percent of the page's short side. */
  size: number;
  reveal: number;
  words: string;
  wordsPt: number;
  wordsColor: string;
}

export interface StudioState {
  ready: boolean;
  /** The open project. Its name is empty until the person gives it one. */
  project: { id: string; name: string };
  doc: BookDoc;
  past: BookDoc[];
  future: BookDoc[];
  /** Selected page; 0 is the poster. */
  selected: number | null;
  /** Selected place for a photo on that page. */
  frame: number;
  view: View;
  /** The special tool in hand on the single page, and the tiny words or secret that is selected there. */
  tool: Tool | null;
  extra: string | null;
  brushes: Brushes;
  /** Show the page as it looks through a red film. */
  film: boolean;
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
  /** Moves a page to another place in the book. */
  movePage(from: number, to: number): void;
  take(tool: Tool | null): void;
  setBrush(patch: Partial<Brushes>): void;
  pickExtra(id: string | null): void;
  addExtra(pages: number[], make: (page: number) => Extra): void;
  setExtra(page: number, id: string, patch: Partial<Extra>, group?: string): void;
  removeExtra(page: number, id: string, group?: string): void;
  setFilm(on: boolean): void;
  setAcross(at: Spot, on: boolean): void;
  setLayout(page: number, layout: string): void;
  /** Gives every page the look of this page's words, its colour, or its layout. */
  copyToAll(page: number, what: 'words' | 'background' | 'layout' | 'tone'): void;
  setDesign(id: string): void;
  setCount(count: number): void;
  setPoster(on: boolean): void;
  removePhotos(ids: string[]): void;
  addPhotos(files: File[]): Promise<void>;
  undo(): void;
  redo(): void;
  /** Starts an empty project beside the others. */
  newProject(): void;
  openProject(id: string): Promise<void>;
  renameProject(id: string, name: string): Promise<void>;
  copyProject(id: string): Promise<void>;
  deleteProject(id: string): Promise<void>;
  /** Saves a project with its photos as a file, and opens such a file. */
  saveProject(id?: string): Promise<void>;
  openFile(file: File): Promise<void>;
  /** Every project as it stands, the open one included. */
  projects(): Promise<Project[]>;
  select(page: number | null, frame?: number): void;
  show(view: View): void;
  setShowShift(on: boolean): void;
  dismiss(): void;
  download(what: Output): Promise<void>;
}

const HISTORY = 60;
/** The ending of a saved project's file name. */
export const BOOK_FILE = '.photobook';

/** What a project is called: its name, or its title. */
export const projectName = (p: Pick<Project, 'name' | 'doc'>, noun: string) => p.name.trim() || p.doc.info.title.trim() || `Untitled ${noun}`;

export function createStudio(kind: BookKind): Studio {
  const lib = new Library(kind);
  const store = createStore<StudioState>(() => ({ ready: false, project: { id: crypto.randomUUID(), name: '' }, doc: newDoc(kind), past: [], future: [], selected: null, frame: 0, view: 'pages', tool: null, extra: null, brushes: { pen: 'highlighter', color: '#fff200', ...PEN_START.highlighter, reveal: 14, words: '', wordsPt: 2, wordsColor: '#111111' }, film: false, showShift: false, busy: null, notice: null }));
  const { getState: get, setState: set } = store;
  let lastGroup: string | undefined;
  const hasPoster = (d: BookDoc) => d.poster && designOf(kind, d).posterBack;

  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    clearTimeout(saveTimer);
    saveTimer = undefined;
    const { project, doc } = get();
    return lib.save({ ...project, doc }).catch(() => set({ notice: 'Your browser could not save this. It may be out of space, or in private mode.' }));
  };
  const changed = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => void flush(), 300);
  };
  if (typeof window !== 'undefined') window.addEventListener('pagehide', () => saveTimer && void flush());

  const showProject = ({ id, name, doc }: Project) => {
    const design = kind.designs.find((d) => d.id === doc.design) ?? kind.designs[0];
    const count = design.id === doc.design ? doc.count : design.pages.start;
    lastGroup = undefined;
    set({ project: { id, name }, doc: { ...doc, design: design.id, count, pages: fitPages(doc.pages, count) }, past: [], future: [], selected: null, frame: 0, view: 'pages', tool: null, extra: null });
    claim(id);
  };

  // The address keeps the project, so two tabs can work on two of them and a reload stays on the same one.
  const inAddress = () => new URLSearchParams(location.hash.slice(1)).get('project');
  let release: (() => void) | undefined;
  const claim = (id: string) => {
    history.replaceState(null, '', `#project=${id}`);
    release?.();
    release = undefined;
    void navigator.locks?.request(`${kind.id}-project-${id}`, { ifAvailable: true }, (lock) => {
      if (get().project.id !== id) return;
      if (!lock) return set({ notice: 'This project is open in another tab too. Changes made there and here can overwrite each other.' });
      return new Promise<void>((done) => (release = done));
    });
  };

  /** Clears out unused photos when this is the only tab, then marks this tab as at work. */
  const settle = async () => {
    const name = `${kind.id}-tabs`;
    if (!navigator.locks) return lib.tidy();
    await navigator.locks.request(name, { ifAvailable: true }, (lock) => (lock ? lib.tidy() : undefined));
    void navigator.locks.request(name, { mode: 'shared' }, () => new Promise(() => {}));
  };

  const start = async () => {
    try {
      await settle();
      const saved = await lib.open(inAddress());
      if (saved) showProject(saved);
      else claim(get().project.id);
      set({ ready: true });
    } catch {
      set({ ready: true, notice: 'This browser does not keep your work (private mode, perhaps). Download it before you close the page.' });
    }
  };

  // Typing or dragging makes many small edits: those that share a group undo as one.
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

  void start();

  /** Saves what is waiting before another project takes its place. */
  const leave = async () => {
    if (saveTimer) await flush();
  };
  const fresh = (): Project => {
    const { design, paper, custom, paperGsm, paperSort, paperMm, compensate, foldFront, foldBack, backShift, count } = get().doc;
    // The same paper, printer and design as the last one: most people print the same way each time.
    return { id: crypto.randomUUID(), name: '', doc: { ...newDoc(kind), design, paper, custom, paperGsm, paperSort, paperMm, compensate, foldFront, foldBack, backShift, count, pages: fitPages([], count) } };
  };
  /** Saving projects can fail, when the browser is out of space for example. */
  const safely = async (work: () => Promise<void>) => {
    if (get().busy) return;
    try {
      await work();
    } catch {
      set({ notice: 'Your browser could not do this. It may be out of space, or in private mode.' });
    }
  };

  const openFile: Studio['openFile'] = async (file) => {
    if (get().busy) return;
    set({ busy: { label: 'Opening your work', done: 0, total: 1 }, notice: null });
    try {
      await leave();
      const { id } = await lib.unpack(file);
      const next = await lib.open(id);
      if (next) showProject(next);
    } catch (e) {
      set({ notice: `Could not open ${file.name}: ${e instanceof DOMException && e.name === 'QuotaExceededError' ? 'no space left in the browser.' : e instanceof Error && !(e instanceof SyntaxError) ? e.message : 'This is not a saved book.'}` });
    } finally {
      set({ busy: null });
    }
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
    movePage: (from, to) => {
      const before = get().doc;
      edit((d) => movePage(d, from, to));
      if (get().doc !== before) set({ selected: to, frame: 0 });
    },
    take: (tool) => set({ tool, extra: null, film: false }),
    setBrush: (p) => set({ brushes: { ...get().brushes, ...p } }),
    pickExtra: (extra) => set({ extra, film: false }),
    addExtra: (pages, make) =>
      edit((d) => {
        let next = d;
        for (const page of pages) {
          const e = make(page);
          next = patch(next, page, (c) => ({ ...c, extras: [...c.extras, e] }));
          // Bringing colours back needs a photo without them.
          if (e.kind === 'mark' && e.pen === 'colour') {
            const owner = ownerOf(next, page);
            const c = contentOf(next, owner);
            if (shownFrames(c).every((i) => !c.frames[i]?.photo || c.frames[i].tone === 'colour')) next = patch(next, owner, (x) => ({ ...x, frames: x.frames.map((f) => ({ ...f, tone: 'mono' as const })) }));
          }
        }
        return next;
      }),
    setExtra: (page, id, p, group) => edit((d) => patch(d, page, (c) => ({ ...c, extras: c.extras.map((e) => (e.id === id ? ({ ...e, ...p } as Extra) : e)) })), group && `${group}-${id}`),
    removeExtra: (page, id, group) => {
      edit((d) => patch(d, page, (c) => ({ ...c, extras: c.extras.filter((e) => e.id !== id) })), group);
      if (get().extra === id) set({ extra: null });
    },
    setFilm: (film) => set({ film }),
    setAcross: (at, on) =>
      edit((d) => {
        const { page, frame } = kept(d, at);
        const other = partnerOf(page, d.count);
        const next = patch(d, page, (c) => ({ ...withFrame(c, frame, { zoom: 1, cx: 0.5, cy: 0.5 }), across: on && c.frames[frame]?.photo ? frame : null }));
        // The neighbour keeps its own photos underneath: they show again when this one stops running across.
        if (on) return patch(next, other, (c) => ({ ...c, across: null }));
        const c = contentOf(next, other);
        return c.frames.some((f) => f.photo) || hasWords(c) ? next : fillEmpty(next, hasPoster(next), other);
      }),
    setLayout: (page, layout) => {
      edit((d) => {
        const owner = ownerOf(d, page);
        const next = patch(d, owner, (c) => ({ ...c, layout, across: null, ...(hasGaps(layout) && c.place === 'below' ? { place: 'gaps' as const } : {}) }));
        return owner === 0 ? next : fillEmpty(next, hasPoster(next), owner);
      });
      set({ frame: 0 });
    },
    copyToAll: (page, what) =>
      edit((d) => {
        const c = contentOf(d, page);
        const all = (change: (x: PageContent) => PageContent) => ({ ...d, pages: d.pages.map(change), posterPage: change(d.posterPage) });
        if (what === 'background') return { ...all((x) => ({ ...x, background: null })), background: c.background ?? d.background };
        if (what === 'tone') {
          const { tone, ink } = contentOf(d, ownerOf(d, page)).frames[get().frame] ?? emptyFrame();
          return all((x) => ({ ...x, frames: x.frames.map((f) => ({ ...f, tone, ink })) }));
        }
        if (what === 'layout') {
          // The front, the back and the poster keep their own.
          const next = { ...d, pages: d.pages.map((x, i) => (isCover(d, i + 1) ? x : { ...x, layout: c.layout, bleed: c.bleed, across: null, ...(hasGaps(c.layout) && x.place === 'below' ? { place: 'gaps' as const } : {}) })) };
          return fillEmpty(next, hasPoster(next));
        }
        const { scale, bold, italic, align, valign, place, side, room, color } = c;
        return { ...all((x) => ({ ...x, font: null, scale, bold, italic, align, valign, place, side, room, color })), font: c.font ?? d.font };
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
    removePhotos: (ids) => {
      const gone = new Set(ids);
      const has = (id: string | null | undefined) => !!id && gone.has(id);
      edit((d) => {
        const drop = (c: PageContent) => ({ ...c, frames: c.frames.map((f) => (has(f.photo) ? emptyFrame() : f)), across: c.across !== null && has(c.frames[c.across]?.photo) ? null : c.across });
        return { ...d, photos: d.photos.filter((p) => !has(p.id)), pages: d.pages.map(drop), posterPage: drop(d.posterPage) };
      });
      set({ notice: `${gone.size === 1 ? 'Photo' : `${gone.size} photos`} deleted. Undo brings ${gone.size === 1 ? 'it' : 'them'} back.` });
    },
    addPhotos: async (files) => {
      const saved = files.find((f) => f.name.toLowerCase().endsWith(BOOK_FILE));
      if (saved) return openFile(saved);
      if (get().busy || !files.length) return;
      const known = new Set(get().doc.photos.map((p) => p.key));
      const list = files.filter((f) => !known.has(photoKey(f))).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      if (!list.length) return set({ notice: files.length === 1 ? 'That photo is already here.' : 'Those photos are already here.' });
      // Asks the browser not to clear the photos when the device runs short of space.
      void navigator.storage?.persist?.().catch(() => false);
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
    newProject: () => void safely(async () => {
      await leave();
      showProject(fresh());
    }),
    openProject: (id) =>
      safely(async () => {
        if (id === get().project.id) return;
        await leave();
        const next = await lib.open(id);
        if (next) showProject(next);
      }),
    renameProject: (id, name) =>
      safely(async () => {
        if (id === get().project.id) {
          set({ project: { id, name } });
          return changed();
        }
        const other = (await lib.list()).find((p) => p.id === id);
        if (other) await lib.save({ ...other, name });
      }),
    copyProject: (id) =>
      safely(async () => {
        await leave();
        const from = id === get().project.id ? { ...get().project, doc: get().doc } : (await lib.list()).find((p) => p.id === id);
        if (from) await lib.save({ id: crypto.randomUUID(), name: `${projectName(from, kind.noun)} copy`, doc: from.doc });
      }),
    deleteProject: (id) =>
      safely(async () => {
        const open = id === get().project.id;
        if (open) {
          clearTimeout(saveTimer);
          saveTimer = undefined;
        }
        await lib.remove(id);
        if (open) showProject((await lib.open()) ?? fresh());
      }),
    saveProject: async (id) => {
      if (get().busy) return;
      const label = 'Saving your work to a file';
      set({ busy: { label, done: 0, total: 1 }, notice: null });
      try {
        const now = { ...get().project, doc: get().doc };
        const p = !id || id === now.id ? now : (await lib.list()).find((x) => x.id === id);
        if (p) saveFile({ name: `${bookName(kind, p)}${BOOK_FILE}`, blob: await lib.pack(p, (done, total) => set({ busy: { label, done, total } })) });
      } catch (e) {
        set({ notice: `The file could not be made: ${e instanceof Error ? e.message : 'unknown problem'}` });
      } finally {
        set({ busy: null });
      }
    },
    openFile,
    projects: async () => {
      const { project, doc } = get();
      const saved = await lib.list();
      const now = { ...project, doc };
      return saved.some((p) => p.id === now.id) ? saved.map((p) => (p.id === now.id ? now : p)) : [now, ...saved];
    },
    select: (selected, frame = 0) => set({ selected, frame, ...(selected !== get().selected ? { extra: null } : {}) }),
    show: (view) => set({ tool: null, extra: null, film: false, ...(view === 'single' && get().selected === null ? { view, selected: 1, frame: 0 } : { view }) }),
    setShowShift: (showShift) => set({ showShift }),
    dismiss: () => set({ notice: null }),
    download: async (what) => {
      if (get().busy) return;
      const label = what === 'practice' ? 'Making the practice sheet' : what === 'test' ? 'Making the test sheet' : 'Making your file';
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
