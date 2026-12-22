# Album Studio

A browser-based tool for laying out photo albums. You design with small low-res proxies, and every proxy stays linked to its high-res original (for example on an external SSD), so print exports are rendered from the originals.

It is a static web app: no server, no uploads. Photos, proxies and projects stay on your Mac, in the browser's storage. Host it in a folder of your website and open it in Chrome (or install it from Chrome as an app in the Dock).

## Features

| Need | How it works |
| --- | --- |
| Low-res import | Link a folder (or pick files, or drag them from Finder). Each photo gets a 1600 px proxy (about 250 KB) and a thumbnail; Small (1200 px) and Large (2400 px) are available for photos imported from then on, and **Remake existing copies** brings older ones to the new size. Originals are only read, never copied or changed. The same file is never added twice: an import recognises it by content and by place, and when older versions left a photo in the album twice, the Photos step says so and offers **Review and remove extra copies** (the copy placed on pages is kept). |
| Linked folders | Every linked folder stays listed under **Add photos**: **Open** browses it (subfolders too) and shows which photos are already in the album, so you can tick the ones to import; **Import new** adds what is not in the album yet; **Remove link** says first how many photos print from that folder. |
| Choosing photos | Cmd-click and Shift-click select several photos (Cmd+A selects all shown); the selection bar puts them in the book, takes them out of it or removes them from the album at once (Delete removes them too). Every photo has its own remove button, and the side preview has **Remove from album** next to **Use in the book**. |
| Album formats | Square, landscape and portrait presets (cm and inches) or a custom size; layflat spreads or single pages; bleed, safe area, margin, gap and export resolution. The format can be changed later and layouts reflow. |
| Layouts per page | About 40 layouts for 1 to 16 photos, plus panorama layouts across a spread. Drag photos from the tray onto frames, drop several on a page and the layout adapts, drag between frames to swap. **Change frames by hand** (in the page panel) lets you move and resize frames with snapping, and save your own layouts for every album. |
| Crop and zoom | Double-click a frame (or press Enter): drag to reposition, scroll to zoom. Fill or fit, rotate, mirror. |
| Export | Spreads PDF and Pages PDF (trim and bleed boxes, sRGB or CMYK), printed sheets ready to fold, JPEG per spread or per page, a small proof PDF, a layout manifest (JSON + CSV) and a `.album` project backup. |
| Low-res ↔ high-res mapping | Each proxy records the linked folder, relative path, size, date and a content fingerprint of the original. The Links panel checks them, relinks moved files and rebuilds proxies of edited originals. |
| Colour / B&W | Per photo: colour, B&W, high-contrast B&W, sepia, plus brightness, contrast and saturation under **Adjust photo**. Apply to a page or to the whole album. |
| Handmade books | 14 binding techniques, paper library, binding margins, imposition onto printer sheets, folding dummy, hole templates, CMYK output and an animated step-by-step guide. See below. |
| Text | Add text anywhere: the **Text** button, or double-click an empty frame or a bare part of a page. 20 bundled fonts (serif, sans, display, handwriting, mono), shown in the font list in their own face and searchable; they are self-hosted, so they work offline and print the same everywhere. In Chrome and Edge, **Use fonts on this computer** in the font list adds the fonts installed on your Mac (Chrome asks once); preflight warns when a text uses one of them on a computer where it cannot be read. |
| Moving and placing | Texts, lines and boxes snap to the page edges, margins and middle, and to each other and the photos (hold Alt to stop snapping). Their panel gives the position and size in mm (lines by their two ends), buttons to line them up with the margins or the middle, **Centre on page**, **Duplicate** (Cmd+D) and, for lines and boxes, **Bring forward** / **Send backward**. With one selected, the arrow keys move it by 1 mm (10 mm with Shift). Text sits at the top, middle or bottom of its box and left, centred or right; **Fit box to text** makes the box just tall enough for its lines. Double-click a text to type in it. |
| Colours | Every album has its colours: one click on them in every colour field (text, lines, boxes, borders, backgrounds, gradients). **Change colours** offers presets in colour, black and white and metallic tones (flat colours that read as gold, silver, copper or bronze: no printer ink shines), colours taken from the photos on this page, the selected photo or every placed photo (greys for photos placed in black and white), and in Chrome a colour picked anywhere on the screen. Styles turn any set into **Pastel**, **Matte**, **Vivid**, **Deep** or **B&W**. Each colour field's **More colours** adds this page's photo colours, greys and your recent colours. |
| Margin and gap | Always in the page panel, for **This page**, **Both pages** (or the whole cover) or the **Whole book**. A page with its own values says so and has **Use the book's** to go back. |
| Backgrounds and graphics | The **Background** button in the Layout toolbar sets a plain or gradient background (linear or radial, with presets) for this page, both pages or the whole book; lines (solid, dashed or dotted) and boxes, outlined and/or filled; a border of any width and colour around photos. All of it is drawn in the exports. |
| Full-screen preview | **Preview** (or P) shows the finished book full screen, page by page or in spreads; the arrow keys, Space, Page Up and Page Down turn the pages, Home and End jump to the ends, Esc closes. |
| Panels you can resize | Drag the edge of the photo tray, the side panel, the page strip, the Photos preview or the Book step's drawing to make it wider or narrower (or use the arrow keys on it); double-click resets it. The sizes are remembered. |
| Extras | Print resolution badge on every photo, an album check that pops up before printing when something would print wrong, guides for bleed, safe area and fold, autofill by capture date, cover with spine, page reordering, undo/redo, autosave, keyboard shortcuts (press `?`). |

