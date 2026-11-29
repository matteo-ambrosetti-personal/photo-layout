# Album Studio

A browser-based tool for laying out photo albums. You design with small low-res proxies, and every proxy stays linked to its high-res original (for example on an external SSD), so print exports are rendered from the originals.

It is a static web app: no server, no uploads. Photos, proxies and projects stay on your Mac, in the browser's storage. Host it in a folder of your website and open it in Chrome (or install it from Chrome as an app in the Dock).

## Features

| Need | How it works |
| --- | --- |
| Low-res import | Link a folder (or pick files, or drag them from Finder). Each photo gets a 1600 px proxy (about 250 KB) and a thumbnail; Small (1200 px) and Large (2400 px) are available. Originals are only read, never copied or changed. |
| Album formats | Square, landscape and portrait presets (cm and inches) or a custom size; layflat spreads or single pages; bleed, safe area, margin, gap and export resolution. The format can be changed later and layouts reflow. |
| Layouts per page | About 40 layouts for 1 to 16 photos, plus panorama layouts across a spread. Drag photos from the tray onto frames, drop several on a page and the layout adapts, drag between frames to swap. "Edit frames" lets you move and resize frames with snapping, and save your own layouts for every album. |
| Crop and zoom | Double-click a frame (or press Enter): drag to reposition, scroll to zoom. Fill or fit, rotate, mirror. |
| Export | Print PDF (trim and bleed boxes, sRGB), JPEG per spread or per page, a small proof PDF, a layout manifest (JSON + CSV) and a `.album` project backup. |
| Low-res ↔ high-res mapping | Each proxy records the linked folder, relative path, size, date and a content fingerprint of the original. The Links panel checks them, relinks moved files and rebuilds proxies of edited originals. |
| Colour / B&W | Per photo: colour, B&W, high-contrast B&W, sepia, plus brightness, contrast and saturation. Apply to a page or to the whole album. |
| Extras | Print resolution badge on every photo, preflight check before export, guides for bleed, safe area and fold, text boxes with bundled fonts, page backgrounds, autofill by capture date, cover with spine, page reordering, undo/redo, autosave, keyboard shortcuts (press `?`). |

## Browser

Use **Chrome, Edge, Brave or Arc** on the Mac. They support the File System Access API, which lets the app keep a permanent link to folders on your SSD ("Allow on every visit") and write exports straight into a folder.

Safari and Firefox can open the app and import low-res copies, but they cannot keep folder links, so print export needs a Chromium browser.

## Typical workflow

1. **New album**: choose the format, binding (layflat spreads or single pages) and number of spreads.
2. **Add photos**: "Link a folder and import its photos" and choose the album folder on the SSD. Subfolders are included.
3. **Lay out**: pick layouts in the right panel, drag photos into frames, double-click to crop. Use Autofill to rough out many pages at once.
4. **RAW files**: browsers cannot develop RAW, so RAW photos start with the camera's embedded JPEG preview. Export your edited TIFF/JPEG files from Lightroom or Capture One, then in **Links > Link developed versions** pick that folder. Files are matched by name (`IMG_1234.CR3` ↔ `IMG_1234.tif` or `IMG_1234-Edit.tif`), the proxy is rebuilt from the developed file and exports use it.
5. **Preflight**: checks links, print resolution, RAW previews, colour profiles, text outside the safe area and photos crossing the fold.
6. **Export**: connect the SSD, choose Print PDF or JPEG, and pick the destination folder.

### Good to know

- **Colour**: exports are sRGB with an embedded sRGB profile, which is what most photo labs expect. TIFF masters in Adobe RGB or ProPhoto are flagged in preflight; export them in sRGB for accurate colour.
- **If the SSD is renamed or photos are moved**: Links > Check links shows them as missing; Links > Relink missing and choose the new folder. Files are found by path first, then by name and fingerprint.
- **Edited an original after import**: Links shows it as "changed since import"; Refresh changed rebuilds its proxy.
- **Backups**: the dashboard's download button saves a `.album` file (layout, mapping, proxies). Import it on another Mac and relink the SSD folder once.
- **Storage**: the app asks the browser for persistent storage so proxies are not evicted. Clearing site data for the website deletes the albums, so keep `.album` backups of important projects.

## Hosting on your website (WordPress or any Apache host)

1. Build: `npm ci && npm run build`. The app is in `dist/`.
2. Upload the **contents** of `dist/` (including the hidden `.htaccess`) into a new folder, for example `public_html/album/`, with your FTP client (Cyberduck, FileZilla, Transmit).
3. Open `https://your-domain/album/`. HTTPS is required for folder access and the offline app.

The included `.htaccess` makes WordPress leave the folder alone, forces HTTPS, sets correct MIME types and caching, and has a commented block to password-protect the page.

### Optional: deploy from GitHub

`.github/workflows/deploy-ftp.yml` builds and uploads on demand. Add the repository secrets `FTP_SERVER`, `FTP_USERNAME` and `FTP_PASSWORD`, then run **Actions > Deploy to website > Run workflow** (the target folder defaults to `/public_html/album/`).

## Development

```bash
npm install
```

```bash
npm run dev        # http://localhost:5173
```

```bash
npm test           # unit tests (Vitest)
```

```bash
npm run e2e        # end-to-end tests in Chromium (Playwright)
```

```bash
npm run build      # type check + production build into dist/
```

### Architecture

- `src/model/`: the album document (plain JSON), layout templates, and the geometry shared by the editor and the export renderer, so the print output matches the screen.
- `src/imaging/`: decoders (native JPEG/PNG/WebP/AVIF, TIFF via utif2, HEIC via heic-to loaded on demand, RAW embedded previews) and the proxy worker.
- `src/files/`: folder links (File System Access API), the importer, and the linker that maps proxies to originals.
- `src/export/`: render worker, streaming PDF writer, sRGB ICC tagging, manifest, archive, preflight.
- `src/ui/`: React components (dashboard, editor, dialogs).
- Storage: IndexedDB via Dexie (projects, photo records, proxies, folder handles, custom layouts).
