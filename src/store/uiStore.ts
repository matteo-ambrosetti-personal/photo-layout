import { create } from 'zustand';
import type { Id } from '../model/types';

export type Selection =
  | { type: 'none' }
  | { type: 'region'; regionId: Id }
  | { type: 'frame'; regionId: Id; frameId: Id }
  | { type: 'text'; regionId: Id; textId: Id };

export type TrayFilter = 'all' | 'unused' | 'used';
export type TraySort = 'date' | 'name' | 'imported';

export type DialogName = null | 'import' | 'links' | 'export' | 'preflight' | 'format' | 'autofill' | 'shortcuts' | 'saveLayout' | 'production';

interface UIState {
  sheetIndex: number;
  selection: Selection;
  cropFrameId: Id | null;
  layoutEdit: boolean;
  /** Show photos through the CMYK printer profile. */
  softProof: boolean;
  setSoftProof(v: boolean): void;
  traySelection: Id[];
  trayFilter: TrayFilter;
  traySort: TraySort;
  traySearch: string;
  dialog: DialogName;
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

export const useUI = create<UIState>((set) => ({
  sheetIndex: 0,
  selection: { type: 'none' },
  cropFrameId: null,
  layoutEdit: false,
  softProof: false,
  setSoftProof: (v) => set({ softProof: v }),
  traySelection: [],
  trayFilter: 'all',
  traySort: 'date',
  traySearch: '',
  dialog: null,
  toast: null,
  setSheet: (i) => set({ sheetIndex: i, selection: { type: 'none' }, cropFrameId: null }),
  select: (s) => set((st) => ({ selection: s, cropFrameId: s.type === 'frame' && s.frameId === st.cropFrameId ? st.cropFrameId : null })),
  setCrop: (frameId) => set({ cropFrameId: frameId }),
  setLayoutEdit: (v) => set({ layoutEdit: v, cropFrameId: null }),
  setTraySelection: (ids) => set({ traySelection: ids }),
  setTrayFilter: (f) => set({ trayFilter: f }),
  setTraySort: (s) => set({ traySort: s }),
  setTraySearch: (s) => set({ traySearch: s }),
  openDialog: (d) => set({ dialog: d }),
  notify: (text, tone = 'info') => set({ toast: { id: ++toastId, text, tone } }),
  reset: () => set({ sheetIndex: 0, selection: { type: 'none' }, cropFrameId: null, layoutEdit: false, traySelection: [], dialog: null }),
}));