## Handmade books

The **Book** step says how the album will be made. The default, **Photobook lab**, keeps the classic behaviour: you send spreads or pages to a lab that prints and binds. Every other design is a book you finish yourself. The step is one page with the same sections for every design (Design, Paper, Size, Pages and copies, Printing, Margins and bleed), and the drawing on the right shows each change as you make it.

**Techniques** (each with page multiple, paper advice, tools, whether it lies flat, and sources):

| Family | Techniques |
| --- | --- |
| One-sheet zines | 8-page mini zine (one cut), 16-page zine with a T-slit spine, 16-page stapled minibook |
| Folded and nested sheets | Saddle stitch or pamphlet stitch, sewn signatures (long stitch, coptic, kettle / French link, case bound) |
| Single leaves | Japanese stab (4-hole, tortoise shell, noble, hemp leaf), screw post, glue / perfect / double-fan, coil, ring or comb, back-to-back mounted leaves |
| Folded leaves | Japanese fold (fukuro-toji), drum leaf / DIY layflat |
| Fold and glue | Accordion / concertina, flag book |

**Paper**: a library of typical papers (office, silk, gloss, matte coated, double-sided matte inkjet, one-sided lustre and baryta photo, fine art, cotton rag, washi, kraft, card), each with weight, thickness, finish, tone, texture and printable sides. Every value is editable; measure your paper's thickness with a micrometer for the best creep and spine numbers. Thickness drives creep, how many sheets you can fold together, the spine width and whether the folds need scoring.

**One-sided or two-sided printing**: photo papers are often printable on one side only. With a technique that needs both sides you choose between mounting prints back to back or leaving every other page blank. Japanese fold, drum leaf and back-to-back mounting are designed for one-sided paper.

**Margins and arrangement**:
- The binding margin is added on the inner edge of each page (wider for stab, screw post, coil and glue), and layouts reflow. The editor hatches the binding zone and greys out inside covers that are not printed.
- Page numbering follows real books (page 1 is a right-hand page) for handmade techniques.
- Pages are imposed on the printer's sheet: nested folios with creep compensation, n-up single leaves with optional cut and stack, pairs for Japanese fold, one spread per sheet for drum leaf, strips with glue tabs for accordions, the fixed grids of the one-sheet zines.
- If the page does not fit the sheet with printer margins and marks, the Book step offers the largest page that fits or a print scale (keep 100 % when you can: a sheet shrunk to fit folds off-centre).
- Marks: crop, fold, cut, slit, holes, glue areas, and a label on every sheet.

**Zine page shift**: a one-sheet zine is folded several times, and the folds take up a little paper, so the pictures can sit off-centre once it is folded. In the Book step's Printing section (and in Layout's print sheet view) each page can be moved left or right by tenths of a millimetre. **Estimate from the paper** guesses the shift from the paper thickness and how many layers each fold wraps; **Measure with a test sheet** prints a sheet with a frame and millimetre rulers on every page, and the rulers you can see after folding give each page's shift. The printed sheets ask the print dialog for actual size (100 %).

