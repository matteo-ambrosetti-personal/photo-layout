import { useEffect, useState } from 'react';
import { WorkerPool } from '../../imaging/workerPool';
import type { SoftProofRequest } from '../../export/cmyk/softproof.worker';
import { getBlob } from '../../db/db';
import { loadCmykSetup } from '../../export/cmyk/profiles';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';

/** Proxies seen through the printer's CMYK profile (approximate, screen only). */

let pool: WorkerPool<SoftProofRequest, Blob> | null = null;
const cache = new Map<string, Promise<string | null>>();
const profiles = new Map<string, Promise<Uint8Array>>();

function proofUrl(photoId: string, kind: 'proxy' | 'thumb', profileId: string, intent: 'relative' | 'perceptual', version: number): Promise<string | null> {
  const key = `${photoId}:${kind}:${profileId}:${intent}:${version}`;
  let p = cache.get(key);
  if (!p) {
    pool ??= new WorkerPool(() => new Worker(new URL('../../export/cmyk/softproof.worker.ts', import.meta.url), { type: 'module' }), 2);
    let prof = profiles.get(profileId);
    if (!prof) {
      prof = loadCmykSetup(profileId).then((s) => s.profile);
      profiles.set(profileId, prof);
    }
    p = Promise.all([getBlob(photoId, kind), prof]).then(async ([blob, profile]) => {
      if (!blob) return null;
      const out = await pool!.run({ image: blob, profileId, profile, intent });
      return URL.createObjectURL(out);
    });
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}

/** Returns the soft-proofed URL when the CMYK proof is on, otherwise the given URL. */
export function useSoftProof(photoId: string | null | undefined, kind: 'proxy' | 'thumb', plainUrl: string | null, version: number): string | null {
  const on = useUI((s) => s.softProof);
  const colour = useProjectStore((s) => s.project?.production.colour);
  const active = on && colour?.mode === 'cmyk' && !!colour.profileId && !!photoId;
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!active || !photoId || !colour?.profileId) {
      setUrl(null);
      return;
    }
    let live = true;
    proofUrl(photoId, kind, colour.profileId, colour.intent, version)
      .then((u) => live && setUrl(u))
      .catch(() => live && setUrl(null));
    return () => {
      live = false;
    };
  }, [active, photoId, kind, colour?.profileId, colour?.intent, version]);
  return active ? url ?? plainUrl : plainUrl;
}
