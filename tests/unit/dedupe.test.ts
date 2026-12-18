import { beforeEach, describe, expect, it, vi } from 'vitest';
import { copyToKeep, findDuplicates, indexPhotos, placeKey } from '../../src/files/dedupe';
import { fingerprint } from '../../src/files/fingerprint';
import { createProject, photoUsage, placePhoto, replacePhotoEverywhere } from '../../src/model/ops';
import { makeFormat, presetById } from '../../src/model/formats';
import type { FileRef, LinkedFolder, Photo } from '../../src/model/types';

// The importer makes preview copies in a worker and stores them in IndexedDB: both are faked here,
// so the tests only look at how files are matched to photos already in the album.
const run = vi.fn();
vi.mock('../../src/imaging/workerPool', () => ({
  WorkerPool: class {
    run = run;
  },
}));
vi.mock('../../src/db/db', () => ({ putPhotoBlobs: vi.fn(async () => {}) }));

const { importSources } = await import('../../src/files/importer');

const ref = (over: Partial<FileRef> = {}): FileRef => ({ folderId: 'f1', relativePath: 'a.jpg', fileName: 'a.jpg', size: 10, lastModified: 1, fingerprint: 'fp-a', kind: 'jpeg', width: 3000, height: 2000, ...over });

let n = 0;
const photo = (over: Partial<Photo> = {}): Photo => ({
  id: `p${++n}`,
  projectId: 'x',
  fileName: 'a.jpg',
  stem: 'a',
  original: null,
  developed: null,
  printSource: 'proxy-only',
  width: 3000,
  height: 2000,
  orientation: 1,
  captureDate: 1000,
  camera: null,
  colorProfile: null,
  proxyWidth: 1600,
  proxyHeight: 1067,
  rating: 0,
  importedAt: n,
  ...over,
});

describe('finding photos that are in the album twice', () => {
  it('groups photos with the same content', () => {
    const a = photo({ fingerprint: 'x1' });
    const b = photo({ original: ref({ fingerprint: 'x1', relativePath: 'other/a.jpg' }), printSource: 'original' });
    const c = photo({ fingerprint: 'x2', fileName: 'c.jpg' });
    const groups = findDuplicates([a, b, c]);
    expect(groups).toHaveLength(1);
    expect(groups[0].map((p) => p.id).sort()).toEqual([a.id, b.id].sort());
  });

  it('groups photos read from the same place on the drive, even when the file changed since', () => {
    const a = photo({ original: ref({ fingerprint: 'old' }), printSource: 'original' });
    const b = photo({ original: ref({ fingerprint: 'new' }), printSource: 'original' });
    expect(findDuplicates([a, b])).toHaveLength(1);
  });

  it('matches old low-res copies without a fingerprint by name, size and date only', () => {
    const legacy = photo();
    const linked = photo({ original: ref({ fingerprint: 'z' }), printSource: 'original' });
    expect(findDuplicates([legacy, linked])).toHaveLength(1);
    // Two files that both have a fingerprint are told apart by it, whatever their names.
    const edit = photo({ original: ref({ fingerprint: 'y', folderId: 'f2' }), printSource: 'original' });
    expect(findDuplicates([linked, edit])).toHaveLength(0);
  });

  it('keeps the copy that is on pages, then the linked one, then the first imported', () => {
    const first = photo({ fingerprint: 'k' });
    const linked = photo({ fingerprint: 'k', original: ref({ fingerprint: 'k' }), printSource: 'original' });
    const used = photo({ fingerprint: 'k' });
    expect(copyToKeep([first, linked, used], new Map([[used.id, 2]])).id).toBe(used.id);
    expect(copyToKeep([first, linked, used], new Map()).id).toBe(linked.id);
    expect(copyToKeep([used, first], new Map()).id).toBe(first.id);
  });

  it('indexes every fingerprint and place a photo has', () => {
    const a = photo({ fingerprint: 'lo', original: ref({ fingerprint: 'hi' }), developed: ref({ fingerprint: 'dev', relativePath: 'a.tif' }) });
    const known = indexPhotos([a]);
    expect([...known.byFingerprint.keys()].sort()).toEqual(['dev', 'hi', 'lo']);
    expect(known.byPlace.has(placeKey('f1', 'a.tif'))).toBe(true);
    expect(known.bySoftKey.size).toBe(0);
  });

  it('moves the pages of a removed copy over to the kept one', () => {
    const p = createProject('T', makeFormat(presetById('sq-30')!, 'spreads'), 2);
    const s = p.sheets[0];
    placePhoto(p, { sheetId: s.id, regionId: s.regions[0].id, frameId: s.regions[0].frames[0].id }, 'extra');
    replacePhotoEverywhere(p, 'extra', 'kept');
    expect(photoUsage(p).get('kept')).toBe(1);
    expect(photoUsage(p).has('extra')).toBe(false);
  });
});