**Print & make** (the last step) shows the files for your book first:
- *A book you make*: **Printed sheets PDF** (print at actual size; separate fronts and backs files for manual duplex), **Folding dummy** (the same sheets with big page numbers, to fold on plain paper first) and **Test sheets** (a front/back alignment test, the punching or hole template when the binding has one, and the page shift test for one-sheet zines). A `PRINT-INSTRUCTIONS.txt` (sheet size, paper, sides, flip edge, quantity) and an offline `assembly-guide.html` are written next to the PDFs.
- *A lab book*: **Spreads PDF** and **JPEG per page or spread**.
- **Other files** holds the **Pages PDF** (one page per PDF page with bleed, for an online printer that binds for you), the proof, the layout manifest and the project backup.

Under the buttons one line says "Ready to print" or what is left to fix. When something would print wrong, the check pops up as the step opens and again before an export that prints the photos, with **Show** (the page in Layout), **Fix** and **Export anyway**. The export dialog names the files it makes and the folder they go in; range, resolution, quality and bleed are under **Options**.

**Colour**: RGB (sRGB, PDF/X-4 structure) or CMYK. For CMYK, load the printer's ICC profile (ask them for it; FOGRA39 / ISO Coated v2 for most European printers, available from [ECI](https://www.eci.org/en/downloads)) and choose PDF/X-4 or PDF/X-1a. Conversion runs in the browser with LittleCMS. **CMYK proof** in the editor toolbar previews the result on screen.

**Paper preview**: the **Paper** toggle in the editor toolbar simulates tone, finish and texture on screen (never in exports).

**Technique guide**: **How to make it** in Print & make, the dashboard's **Binding techniques** button, or **Open the full guide** opens a guide for every technique, using your own pages when opened from an album:
- **Steps**: each step drawn as a 2D diagram, naming your actual sheets and pages. Nothing moves on its own: **Play** animates the step once (**Replay** starts it again), and the slider moves it by hand.
- **Printed sheets**: front and back of each sheet with fold, cut and hole marks.
- **Finished book**: your pages in reading order, as the bound book shows them.

**Book size on the paper**: in the Book step you choose the design first, then the paper in your printer, then the size of your book with a slider (or exact millimetres, or a quick pick). The book is drawn to scale on the paper, next to an A4 sheet when the paper is not A4, with how much of the sheet's width and height it uses; only sizes that print are on the slider. The paper type (office, silk, photo...) opens with **Change** in the Paper section.

**Copies on one sheet**: when the paper holds the design more than once (two mini zines on A3, for example), **Fill the sheet** prints that many copies on each sheet, and the guide adds the cut that separates them.

### Before printing a whole book

