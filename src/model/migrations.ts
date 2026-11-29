import { SCHEMA_VERSION, type Project } from './types';

/** Upgrades project JSON saved by older versions of the app. */
export function migrateProject(raw: unknown): Project {
  const p = raw as Project;
  if (!p || typeof p !== 'object' || !Array.isArray(p.sheets)) throw new Error('Not an Album Studio project');
  if ((p.schemaVersion ?? 0) > SCHEMA_VERSION) throw new Error('This project was saved by a newer version of Album Studio');
  p.settings = { proxyLongEdge: 1600, units: 'mm', developedSuffixes: ['-Edit', '_Edit', '-edit', ' copy'], showGuides: true, ...(p.settings as Partial<Project['settings']>) };
  p.format = { spineMm: 10, ...(p.format as Partial<Project['format']>) } as Project['format'];
  for (const s of p.sheets) for (const r of s.regions) for (const t of r.texts) t.rotation = t.rotation ?? 0;
  p.schemaVersion = SCHEMA_VERSION;
  return p;
}