describe('importing a file the album already has', () => {
  const folder = { id: 'f1', name: 'Photos' } as LinkedFolder;
  const file = (name: string, body: string) => new File([body], name, { type: 'image/jpeg', lastModified: 5 });
  const opts = (existing: Photo[]) => {
    const added: Photo[] = [];
    const updated: Photo[] = [];
    return {
      added,
      updated,
      o: {
        projectId: 'x',
        proxyLongEdge: 1600,
        existing,
        onProgress: () => {},
        onPhotos: async (ps: Photo[]) => void added.push(...ps),
        onUpdated: async (ps: Photo[]) => void updated.push(...ps),
      },
    };
  };

  beforeEach(() => {
    run.mockReset();
    run.mockImplementation(async (req: { file: File; knownFingerprint?: string }) => ({
      proxy: new Blob(['p']),
      thumb: new Blob(['t']),
      width: 3000,
      height: 2000,
      proxyWidth: 1600,
      proxyHeight: 1067,
      meta: { orientation: 1, captureDate: 1000, camera: null, colorProfile: null },
      fingerprint: req.knownFingerprint ?? (await fingerprint(req.file)),
      fromPreview: false,
    }));
  });

  it('adds the same file only once, also within one import', async () => {
    const a = file('a.jpg', 'AAAA');
    const { added, o } = opts([]);
    const r = await importSources(
      [
        { file: a, folder, relativePath: 'a.jpg' },
        { file: a, folder, relativePath: 'copy/a.jpg' },
      ],
      o,
    );
    expect(added).toHaveLength(1);
    expect(added[0].fingerprint).toBe(await fingerprint(a));
    expect(r.skipped).toBe(1);

    const again = opts(added);
    const r2 = await importSources([{ file: a, folder, relativePath: 'a.jpg' }], again.o);
    expect(again.added).toHaveLength(0);
    expect(r2.skipped).toBe(1);
  });

  it('refreshes a photo whose file was edited on disk instead of adding it again', async () => {
    const before = file('a.jpg', 'before');
    const first = opts([]);
    await importSources([{ file: before, folder, relativePath: 'a.jpg' }], first.o);
    const after = file('a.jpg', 'after, with new metadata');
    const second = opts(first.added);
    const r = await importSources([{ file: after, folder, relativePath: 'a.jpg' }], second.o);
    expect(second.added).toHaveLength(0);
    expect(r.updated).toBe(1);
    expect(second.updated[0].id).toBe(first.added[0].id);
    expect(second.updated[0].original?.fingerprint).toBe(await fingerprint(after));
  });

  it('links a low-res copy to its original when the original turns up in a folder', async () => {
    const a = file('a.jpg', 'same bytes');
    const loose = opts([]);
    await importSources([{ file: a }], loose.o);
    expect(loose.added[0].printSource).toBe('proxy-only');
    const linked = opts(loose.added);
    await importSources([{ file: a, folder, relativePath: 'a.jpg' }], linked.o);
    expect(linked.added).toHaveLength(0);
    expect(linked.updated[0].id).toBe(loose.added[0].id);
    expect(linked.updated[0].printSource).toBe('original');
    expect(linked.updated[0].original?.relativePath).toBe('a.jpg');
  });

  it('recognises a low-res copy imported before fingerprints were kept', async () => {
    const legacy = photo({ fileName: 'a.jpg', captureDate: 1000 });
    const { added, updated, o } = opts([legacy]);
    await importSources([{ file: file('a.jpg', 'x') }], o);
    expect(added).toHaveLength(0);
    expect(updated[0].id).toBe(legacy.id);
    expect(updated[0].fingerprint).toBeTruthy();
  });
});