- Print the **folding dummy** on plain paper and fold it: page order mistakes show up immediately. This matters most for the one-sheet zines, whose grids come from published templates ([T-slit zine](https://creativemarket.com/blog/how-to-design-indie-art-zine), [NYU minibook](https://cs.nyu.edu/~yap/kids/minibook)).
- For a one-sheet zine, print the **page shift test** from Test sheets, fold it, and enter what the rulers show in Book > Printing > Page shift.
- For manual duplex printing, print the **duplex test**, hold it against the light, and enter the measured offset in Book > Printing.
- PDF/X files are structured to the standard but not certified by a commercial preflight tool; ask the printer for a proof when colour matters.

## Browser

Use **Chrome, Edge, Brave or Arc** on the Mac. They support the File System Access API, which lets the app keep a permanent link to folders on your SSD ("Allow on every visit") and write exports straight into a folder.

Safari and Firefox can open the app and import low-res copies, but they cannot keep folder links, so print export needs a Chromium browser.

## Typical workflow

1. **New album**: choose the format, binding (layflat spreads or single pages) and number of spreads.
2. **Add photos**: "Link a folder and import its photos" and choose the album folder on the SSD. Subfolders are included.
3. **Lay out**: pick layouts in the right panel, drag photos into frames, double-click to crop. Use Autofill to rough out many pages at once.
4. **RAW files**: browsers cannot develop RAW, so RAW photos start with the camera's embedded JPEG preview. Export your edited TIFF/JPEG files from Lightroom or Capture One, then in **Links > Link developed versions** pick that folder. Files are matched by name (`IMG_1234.CR3` ↔ `IMG_1234.tif` or `IMG_1234-Edit.tif`), the proxy is rebuilt from the developed file and exports use it.
5. **Check**: Print & make checks links, print resolution, RAW previews, colour profiles, text outside the safe area and photos crossing the fold, and pops up only when something would print wrong.
6. **Export**: connect the SSD and click the file you need (Printed sheets PDF, Spreads PDF, JPEG, or Pages PDF under Other files). The first time, choose an exports folder: Chrome does not allow saving straight into Desktop, Documents or Downloads, so make a folder inside one of them (for example `Album exports`). The app remembers it, and each export goes into its own subfolder named after the album, the export and the date.

### Good to know

- **Colour**: exports are sRGB with an embedded sRGB profile by default, which is what most photo labs expect (switch to CMYK in Book > Printing > Colour when a printer asks for it). TIFF masters in Adobe RGB or ProPhoto are flagged in preflight; export them in sRGB for accurate colour.
- **If the SSD is renamed or photos are moved**: Links > Check links shows them as missing; Links > Relink missing and choose the new folder. Files are found by path first, then by name and fingerprint.
- **Edited an original after import**: Links shows it as "changed since import"; Refresh changed rebuilds its proxy.
- **Backups**: the dashboard's download button saves a `.album` file (layout, mapping, proxies). Import it on another Mac and relink the SSD folder once.
- **Storage**: the app asks the browser for persistent storage so proxies are not evicted. Clearing site data for the website deletes the albums, so keep `.album` backups of important projects.

## Photobook Maker and other book makers

`books/photobook/` is a second, much smaller app from the same code: a page for small books: zines, booklets, fold-outs and bound books. It is served at `/lab/photobook/` on the website, apart from Album Studio.

It is built in two parts, so the next kind of book needs little new code:

- **The shared part, `src/studio/`**: adding and storing photos, putting them on pages, page layouts (Album Studio's templates, `layouts.ts`), words, the front and back's title blocks (`coverArt.ts`), automatic numbers, undo, autosave, the pages, single page, sheet, folding and book views, the correction for the paper's thickness, the fold guide, and the PDF, JPG and practice sheet. It knows nothing about zines. It uses Album Studio's decoders, print renderer and PDF writer.
- **The book part, `books/<name>/`**: `kind.ts` lists the designs, group by group. Each design (`Design` in `src/studio/types.ts`) says how many pages it has, how big they are, where each page goes on the printed sheet, where to cut and fold, and the folding steps. `src/studio/designs.ts` has helpers for writing them.

The photobook maker's designs are in `zines.ts`, `booklets.ts`, `foldouts.ts` and `books.ts`. A design's `group` is the heading it is listed under. Books held along the side say how much the binding hides (`gutterMm`), and their pictures move clear of it.

To add a kind of book, copy `books/photobook/`, write its `kind.ts`, change `book.json`, the icon and the title in `index.html`, and add `dev:<name>` and `build:<name>` scripts beside the photobook ones. Test each design's page order the way `tests/unit/zine-maker.test.ts` does, by folding the sheet in code and reading the pages.

**Words in the PDF** (`src/studio/ink.ts`): photos are printed at up to 300 dots per inch, words separately as one-bit stencils at 600 to 2400, so even 2 pt letters keep their shape. The JPG export mixes both, at 600 dots per inch when a page has tiny words.

**Special tools** (`src/studio/extras.ts`): pens (`src/studio/pens.ts`), each with its own transparency, a brush that brings colour back to a black and white photo, lines made of words, tiny words, words hidden for a red film, and flick-book films (`src/studio/films.ts`), one for the right pages and one for the left, worked out frame by frame from the film's `seed`. Some pens move the photos themselves (broken glass, glitch, melt, water drops): they are `PieceArt`, a shape to cut and how the photos move under it. Pens that change (`VARIES`) roll dice from the line's `seed`. All are worked out in millimetres on the page, so the screen and the print draw the same thing.

**Music fonts** (`scripts/music-fonts/`): Pop, Jazz, Blues, Indie, Rock, Metal, Disco and Techno were drawn for this app. Each follows a rule taken from its music, explained at the top of `make_fonts.py`: Metal is iron filings around a magnet, Jazz never plays the same letter twice in a row. The script builds them from shared centre lines (`skeletons.py`) and writes `src/studio/music-fonts/`. Run it again after changing a letter; the app only needs the finished files.

**Paper thickness** (`src/studio/thickness.ts`): the thickness comes from the paper's weight in g/m² and its kind (`MM_PER_GSM`), or can be typed in. a fold that goes round `n` layers of paper `t` mm thick takes `a = π/4 · (n + 1) · t` from each page beside it, so the outer pages of a stapled book end up shorter and the inner ones stick out. A design says how many layers each fold wraps (`folds`), and the printed pages move away from the spine by `a − A/2`, where `A` is the cover's `a`: every picture then sits at the same distance from the spine, centred on the trimmed cover. Zines that are not trimmed centre each picture on its own page instead. A photo across two pages printed on different sheets moves by `a`, so its halves meet. This is the geometry of a tight, round fold; creases pressed by hand differ a little, and the small shifts from the head and side folds of the minibook are left out.

In a zine folded from one strip, moving the pictures is not enough: with equal panels the cover is too short to go round the inner pages. `creasesOf` (`src/studio/folding.ts`) places the folds so that every page shows the same width in the shut book. The panels, their pictures and the fold lines are printed there.

**Folding model** (`src/studio/folding.ts`, `fold3d.ts`, `ui/FoldView.tsx`): paper bends and does not stretch. Every point of the sheet is followed through each fold along an arc as long as the paper in it, one layer round the other. The mini zine's cross is solved as two strips joined at both ends. A design describes its movements in `folding` (cut, fold, push, wrap, staple, trim); three.js, loaded only for this view, draws the result with the printed sheets on it.

Once the book is finished its pages turn by themselves (`pages.ts`). Each leaf is a strip that cannot stretch, with the stiffness its thickness gives it, its own weight, drag and a cushion of air, folds that spring back and give way when they are opened far, and contact with its neighbours and the table. The stiffness is solved implicitly, so thin paper and heavy card use the same step (1/960 s). The spine is held where the piles on both sides put it, and only one leaf is turned at a time. `reading.ts` ties every point of the folded sheet to those leaves. Fibres that rub on each other damp the swinging, in the page and most of all in its folds. The ×3 and ×8 views draw thicker paper that moves like the real one. How far folds spring back, and how stiff paper is, are typical values, not measurements.

`risks.ts` lists what can still go wrong for a design on its paper. The printer test sheet measures how far the back lands from the front, and `backShift` moves the back in the print.

**Work in a file** (`src/studio/projectFile.ts`): a `.photobook` file is a zip with the book as JSON, the original photos and their small copies.

Photos are copied into the browser's storage, so printing never asks for the originals again. Each book maker keeps any number of projects. The address names the open one (`#project=…`), so every tab can have its own. Photos that no project uses are cleared out when the page opens and no other tab is at work.

```
npm run dev:photobook     # http://localhost:5174
npm run build:photobook   # into dist-books/photobook
BOOK=photobook scripts/publish-site.sh   # build and copy into the website repository
```

## Hosting

The build in `dist/` is a static site that works from any folder over HTTPS (HTTPS is required for folder access and the offline app).

- **The author's site** serves it at `/lab/album-studio/` from the website repository. `scripts/publish-site.sh` builds the app and copies it into that repository's `public/lab/album-studio/`; commit it there on a branch and open a pull request. Merging it deploys the site.
- **Any Apache host** (for example WordPress): upload the contents of `dist/`, including the hidden `.htaccess`, into a folder with an FTP client. The `.htaccess` makes WordPress leave the folder alone, forces HTTPS, sets MIME types and caching, and has a commented block to password-protect the page.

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
npm run e2e        # end-to-end tests in Chromium (Playwright); pixel checks of PDFs use pdftoppm (poppler-utils) when installed
```

```bash
npm run build      # type check + production build into dist/
```

### Architecture

- `src/model/`: the album document (plain JSON), layout templates, and the geometry shared by the editor and the export renderer, so the print output matches the screen.
- `src/imaging/`: decoders (native JPEG/PNG/WebP/AVIF, TIFF via utif2, HEIC via heic-to loaded on demand, RAW embedded previews) and the proxy worker.
- `src/files/`: folder links (File System Access API), the importer, and the linker that maps proxies to originals.
- `src/export/`: render worker, streaming PDF writer (composed sheets, marks, PDF/X-4 and X-1a), sRGB ICC tagging, manifest, archive, preflight.
- `src/export/imposition.ts`: pure imposition engine (page order, positions, rotation, creep and marks on each printed sheet) for every technique. `tests/unit/foldsim.ts` folds the sheets virtually to check page orders.
- `src/export/cmyk/`: LittleCMS (lcms-wasm) transforms, ICC profile store, CMYK JPEG encoder, soft-proof worker.
- `src/model/production.ts`, `techniques.ts`, `bookPages.ts`: paper library, technique catalogue, real book page numbering and binding maths.
- `src/guide/`: step lists, SVG sheet maps and diagrams, cross-sections, the offline assembly guide, and the three.js book model (loaded only on the guide page).
- `src/ui/`: React components (dashboard, editor, dialogs).
- Storage: IndexedDB via Dexie (projects, photo records, proxies, folder handles, custom layouts, CMYK profiles).
