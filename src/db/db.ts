import Dexie, { type Table } from 'dexie';
import type { CustomLayout, LinkedFolder, Photo, Project } from '../model/types';

export interface ProjectRow {
  id: string;
  name: string;
  updatedAt: number;
  data: Project;
  /** Thumbnail photo id for the dashboard card. */
  coverPhotoId: string | null;
}

export interface BlobRow {
  key: string;
  photoId: string;
  kind: 'proxy' | 'thumb';
  blob: Blob;
}

export interface ProfileRow {
  id: string;
  name: string;
  colorSpace: string;
  bytes: Uint8Array;
  addedAt: number;
}

export interface SettingRow {
  key: string;
  value: unknown;
}

/** Local database. Everything lives in this browser profile; nothing is uploaded. */
export class AlbumDB extends Dexie {
  projects!: Table<ProjectRow, string>;
  photos!: Table<Photo, string>;
  blobs!: Table<BlobRow, string>;
  folders!: Table<LinkedFolder, string>;
  layouts!: Table<CustomLayout, string>;
  settings!: Table<SettingRow, string>;
  profiles!: Table<ProfileRow, string>;

  constructor() {
    super('album-studio');
    this.version(1).stores({
      projects: 'id, updatedAt',
      photos: 'id, projectId, [projectId+fileName]',
      blobs: 'key, photoId',
      folders: 'id',
      layouts: 'id, createdAt',
      settings: 'key',
    });
    this.version(2).stores({ profiles: 'id, addedAt' });
  }
}

export const db = new AlbumDB();

export const blobKey = (photoId: string, kind: 'proxy' | 'thumb') => `${photoId}:${kind}`;

export async function getBlob(photoId: string, kind: 'proxy' | 'thumb'): Promise<Blob | undefined> {
  return (await db.blobs.get(blobKey(photoId, kind)))?.blob;
}

export async function putPhotoBlobs(photoId: string, proxy: Blob, thumb: Blob): Promise<void> {
  await db.blobs.bulkPut([
    { key: blobKey(photoId, 'proxy'), photoId, kind: 'proxy', blob: proxy },
    { key: blobKey(photoId, 'thumb'), photoId, kind: 'thumb', blob: thumb },
  ]);
}

export async function deleteProjectEverything(projectId: string): Promise<void> {
  await db.transaction('rw', db.projects, db.photos, db.blobs, async () => {
    const photoIds = (await db.photos.where('projectId').equals(projectId).primaryKeys()) as string[];
    await db.blobs.where('photoId').anyOf(photoIds).delete();
    await db.photos.bulkDelete(photoIds);
    await db.projects.delete(projectId);
  });
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await db.settings.get(key);
  return row ? (row.value as T) : fallback;
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  await db.settings.put({ key, value });
}
