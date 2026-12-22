import { strToU8, Zip, ZipPassThrough } from 'fflate';

/** A project in one file: a plain zip with the book as text and every photo as it was added. */
export interface FileEntry {
  name: string;
  data: Blob;
}

export async function packFile(entries: FileEntry[]): Promise<Blob> {
  const parts: BlobPart[] = [];
  let failed: Error | null = null;
  const zip = new Zip((e, chunk) => {
    if (e) failed = e;
    else parts.push(chunk as BlobPart);
  });
  // Photos are packed already, so they are stored as they are, one at a time.
  for (const { name, data } of entries) {
    const file = new ZipPassThrough(name);
    zip.add(file);
    file.push(new Uint8Array(await data.arrayBuffer()), true);
    // Handing the pieces to a Blob lets the browser move them out of memory.
    if (parts.length > 64) parts.splice(0, parts.length, new Blob(parts));
  }
  zip.end();
  if (failed) throw failed;
  return new Blob(parts, { type: 'application/zip' });
}

export const textEntry = (name: string, value: unknown): FileEntry => ({ name, data: new Blob([strToU8(JSON.stringify(value)) as BlobPart]) });

const NOT_OURS = 'This is not a saved book.';

/** Reads the list at the end of the zip, then cuts each file out of it without loading the rest. */
export async function unpackFile(file: Blob): Promise<Map<string, Blob>> {
  const tail = new DataView(await file.slice(Math.max(0, file.size - 65_557)).arrayBuffer());
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error(NOT_OURS);
  const count = tail.getUint16(end + 10, true);
  const start = tail.getUint32(end + 16, true);
  const list = new DataView(await file.slice(start, start + tail.getUint32(end + 12, true)).arrayBuffer());
  const out = new Map<string, Blob>();
  for (let i = 0, at = 0; i < count; i++) {
    if (at + 46 > list.byteLength || list.getUint32(at, true) !== 0x02014b50 || list.getUint16(at + 10, true) !== 0) throw new Error(NOT_OURS);
    const size = list.getUint32(at + 20, true);
    const name = list.getUint16(at + 28, true);
    const local = list.getUint32(at + 42, true);
    const head = new DataView(await file.slice(local, local + 30).arrayBuffer());
    if (head.byteLength < 30) throw new Error(NOT_OURS);
    const from = local + 30 + head.getUint16(26, true) + head.getUint16(28, true);
    if (from + size > file.size) throw new Error('The file is not complete.');
    out.set(new TextDecoder().decode(new Uint8Array(list.buffer, at + 46, name)), file.slice(from, from + size));
    at += 46 + name + list.getUint16(at + 30, true) + list.getUint16(at + 32, true);
  }
  return out;
}
