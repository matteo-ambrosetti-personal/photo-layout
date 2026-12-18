import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useProjectStore } from '../../store/projectStore';
import { readPref, useUI, writePref } from '../../store/uiStore';
import { bookPages, pagesOnSheet } from '../../model/bookPages';
import { Seg } from '../components/common';
import { FaceView, type Face } from './PageView';
import { FlipBook, openingsFor } from './FinishedBook';

type Mode = 'pages' | 'spreads';

const faceName = (x: Face) => (x.kind === 'cover' ? (x.which === 'front' ? 'Front cover' : 'Back cover') : `Page ${x.n}`);

/** Layout step: the finished book filling the screen, to check it page by page. */
export function FullPreview() {
  const open = useUI((s) => s.preview);
  return open ? <Preview /> : null;
}

function Preview() {
  const project = useProjectStore((s) => s.project)!;
  const photos = useProjectStore((s) => s.photos);
  const sheetIndex = useUI((s) => Math.min(s.sheetIndex, project.sheets.length - 1));
  const close = () => useUI.getState().setPreview(false);
  const map = useMemo(() => bookPages(project), [project]);
  const openings = useMemo(() => openingsFor(project, map), [project, map]);
  // Every face in reading order, and the opening each one is in.
  const faces = useMemo(() => openings.flatMap((o, i) => [o.left, o.right].filter((x): x is Face => !!x).map((face) => ({ face, opening: i }))), [openings]);
  const [mode, setModeState] = useState<Mode>(() => readPref<Mode>('previewMode', 'spreads', (v) => v === 'pages' || v === 'spreads'));
  const setMode = (m: Mode) => {
    writePref('previewMode', m);
    setModeState(m);
  };
  const [at, setAt] = useState(() => {
    const nums = pagesOnSheet(map, sheetIndex).map((p) => p.number);
    return Math.max(
      0,
      faces.findIndex((x) => x.face.kind === 'page' && nums.includes(x.face.n)),
    );
  });
  const root = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  const i = Math.min(at, faces.length - 1);

  useEffect(() => {
    const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    // Full screen where the browser allows it; leaving full screen (Esc) closes the preview.
    const onFs = () => !document.fullscreenElement && close();
    document.addEventListener('fullscreenchange', onFs);
    root.current?.requestFullscreen?.().catch(() => undefined);
    return () => {
      window.removeEventListener('resize', onResize);
      document.removeEventListener('fullscreenchange', onFs);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
        return;
      }
      if (mode !== 'pages') return;
      const last = faces.length - 1;
      let to: number | null = null;
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)) to = i + 1;
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)) to = i - 1;
      else if (e.key === 'Home') to = 0;
      else if (e.key === 'End') to = last;
      if (to === null) return;
      e.preventDefault();
      setAt(Math.max(0, Math.min(last, to)));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!faces.length)
    return (
      <div ref={root} className="full-preview" role="dialog" aria-label="Book preview">
        <p className="muted center-note">No pages yet.</p>
      </div>
    );

  const f = project.format;
  const aspect = f.widthMm / f.heightMm;
  const bodyH = size.h - 64;
  const cur = faces[i];
  const pageH = Math.max(120, bodyH - 40);
  const pageW = Math.max(80, Math.min(size.w - 160, pageH * aspect));
  const render = (x: Face, w: number) => <FaceView project={project} photos={photos} map={map} face={x} widthPx={w} quality="proxy" />;

  return (
    <div ref={root} className="full-preview" role="dialog" aria-modal="true" aria-label="Book preview">
      <div className="fp-head">
        <strong className="ellipsis">{project.name}</strong>
        <Seg
          value={mode}
          onChange={setMode}
          label="Show"
          options={[
            { value: 'pages', label: 'One page' },
            { value: 'spreads', label: 'Spreads' },
          ]}
        />
        <span className="muted small fp-count" aria-live="polite">
          {mode === 'pages' ? `${faceName(cur.face)} · ${i + 1} of ${faces.length}` : `Opening ${cur.opening + 1} of ${openings.length}`}
        </span>
        <div className="spacer" />
        <span className="faint small">Arrows or Space turn the pages · Home and End jump · Esc closes</span>
        <button className="btn icon" aria-label="Close preview" title="Close (Esc)" onClick={close}>
          <X size={16} />
        </button>
      </div>
      <div className="fp-body" style={{ height: bodyH }}>
        {mode === 'pages' ? (
          <div className="fp-single">
            <button className="btn icon fp-nav" aria-label="Previous page" disabled={i === 0} onClick={() => setAt(i - 1)}>
              <ChevronLeft size={22} />
            </button>
            <div className="fp-page" style={{ width: pageW, height: pageW / aspect }}>
              {render(cur.face, pageW)}
            </div>
            <button className="btn icon fp-nav" aria-label="Next page" disabled={i >= faces.length - 1} onClick={() => setAt(i + 1)}>
              <ChevronRight size={22} />
            </button>
          </div>
        ) : (
          <FlipBook
            key="spreads"
            openings={openings}
            startAt={cur.opening}
            aspect={aspect}
            width={size.w}
            height={bodyH}
            render={render}
            note=""
            allKeys
            onAt={(o) =>
              setAt(
                Math.max(
                  0,
                  faces.findIndex((x) => x.opening === o),
                ),
              )
            }
          />
        )}
      </div>
    </div>
  );
}
