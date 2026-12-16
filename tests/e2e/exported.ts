import { expect, type Page } from '@playwright/test';

/**
 * Exports go to the fake exports folder (OPFS "export/"), each in a new
 * subfolder. These helpers read them back.
 */

/** The export dialog's main button: "Choose exports folder and export" the first time, then "Export". */
export async function clickExport(page: Page): Promise<void> {
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^(Choose exports folder and export|Export)$/ })
    .click();
}

/** Names of the export subfolders, oldest first. */
export async function exportFolders(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const exp = await root.getDirectoryHandle('export', { create: true });
    const out: { name: string; t: number }[] = [];
    for await (const [name, h] of (exp as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) {
      if (h.kind !== 'directory') continue;
      let t = 0;
      for await (const f of (h as unknown as { values(): AsyncIterable<FileSystemHandle> }).values()) if (f.kind === 'file') t = Math.max(t, (await (f as FileSystemFileHandle).getFile()).lastModified);
      out.push({ name, t });
    }
    return out.sort((a, b) => a.t - b.t).map((o) => o.name);
  });
}

/** Every file of the newest export subfolder, as base64. */
export async function readLatestExport(page: Page): Promise<Record<string, string>> {
  const folders = await exportFolders(page);
  expect(folders.length).toBeGreaterThan(0);
  return page.evaluate(
    async (folder) => {
      const root = await navigator.storage.getDirectory();
      const dir = await (await root.getDirectoryHandle('export')).getDirectoryHandle(folder);
      const out: Record<string, string> = {};
      for await (const [name, h] of (dir as unknown as { entries(): AsyncIterable<[string, FileSystemFileHandle]> }).entries()) {
        const bytes = new Uint8Array(await (await h.getFile()).arrayBuffer());
        let s = '';
        for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        out[name] = btoa(s);
      }
      return out;
    },
    folders[folders.length - 1],
  );
}

/** The newest exported file with this name, from any export subfolder. */
export async function readExported(page: Page, name: string): Promise<Buffer> {
  const b64 = await page.evaluate(async (n) => {
    const root = await navigator.storage.getDirectory();
    const exp = await root.getDirectoryHandle('export');
    let best: File | null = null;
    for await (const h of (exp as unknown as { values(): AsyncIterable<FileSystemHandle> }).values()) {
      if (h.kind !== 'directory') continue;
      try {
        const f = await (await (h as FileSystemDirectoryHandle).getFileHandle(n)).getFile();
        if (!best || f.lastModified >= best.lastModified) best = f;
      } catch {
        /* not in this folder */
      }
    }
    if (!best) throw new Error(`No exported file named ${n}`);
    const bytes = new Uint8Array(await best.arrayBuffer());
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }, name);
  return Buffer.from(b64, 'base64');
}
