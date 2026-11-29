import { strToU8, strFromU8, unzip, zip, type Zippable } from 'fflate';
import { db, putPhotoBlobs } from '../db/db';
import { migrateProject } from '../model/migrations';
import { duplicateSheet, uid } from '../model/ops';
import type { Photo, Project } from '../model/types';
import { saveBlob } from '../files/fsAccess';

/**
 * .album archive: a zip with the project JSON, photo records (including the
 * mapping to high-res files) and the proxies. Handy for backups and for
 * moving a project to another Mac. Folder permissions cannot travel, so the
 * SSD folder is relinked once on the other machine.
 */

interface Manifest {
  app: 'album-studio';
  version: 1;
  project: Project;
  photos: Photo[];
  folders: { id: string; name: string }[];
}

export async function buildArchive(projectId: string): Promise<Blob> {
  const row = await db.projects.get(projectId);
  if (!row) throw new Error('Project not found');
  const photos = await db.photos.where('projectId').equals(projectId).toArray();
  const folderIds = new Set(photos.flatMap((p) => [p.original?.folderId, p.developed?.folderId]).filter(Boolean) as string[]);
  const folders = (await db.folders.bulkGet([...folderIds])).filter(Boolean).map((f) => ({ id: f!.id, name: f!.name }));
  const manifest: Manifest = { app: 'album-studio', version: 1, project: row.data, photos, folders };
  const files: Zippable = { 'album.json': strToU8(JSON.stringify(manifest)) };
  for (const p of photos) {
    const [proxy, thumb] = await Promise.all([db.blobs.get(`${p.id}:proxy`), db.blobs.get(`${p.id}:thumb`)]);
    if (proxy) files[`proxies/${p.id}.jpg`] = [new Uint8Array(await proxy.blob.arrayBuffer()), { level: 0 }];
    if (thumb) files[`thumbs/${p.id}.jpg`] = [new Uint8Array(await thumb.blob.arrayBuffer()), { level: 0 }];
  }
  const bytes = await new Promise<Uint8Array>((res, rej) => zip(files, { level: 6 }, (err, data) => (err ? rej(err) : res(data))));
  return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/zip' });
}

export async function exportArchive(projectId: string): Promise<void> {
  const row = await db.projects.get(projectId);
  const blob = await buildArchive(projectId);
  await saveBlob(blob, `${safeName(row?.name ?? 'album')}.album`, 'Album Studio project', 'application/zip', '.album');
}

export function safeName(s: string): string {
  return s.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'album';
}

/** Imports an archive as a NEW project (never overwrites). Returns the project id. */
export async function importArchive(file: Blob): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const entries = await new Promise<Record<string, Uint8Array>>((res, rej) => unzip(buf, (err, data) => (err ? rej(err) : res(data))));
  if (!entries['album.json']) throw new Error('Not an Album Studio archive');
  const manifest = JSON.parse(strFromU8(entries['album.json'])) as Manifest;
  if (manifest.app !== 'album-studio') throw new Error('Not an Album Studio archive');
  const project = migrateProject(manifest.project);
  const newId = uid();
  const idMap = new Map<string, string>();
  const photos: Photo[] = manifest.photos.map((p) => {
    const id = uid();
    idMap.set(p.id, id);
    return { ...p, id, projectId: newId };
  });
  // Folder handles are not portable: keep folder ids only if this browser already knows them.
  const knownFolders = new Set((await db.folders.toArray()).map((f) => f.id));
  for (const p of photos) {
    if (p.original && !knownFolders.has(p.original.folderId)) p.original = { ...p.original, folderId: `missing:${p.original.folderId}` };
    if (p.developed && !knownFolders.has(p.developed.folderId)) p.developed = { ...p.developed, folderId: `missing:${p.developed.folderId}` };
  }
  for (const s of project.sheets) for (const r of s.regions) for (const f of r.frames) if (f.placement) f.placement.photoId = idMap.get(f.placement.photoId) ?? f.placement.photoId;
  project.id = newId;
  project.name = `${project.name}`;
  project.updatedAt = Date.now();
  await db.photos.bulkPut(photos);
  for (const [oldId, id] of idMap) {
    const proxy = entries[`proxies/${oldId}.jpg`];
    const thumb = entries[`thumbs/${oldId}.jpg`];
    if (proxy && thumb) await putPhotoBlobs(id, new Blob([proxy as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }), new Blob([thumb as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }));
  }
  await db.projects.put({ id: newId, name: project.name, updatedAt: project.updatedAt, data: project, coverPhotoId: firstPhoto(project) });
  return newId;
}

function firstPhoto(p: Project): string | null {
  for (const s of p.sheets) for (const r of s.regions) for (const f of r.frames) if (f.placement) return f.placement.photoId;
  return null;
}

/** Copies a project (layout and proxies) so another format or design can be tried. */
export async function duplicateProject(projectId: string): Promise<string> {
  const row = await db.projects.get(projectId);
  if (!row) throw new Error('Project not found');
  const blob = await buildArchive(projectId);
  const id = await importArchive(blob);
  const copy = await db.projects.get(id);
  if (copy) {
    // importArchive marked unknown folders missing; here every folder is known, so restore links.
    const photos = await db.photos.where('projectId').equals(id).toArray();
    for (const p of photos) {
      if (p.original?.folderId.startsWith('missing:')) p.original.folderId = p.original.folderId.slice(8);
      if (p.developed?.folderId.startsWith('missing:')) p.developed.folderId = p.developed.folderId.slice(8);
    }
    await db.photos.bulkPut(photos);
    copy.data.name = copy.name = `${row.name} (copy)`;
    copy.data.sheets = copy.data.sheets.map((s) => ({ ...duplicateSheet(s) }));
    await db.projects.put(copy);
  }
  return id;
}
