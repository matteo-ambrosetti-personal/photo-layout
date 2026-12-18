import { create } from 'zustand';
import type { Id } from '../model/types';
import type { ExportKind } from '../export/exportJob';
import type { SpacingScope } from '../model/ops';

export type Selection = { type: 'none' } | { type: 'region'; regionId: Id } | { type: 'frame'; regionId: Id; frameId: Id } | { type: 'text'; regionId: Id; textId: Id } | { type: 'shape'; regionId: Id; shapeId: Id };

export type TrayFilter = 'picked' | 'unplaced' | 'all';
export type TrayMode = 'grid' | 'strip';
export type PhotosView = 'grid' | 'film';
export type PhotosFilter = 'all' | 'picked' | 'unpicked';
export type TraySort = 'date' | 'name' | 'imported';
/** Layout step: edit pages, see the printed sheet, or leaf through the finished book. */
export type LayoutView = 'design' | 'sheet' | 'book';

export type DialogName = null | 'import' | 'links' | 'export' | 'preflight' | 'autofill' | 'shortcuts' | 'saveLayout' | 'palette' | 'duplicates' | 'folders';

interface UIState {
  sheetIndex: number;
  selection: Selection;
  cropFrameId: Id | null;
  layoutEdit: boolean;
  layoutView: LayoutView;
  setLayoutView(v: LayoutView): void;
  /** Where a background change applies. Remembered per browser. */
  backgroundScope: SpacingScope;
  setBackgroundScope(v: SpacingScope): void;
  /** The finished book, full screen. */
  preview: boolean;
  setPreview(v: boolean): void;
  /** Where a margin or gap change applies. Remembered per browser. */
  spacingScope: SpacingScope;
  setSpacingScope(v: SpacingScope): void;
  /** Show photos through the CMYK printer profile. */
  softProof: boolean;
  setSoftProof(v: boolean): void;
  traySelection: Id[];
  trayFilter: TrayFilter;
  /** Tray as a column on the left or a strip above the pages. */
  trayMode: TrayMode;
  setTrayMode(m: TrayMode): void;
  traySort: TraySort;
  /** Photos step: how photos are shown, which ones, how big, and the one in the large view. */
  photosView: PhotosView;
  photosFilter: PhotosFilter;
  photosSize: number;
  photoFocus: Id | null;
  setPhotosView(v: PhotosView): void;
  setPhotosFilter(f: PhotosFilter): void;
  setPhotosSize(n: number): void;
  setPhotoFocus(id: Id | null): void;
  traySearch: string;
  dialog: DialogName;
  /** The file the export dialog opens on (set by the Print step's cards). */
  exportKind: ExportKind | 'archive' | null;
  openExport(kind: ExportKind | 'archive'): void;
  /** Opens the album check; with a kind, it was opened by that export and offers "Export anyway". */
  openChecks(kind?: ExportKind | 'archive'): void;
  /** The linked folder the folder browser opens in (null: the list of folders). */
  folderToOpen: Id | null;
  openFolders(folderId?: Id | null): void;
  toast: { id: number; text: string; tone: 'info' | 'error' | 'success' } | null;
  setSheet(i: number): void;
  select(s: Selection): void;
  setCrop(frameId: Id | null): void;
  setLayoutEdit(v: boolean): void;
  setTraySelection(ids: Id[]): void;
  setTrayFilter(f: TrayFilter): void;
  setTraySort(s: TraySort): void;
  setTraySearch(s: string): void;
  openDialog(d: DialogName): void;
  notify(text: string, tone?: 'info' | 'error' | 'success'): void;
  reset(): void;
}

let toastId = 0;

/** Per-browser view preferences; storage can be missing or blocked, so every access is guarded. */
export function readPref<T extends string | number>(key: string, fallback: T, ok: (v: string) => boolean): T {
  try {
    const v = localStorage.getItem(`album-studio:${key}`);
    if (v !== null && ok(v)) return (typeof fallback === 'number' ? Number(v) : v) as T;
  } catch {
    /* no storage */
  }
  return fallback;
}
export function writePref(key: string, v: string | number) {
  try {
    localStorage.setItem(`album-studio:${key}`, String(v));
  } catch {
    /* no storage */
  }
}

export const useUI = create<UIState>((set) => ({
  sheetIndex: 0,
  selection: { type: 'none' },
  cropFrameId: null,
  layoutEdit: false,
  layoutView: 'design',
  setLayoutView: (v) => set({ layoutView: v, cropFrameId: null, layoutEdit: false }),
  backgroundScope: readPref<SpacingScope>('backgroundScope', 'page', (v) => v === 'page' || v === 'sheet' || v === 'book'),
  setBackgroundScope: (v) => {
    writePref('backgroundScope', v);
    set({ backgroundScope: v });
  },
  preview: false,
  setPreview: (v) => set({ preview: v }),
  spacingScope: readPref<SpacingScope>('spacingScope', 'book', (v) => v === 'page' || v === 'sheet' || v === 'book'),
  setSpacingScope: (v) => {
    writePref('spacingScope', v);
    set({ spacingScope: v });
  },
  softProof: false,
  setSoftProof: (v) => set({ softProof: v }),
  traySelection: [],
  trayFilter: 'picked',
  trayMode: readPref<TrayMode>('trayMode', 'grid', (v) => v === 'grid' || v === 'strip'),
  setTrayMode: (m) => {
    writePref('trayMode', m);
    set({ trayMode: m });
  },
  traySort: 'date',
  photosView: readPref<PhotosView>('photosView', 'grid', (v) => v === 'grid' || v === 'film'),
  photosFilter: 'all',
  photosSize: readPref<number>('photosSize', 150, (v) => Number(v) >= 90 && Number(v) <= 320),
  photoFocus: null,
  setPhotosView: (v) => {
    writePref('photosView', v);
    set({ photosView: v });
  },
  setPhotosFilter: (f) => set({ photosFilter: f }),
  setPhotosSize: (n) => {
    writePref('photosSize', n);
    set({ photosSize: n });
  },
  setPhotoFocus: (id) => set({ photoFocus: id }),
  traySearch: '',
  dialog: null,
  exportKind: null,
  folderToOpen: null,
  toast: null,
  setSheet: (i) => set({ sheetIndex: i, selection: { type: 'none' }, cropFrameId: null }),
  select: (s) => set((st) => ({ selection: s, cropFrameId: s.type === 'frame' && s.frameId === st.cropFrameId ? st.cropFrameId : null })),
  setCrop: (frameId) => set({ cropFrameId: frameId }),
  setLayoutEdit: (v) => set({ layoutEdit: v, cropFrameId: null }),
  setTraySelection: (ids) => set({ traySelection: ids }),
  setTrayFilter: (f) => set({ trayFilter: f }),
  setTraySort: (s) => set({ traySort: s }),
  setTraySearch: (s) => set({ traySearch: s }),
  openDialog: (d) => set({ dialog: d, exportKind: null }),
  openExport: (kind) => set({ dialog: 'export', exportKind: kind }),
  openChecks: (kind) => set({ dialog: 'preflight', exportKind: kind ?? null }),
  openFolders: (folderId = null) => set({ dialog: 'folders', folderToOpen: folderId }),
  notify: (text, tone = 'info') => set({ toast: { id: ++toastId, text, tone } }),
  reset: () => set({ sheetIndex: 0, selection: { type: 'none' }, cropFrameId: null, layoutEdit: false, layoutView: 'design', preview: false, traySelection: [], dialog: null, photoFocus: null, photosFilter: 'all', trayFilter: 'picked' }),
}));
