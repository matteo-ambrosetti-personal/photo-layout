import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpenCheck, Crosshair, FileImage, FileOutput, FileStack, FileText, FolderOpen, Package, Ruler, Scissors, Table } from 'lucide-react';
import { isDiy } from '../../model/production';
import { technique } from '../../model/techniques';
import { Dialog, NumberField, ProgressBar, Seg } from '../components/common';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import { runExport, type ExportKind } from '../../export/exportJob';
import { exportArchive } from '../../export/archive';
import { preflight } from '../../export/preflight';
import { checkLinks } from '../../files/linker';
import { NoWritePermission, UserCancelled, chooseExportFolder, getExportFolder, readyExportFolder, supportsFolderAccess } from '../../files/fsAccess';
import { flushSave } from '../../store/projectStore';
import { sheetSizeMm } from '../../model/geometry';

function parseRange(text: string, max: number): number[] | null {
  const out = new Set<number>();
  for (const part of text
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)) {
    const m = part.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!m) return null;
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) if (i >= 1 && i <= max) out.add(i - 1);
  }
  return [...out].sort((x, y) => x - y);
}

export function ExportDialog({ onClose }: { onClose(): void }) {
  const project = useProjectStore((s) => s.project)!;
  const photos = useProjectStore((s) => s.photos);
  const linkStatus = useProjectStore((s) => s.linkStatus);
  const notify = useUI((s) => s.notify);
  const sheetIndex = useUI((s) => s.sheetIndex);
  const diy = isDiy(project.production);
  const [kind, setKind] = useState<ExportKind | 'archive'>(() => useUI.getState().exportKind ?? (diy ? 'imposed' : 'pdf'));
  const [range, setRange] = useState<'all' | 'current' | 'custom'>('all');
  const [custom, setCustom] = useState(`1-${project.sheets.length}`);
  const [dpi, setDpi] = useState(project.format.exportDpi);
  const [quality, setQuality] = useState(95);
  const [bleed, setBleed] = useState(true);
  const [split, setSplit] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; label: string } | null>(null);
  const abort = useRef<AbortController | null>(null);
  const folders = supportsFolderAccess();
  // The exports folder chosen earlier (undefined while it loads).
  const [folder, setFolder] = useState<FileSystemDirectoryHandle | null | undefined>(folders ? undefined : null);
  const [folderNote, setFolderNote] = useState<string | null>(null);
  useEffect(() => {
    if (folders) void getExportFolder().then(setFolder);
  }, [folders]);

  /** Asks for the exports folder; explains what to do when Chrome refuses it or the user cancels. */
  const pickFolder = async (): Promise<FileSystemDirectoryHandle | null> => {
    setFolderNote(null);
    try {
      const h = await chooseExportFolder();
      setFolder(h);
      return h;
    } catch (e) {
      if (e instanceof UserCancelled) setFolderNote('No folder chosen. Make a new folder inside Documents (or Desktop), then choose that folder.');
      else if (e instanceof NoWritePermission) setFolderNote('Chrome was not allowed to save in that folder. Choose it again and click "Save changes" (or "Allow") when Chrome asks.');
      else setFolderNote(e instanceof Error ? e.message : String(e));
      return null;
    }
  };

  /** The folder to export into: the remembered one once Chrome allows writing, else a new pick. */
  const exportFolder = async (): Promise<FileSystemDirectoryHandle | null> => {
    if (!folders) return null;
    if (folder) {
      try {
        const ok = await readyExportFolder(folder);
        if (ok) return ok;
        setFolderNote(`"${folder.name}" cannot be found any more (moved, deleted or on a drive that is not connected). Choose the exports folder again.`);
      } catch (e) {
        if (e instanceof NoWritePermission) setFolderNote(`Chrome was not allowed to save in "${folder.name}". Click Export again and allow it, or choose another folder.`);
        else throw e;
      }
      return null;
    }
    return pickFolder();
  };
  const errors = useMemo(() => preflight(project, photos, linkStatus).filter((i) => i.severity === 'error'), [project, photos, linkStatus]);

  const indices = range === 'all' ? project.sheets.map((_, i) => i) : range === 'current' ? [sheetIndex] : (parseRange(custom, project.sheets.length) ?? []);
  const sample = project.sheets[0] && sheetSizeMm(project.format, project.sheets.find((s) => s.kind === 'page') ?? project.sheets[0]);
  const pxW = sample ? Math.round(((sample.w + (bleed ? 2 * project.format.bleedMm : 0)) * dpi) / 25.4) : 0;
  const pxH = sample ? Math.round(((sample.h + (bleed ? 2 * project.format.bleedMm : 0)) * dpi) / 25.4) : 0;

  const start = async () => {
    if (kind === 'archive') {
      await flushSave();
      await exportArchive(project.id);
      return;
    }
    // Ask for the folder first, while Chrome still counts the click as the user's.
    const dir = await exportFolder();
    if (folders && !dir) return;
    const wholeBook = kind === 'imposed' || kind === 'pages';
    if ((kind === 'pdf' || kind === 'jpeg' || wholeBook) && Object.keys(photos).length) {
      // Make sure the drive is connected and the originals are where we expect.
      setProgress({ done: 0, total: indices.length, label: 'Checking high-res links...' });
      const used = new Set<string>();
      for (const i of wholeBook ? project.sheets.map((_, k) => k) : indices) for (const r of project.sheets[i].regions) for (const f of r.frames) if (f.placement) used.add(f.placement.photoId);
      const st = await checkLinks(
        Object.values(photos).filter((p) => used.has(p.id)),
        true,
      );
      useProjectStore.getState().setLinkStatus(st);
      const bad = Object.entries(st).filter(([, v]) => v !== 'linked' && v !== 'modified');
      if (bad.length) {
        setProgress(null);
        notify(`${bad.length} photo(s) cannot be read at high resolution (${[...new Set(bad.map(([, v]) => v))].join(', ')}). Open Links to fix, or export a proof.`, 'error');
        return;
      }
    }
    abort.current = new AbortController();
    try {
      const res = await runExport(project, photos, {
        kind,
        sheetIndices: indices,
        dpi,
        quality: quality / 100,
        includeBleed: bleed,
        splitSpreads: split,
        folder: dir,
        signal: abort.current.signal,
        onProgress: (done, total, label) => setProgress({ done, total, label }),
      });
      notify(`Exported ${res.files.length} file(s)${res.folder ? ` to "${res.folder}"` : ''}.`, 'success');
      onClose();
    } catch (e) {
      if (!(e instanceof UserCancelled)) notify(`Export stopped: ${e instanceof Error ? e.message : e}`, 'error');
    } finally {
      setProgress(null);
      abort.current = null;
    }
  };

  type K = { value: ExportKind | 'archive'; icon: React.ReactNode; title: string; text: string };
  const groups: { title: string; kinds: K[] }[] = [];
  if (diy)
    groups.push({
      title: `Copy shop or my printer (${technique(project.production.techniqueId).name})`,
      kinds: [
        { value: 'imposed', icon: <BookOpenCheck size={18} />, title: 'Printed sheets PDF', text: 'Pages arranged on the printed sheets with crop and fold marks, creep and labels, plus print instructions and an assembly guide. Print at 100 %.' },
        { value: 'dummy', icon: <FileStack size={18} />, title: 'Folding dummy', text: 'The same sheets with big page numbers: print on plain paper, fold and check the order before printing photos.' },
        { value: 'templates', icon: <Crosshair size={18} />, title: 'Templates and duplex test', text: 'Punching or hole template for the binding, and a front/back alignment test for your printer.' },
        ...(technique(project.production.techniqueId).structure === 'zine-grid'
          ? [{ value: 'shift-test' as const, icon: <Ruler size={18} />, title: 'Page shift test sheet', text: 'The zine sheet with a frame and millimetre rulers on every page: print at 100 %, fold, and read how far each page is off centre.' }]
          : []),
      ],
    });
  groups.push({
    title: 'Online printer or photobook lab',
    kinds: [
      { value: 'pages', icon: <Scissors size={18} />, title: 'Pages PDF', text: 'Every book page on its own PDF page with bleed and trim box (PDF/X-4): what online printers that bind for you usually want.' },
      { value: 'pdf', icon: <FileText size={18} />, title: 'Spreads PDF', text: 'The album as designed (spreads or pages) from the high-res originals, with bleed. The cover, if any, goes in its own PDF.' },
      { value: 'jpeg', icon: <FileImage size={18} />, title: 'JPEG per page or spread', text: 'High-res JPEG files with an sRGB profile, the format many photo-book labs ask for.' },
    ],
  });
  groups.push({
    title: 'Share and archive',
    kinds: [
      { value: 'proof', icon: <FileOutput size={18} />, title: 'Proof PDF', text: 'Small PDF made from the proxies, to share for approval. No drive needed.' },
      { value: 'manifest', icon: <Table size={18} />, title: 'Layout manifest', text: 'JSON + CSV with every frame: position in mm, high-res path, crop in pixels, tone.' },
      { value: 'archive', icon: <Package size={18} />, title: 'Project backup (.album)', text: 'Layout, mapping and proxies in one file, to back up or open on another Mac.' },
    ],
  });
  const noRange = kind === 'archive' || kind === 'manifest' || kind === 'imposed' || kind === 'pages' || kind === 'dummy' || kind === 'templates' || kind === 'shift-test';

  const printKind = kind === 'pdf' || kind === 'jpeg';
  const hiRes = printKind || kind === 'imposed' || kind === 'pages';
  return (
    <Dialog
      title="Export"
      icon={<FileOutput size={18} />}
      onClose={() => {
        abort.current?.abort();
        onClose();
      }}
      wide
      footer={
        <>
          {progress && abort.current && (
            <button className="btn" onClick={() => abort.current?.abort()}>
              Cancel export
            </button>
          )}
          <div className="spacer" />
          <button className="btn primary" disabled={!!progress || folder === undefined || (!noRange && !indices.length)} onClick={start}>
            {kind === 'archive' ? 'Save backup' : folders && !folder ? 'Choose exports folder and export' : 'Export'}
          </button>
        </>
      }
    >
      {groups.map((g) => (
        <div key={g.title} className="col" style={{ gap: 6 }}>
          <span className="section-title">{g.title}</span>
          {g.kinds.map((k) => (
            <label key={k.value} className={`card row`} style={{ cursor: 'pointer', borderColor: kind === k.value ? 'var(--accent)' : undefined, alignItems: 'flex-start' }}>
              <input type="radio" name="kind" checked={kind === k.value} onChange={() => setKind(k.value)} style={{ marginTop: 3 }} aria-label={k.title} />
              {k.icon}
              <span className="col" style={{ gap: 2 }}>
                <strong>{k.title}</strong>
                <span className="small muted">{k.text}</span>
              </span>
            </label>
          ))}
        </div>
      ))}

      {(kind === 'imposed' || kind === 'pages') && (
        <div className="row wrap" style={{ gap: 14, alignItems: 'flex-end' }}>
          <NumberField label="Resolution" value={dpi} min={150} max={600} step={10} suffix="dpi" onChange={setDpi} />
          <NumberField label="JPEG quality" value={quality} min={70} max={100} step={1} suffix="%" onChange={setQuality} />
          <span className="faint small">Paper, sheet size, sides and marks come from Print & bind.</span>
        </div>
      )}

      {!noRange && (
        <div className="row wrap" style={{ gap: 14, alignItems: 'flex-end' }}>
          <div className="field" role="group" aria-label="Pages">
            Pages
            <Seg
              value={range}
              onChange={setRange}
              options={[
                { value: 'all', label: `All (${project.sheets.length})` },
                { value: 'current', label: 'Current' },
                { value: 'custom', label: 'Range' },
              ]}
            />
          </div>
          {range === 'custom' && (
            <label className="field">
              Sheets (e.g. 1-4, 7)
              <input className="input" value={custom} onChange={(e) => setCustom(e.target.value)} style={{ width: 130 }} />
            </label>
          )}
          {printKind && <NumberField label="Resolution" value={dpi} min={150} max={600} step={10} suffix="dpi" onChange={setDpi} />}
          {printKind && <NumberField label="JPEG quality" value={quality} min={70} max={100} step={1} suffix="%" onChange={setQuality} />}
        </div>
      )}
      {printKind && (
        <div className="row wrap" style={{ gap: 16 }}>
          <label className="row small">
            <input type="checkbox" checked={bleed} onChange={(e) => setBleed(e.target.checked)} /> Include {project.format.bleedMm} mm bleed
          </label>
          {kind === 'jpeg' && project.format.binding === 'spreads' && (
            <label className="row small">
              <input type="checkbox" checked={split} onChange={(e) => setSplit(e.target.checked)} /> Split spreads into single pages
            </label>
          )}
          <span className="faint small">
            {project.format.binding === 'spreads' && !(kind === 'jpeg' && split) ? 'Spread' : 'Page'} size about {split && kind === 'jpeg' ? Math.round(((project.format.widthMm + (bleed ? 2 * project.format.bleedMm : 0)) * dpi) / 25.4) : pxW} × {pxH}{' '}
            px
          </span>
        </div>
      )}
      {hiRes && errors.length > 0 && (
        <div className="card small" style={{ borderColor: 'var(--warn)' }}>
          Preflight found {errors.length} error(s). You can still export, but check them first:{' '}
          {errors
            .slice(0, 3)
            .map((e) => e.message)
            .join(' · ')}
        </div>
      )}
      {kind !== 'archive' && folders && folder !== undefined && (
        <div className="card col export-folder" style={{ gap: 6 }}>
          {folder ? (
            <div className="row wrap" style={{ gap: 8 }}>
              <FolderOpen size={16} />
              <span className="grow small">
                Exports go to <strong>{folder.name}</strong>, each in a new folder named after the album, the kind of export and the time.
              </span>
              <button className="btn sm" disabled={!!progress} onClick={() => void pickFolder()}>
                Change folder
              </button>
            </div>
          ) : (
            <div className="row" style={{ gap: 8, alignItems: 'flex-start' }}>
              <FolderOpen size={16} style={{ marginTop: 2 }} />
              <span className="small">
                Choose a folder for your exports once; each export then goes in a new folder inside it. Chrome cannot save straight into Desktop, Documents or Downloads: in the window that opens, go into one of them, click <strong>New Folder</strong>, name it
                (for example "Album exports") and choose it.
              </span>
            </div>
          )}
          {folderNote && (
            <p className="small warn-text" role="alert">
              {folderNote}
            </p>
          )}
        </div>
      )}
      {progress && (
        <div className="col card">
          <span className="small">{progress.label}</span>
          <ProgressBar value={progress.done / Math.max(1, progress.total)} />
          <span className="faint small">
            {progress.done} of {progress.total} sheets
          </span>
        </div>
      )}
    </Dialog>
  );
}
