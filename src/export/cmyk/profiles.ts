import { db, type ProfileRow } from '../../db/db';
import { iccDescription } from '../../imaging/icc';
import { uid } from '../../model/ops';

/** CMYK output profiles supplied by the user (usually from the print shop). */

export function profileInfo(bytes: Uint8Array): { colorSpace: string; deviceClass: string; name: string } {
  if (bytes.length < 132) throw new Error('Not an ICC profile');
  const tag = (o: number) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  if (tag(36) !== 'acsp') throw new Error('Not an ICC profile');
  return { colorSpace: tag(16).trim(), deviceClass: tag(12), name: iccDescription(bytes) ?? 'CMYK profile' };
}

export async function addProfile(file: Blob): Promise<ProfileRow> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const info = profileInfo(bytes);
  if (info.colorSpace !== 'CMYK') throw new Error(`This profile is ${info.colorSpace}, a CMYK printer profile is needed.`);
  const row: ProfileRow = { id: uid(), name: info.name, colorSpace: info.colorSpace, bytes, addedAt: Date.now() };
  await db.profiles.put(row);
  return row;
}

export async function listProfiles(): Promise<ProfileRow[]> {
  return db.profiles.orderBy('addedAt').toArray();
}

export async function loadCmykSetup(profileId: string | null): Promise<{ profile: Uint8Array; name: string }> {
  if (!profileId) throw new Error('Choose a CMYK profile in Book > Printing > Colour.');
  const row = await db.profiles.get(profileId);
  if (!row) throw new Error('The CMYK profile was removed; choose it again in Book > Printing > Colour.');
  return { profile: row.bytes, name: row.name };
}
