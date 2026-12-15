import { create } from 'zustand';
import { produce, type Draft } from 'immer';
import { db } from '../db/db';
import { migrateProject } from '../model/migrations';
import { normalisePicks, reflowProject } from '../model/ops';
import type { CustomLayout, Id, LinkStatus, Photo, Project } from '../model/types';

const HISTORY_LIMIT = 150;

interface ProjectState {
  project: Project | null;
  photos: Record<Id, Photo>;
  customLayouts: CustomLayout[];
  linkStatus: Record<Id, LinkStatus>;
  /** Bumped when a photo's proxy is regenerated, so cached image URLs refresh. */
  blobVersion: Record<Id, number>;
  past: Project[];
  future: Project[];
  gesture: boolean;
  saving: boolean;
  lastSavedAt: number | null;

  load(projectId: Id): Promise<boolean>;
  close(): void;
  /** Mutates the project through immer. Each call is one undo step (unless inside a gesture). */
  update(recipe: (draft: Draft<Project>) => unknown, opts?: { history?: boolean }): void;
  /** Start of a continuous edit (drag, slider): records one undo step for the whole gesture. */
  beginGesture(): void;
  endGesture(): void;
  undo(): void;
  redo(): void;
  upsertPhotos(photos: Photo[]): Promise<void>;
  updatePhoto(id: Id, patch: Partial<Photo>): Promise<void>;
  /** Same patch for several photos in one write. */
  updatePhotos(ids: Id[], patch: Partial<Photo>): Promise<void>;
  removePhotos(ids: Id[]): Promise<void>;
  setLinkStatus(entries: Record<Id, LinkStatus>): void;
  bumpBlobVersion(ids: Id[]): void;
  reloadCustomLayouts(): Promise<void>;
}

export const useProjectStore = create<ProjectState>((set, get) => ({
  project: null,
  photos: {},
  customLayouts: [],
  linkStatus: {},
  blobVersion: {},
  past: [],
  future: [],
  gesture: false,
  saving: false,
  lastSavedAt: null,

  async load(projectId) {
    const row = await db.projects.get(projectId);
    if (!row) return false;
    const customLayouts = await db.layouts.orderBy('createdAt').toArray();
    const project = produce(migrateProject(row.data), (d) => reflowProject(d as Project, customLayouts));
    let photos = await db.photos.where('projectId').equals(projectId).toArray();
    const fixed = normalisePicks(project, photos);
    if (fixed.length) {
      await db.photos.bulkPut(fixed);
      const byId = new Map(fixed.map((p) => [p.id, p]));
      photos = photos.map((p) => byId.get(p.id) ?? p);
    }
    set({ project, photos: Object.fromEntries(photos.map((p) => [p.id, p])), customLayouts, past: [], future: [], linkStatus: {}, lastSavedAt: row.updatedAt });
    return true;
  },

  close() {
    flushSave();
    set({ project: null, photos: {}, past: [], future: [], linkStatus: {} });
  },

  update(recipe, opts) {
    const { project, gesture, past } = get();
    if (!project) return;
    // Wrap so a recipe that happens to return a value (e.g. Array.push) is never treated as a replacement.
    const customs = get().customLayouts;
    const next = produce(project, (d) => {
      recipe(d);
      // Margins depend on the binding and on page order: keep template frames consistent.
      reflowProject(d as Project, customs);
    });
    if (next === project) return;
    const record = opts?.history !== false && !gesture;
    set({
      project: next,
      past: record ? [...past.slice(-HISTORY_LIMIT + 1), project] : past,
      future: record ? [] : get().future,
    });
    scheduleSave();
  },

  beginGesture() {
    const { project, past, gesture } = get();
    if (!project || gesture) return;
    set({ gesture: true, past: [...past.slice(-HISTORY_LIMIT + 1), project], future: [] });
  },

  endGesture() {
    set({ gesture: false });
  },

  undo() {
    const { past, project, future } = get();
    if (!past.length || !project) return;
    const prev = past[past.length - 1];
    set({ project: prev, past: past.slice(0, -1), future: [project, ...future] });
    scheduleSave();
  },

  redo() {
    const { past, project, future } = get();
    if (!future.length || !project) return;
    const [next, ...rest] = future;
    set({ project: next, past: [...past, project], future: rest });
    scheduleSave();
  },

  async upsertPhotos(photos) {
    await db.photos.bulkPut(photos);
    set({ photos: { ...get().photos, ...Object.fromEntries(photos.map((p) => [p.id, p])) } });
  },

  async updatePhoto(id, patch) {
    const cur = get().photos[id];
    if (!cur) return;
    const next = { ...cur, ...patch };
    await db.photos.put(next);
    set({ photos: { ...get().photos, [id]: next } });
  },

  async updatePhotos(ids, patch) {
    const cur = get().photos;
    const next = ids.filter((id) => cur[id]).map((id) => ({ ...cur[id], ...patch }));
    if (!next.length) return;
    await db.photos.bulkPut(next);
    set({ photos: { ...get().photos, ...Object.fromEntries(next.map((p) => [p.id, p])) } });
  },

  async removePhotos(ids) {
    await db.photos.bulkDelete(ids);
    await db.blobs.where('photoId').anyOf(ids).delete();
    const photos = { ...get().photos };
    for (const id of ids) delete photos[id];
    set({ photos });
  },

  setLinkStatus(entries) {
    set({ linkStatus: { ...get().linkStatus, ...entries } });
  },

  bumpBlobVersion(ids) {
    const v = { ...get().blobVersion };
    for (const id of ids) v[id] = (v[id] ?? 0) + 1;
    set({ blobVersion: v });
  },

  async reloadCustomLayouts() {
    set({ customLayouts: await db.layouts.orderBy('createdAt').toArray() });
  },
}));

// ---------- autosave ----------

let saveTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSave, 400);
}

export function flushSave(): Promise<void> | void {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  const { project } = useProjectStore.getState();
  if (!project) return;
  const updatedAt = Date.now();
  const data = { ...project, updatedAt };
  const coverPhotoId = firstPhotoId(project);
  useProjectStore.setState({ saving: true });
  return db.projects
    .put({ id: project.id, name: project.name, updatedAt, data, coverPhotoId })
    .then(() => useProjectStore.setState({ saving: false, lastSavedAt: updatedAt }));
}

function firstPhotoId(p: Project): string | null {
  for (const s of p.sheets) for (const r of s.regions) for (const f of r.frames) if (f.placement) return f.placement.photoId;
  return null;
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => void flushSave());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flushSave();
  });
}

export const useProject = () => useProjectStore((s) => s.project);
