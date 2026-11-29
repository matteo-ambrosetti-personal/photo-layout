/**
 * Fast content fingerprint: SHA-256 over the size plus three 64 KB samples
 * (start, middle, end). It identifies a file even after it is moved or
 * renamed, without reading hundreds of megabytes.
 */
export async function fingerprint(file: Blob): Promise<string> {
  const S = 64 * 1024;
  const size = file.size;
  const parts: BlobPart[] = [String(size)];
  if (size <= S * 3) parts.push(file);
  else {
    const mid = Math.floor(size / 2 - S / 2);
    parts.push(file.slice(0, S), file.slice(mid, mid + S), file.slice(size - S));
  }
  const buf = await new Blob(parts).arrayBuffer();
  const hash = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(hash).slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
}
