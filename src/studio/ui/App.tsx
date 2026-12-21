import { useEffect, useMemo, useState, type DragEvent } from 'react';
import { createStudio } from '../store';
import type { BookKind } from '../types';
import { BookPanel } from './BookPanel';
import { StudioContext, usePlan, useStudio, useStudioState } from './context';
import { Flatplan } from './Flatplan';
import { FoldGuide } from './FoldGuide';
import { PagePanel } from './PagePanel';
import { PhotoStrip, useFilePicker } from './PhotoStrip';
import { SheetDrawing } from './SheetDrawing';

/** The whole maker for one kind of book: the same screen whatever the kind. */
export function BookMaker({ kind }: { kind: BookKind }) {
  const studio = useMemo(() => createStudio(kind), [kind]);
  return (
    <StudioContext.Provider value={studio}>
      <Screen />
    </StudioContext.Provider>
  );
}

function Screen() {
  const studio = useStudio();
  const s = useStudioState((x) => ({ ready: x.ready, photos: x.doc.photos.length, selected: x.selected, busy: x.busy, notice: x.notice, canUndo: x.past.length > 0, canRedo: x.future.length > 0 }));
  const [view, setView] = useState<'pages' | 'sheets'>('pages');
  const [guide, setGuide] = useState(false);
  const [dropping, setDropping] = useState(false);
  const { noun, name } = studio.kind;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && e.target.matches('textarea, input:not([type=range]):not([type=radio]):not([type=checkbox]), select');
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) studio.select(null);
      if (typing || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return;
      e.preventDefault();
      if (e.shiftKey) studio.redo();
      else studio.undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [studio]);

  const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes('Files');
  if (!s.ready) return null;
  return (
    <div
      className={`maker${dropping ? ' is-dropping' : ''}`}
      onDragOver={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setDropping(true);
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDropping(false)}
      onDrop={(e) => {
        setDropping(false);
        if (!hasFiles(e)) return;
        e.preventDefault();
        void studio.addPhotos([...e.dataTransfer.files]);
      }}
    >
      <header className="top">
        <a className="home" href="/apps/" aria-label="Light Through the Mirror, all apps">
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M4 9l7-5 9 4-2 10-9 3-5-5z" />
          </svg>
        </a>
        <h1>{name} Maker</h1>
        <div className="top-actions">
          <button type="button" className="quiet" disabled={!s.canUndo} onClick={studio.undo}>
            Undo
          </button>
          <button type="button" className="quiet redo" disabled={!s.canRedo} onClick={studio.redo}>
            Redo
          </button>
          <button type="button" className="quiet" onClick={() => setGuide(true)}>
            How to fold
          </button>
          <Download />
        </div>
      </header>

      <div className="columns">
        <BookPanel />
        <main>
          {s.photos === 0 ? (
            <Welcome noun={noun} />
          ) : (
            <div className="view-switch" role="group" aria-label="View">
              <button type="button" aria-pressed={view === 'pages'} onClick={() => setView('pages')}>
                Pages
              </button>
              <button type="button" aria-pressed={view === 'sheets'} onClick={() => setView('sheets')}>
                Printed sheet
              </button>
              <StartOver noun={noun} />
            </div>
          )}
          {view === 'pages' || s.photos === 0 ? <Flatplan /> : <Sheets />}
        </main>
        {s.selected !== null && <PagePanel page={s.selected} />}
        {s.photos > 0 && <PhotoStrip />}
      </div>

      <div className="status" role="status">
        {s.busy && (
          <p className="toast">
            {s.busy.label}
            <progress max={s.busy.total} value={s.busy.done} />
          </p>
        )}
        {s.notice && (
          <p className="toast">
            {s.notice}
            <button type="button" className="quiet" onClick={studio.dismiss}>
              Close
            </button>
          </p>
        )}
      </div>
      {guide && <FoldGuide onClose={() => setGuide(false)} />}
    </div>
  );
}

function Download() {
  const studio = useStudio();
  const { empty, busy } = useStudioState((s) => ({ empty: !s.doc.photos.length && !s.doc.pages.slice(0, s.doc.count).some((p) => p.text.trim()), busy: !!s.busy }));
  return (
    <>
      <button type="button" className="quiet" disabled={empty || busy} onClick={() => void studio.download('jpg')}>
        JPG
      </button>
      <button type="button" className="primary" disabled={empty || busy} onClick={() => void studio.download('pdf')}>
        Download PDF
      </button>
    </>
  );
}

function Welcome({ noun }: { noun: string }) {
  const picker = useFilePicker();
  return (
    <section className="welcome">
      <h2>Add your photos to start the {noun}</h2>
      <p>Drop them here or choose them. They fill the pages in order, and they never leave your device.</p>
      {picker.input}
      <button type="button" className="primary" onClick={picker.open}>
        Choose photos
      </button>
    </section>
  );
}

/** Undo brings everything back, so this needs no question first. */
function StartOver({ noun }: { noun: string }) {
  const { startOver } = useStudio();
  return (
    <button type="button" className="quiet start-over" onClick={startOver} title="Undo brings it back">
      New {noun}
    </button>
  );
}

function Sheets() {
  const plan = usePlan();
  const doc = useStudioState((s) => s.doc);
  const many = plan.sheets.length > 1;
  return (
    <ol className="sheets">
      {plan.sheets.flatMap((s, i) =>
        (['front', 'back'] as const).map((side) => {
          const p = s[side];
          if (!p) return null;
          const label = `${many ? `Sheet ${i + 1}, ` : ''}${many ? side : side === 'front' ? 'Front' : 'Back'}`;
          return (
            <li key={`${i}${side}`}>
              <SheetDrawing side={p} sheet={plan.sheet} doc={doc} label={label} />
              <p className="spread-label">{label}</p>
            </li>
          );
        }),
      )}
    </ol>
  );
}
