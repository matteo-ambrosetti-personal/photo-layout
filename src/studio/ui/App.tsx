import { BookOpen, CircleHelp, FileDown, FileImage, FilePlus2, ImagePlus, LayoutGrid, Printer, Redo2, RectangleVertical, Undo2 } from 'lucide-react';
import { useEffect, useMemo, useState, type DragEvent } from 'react';
import { createStudio, type View } from '../store';
import type { BookKind } from '../types';
import { BookView } from './BookView';
import { StudioContext, useStudio, useStudioState } from './context';
import { IconButton, Segments } from './controls';
import { Flatplan } from './Flatplan';
import { FoldGuide } from './FoldGuide';
import { PhotoStrip, useFilePicker } from './PhotoStrip';
import { Rail } from './Rail';
import { SheetView } from './SheetView';
import { SingleView } from './SingleView';
import { tip, Tips } from './Tip';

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
  const s = useStudioState((x) => ({ ready: x.ready, photos: x.doc.photos.length, view: x.view, busy: x.busy, notice: x.notice, canUndo: x.past.length > 0, canRedo: x.future.length > 0 }));
  const { view } = s;
  const [guide, setGuide] = useState(false);
  const [dropping, setDropping] = useState(false);
  const { noun, name } = studio.kind;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && e.target.matches('textarea, input:not([type=range]):not([type=radio]):not([type=checkbox]), select');
      if (e.key === 'Escape' && studio.store.getState().view === 'pages' && !document.querySelector('dialog[open], .flyout')) studio.select(null);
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
        <Segments<View>
          label="View"
          value={view}
          options={[
            { value: 'pages', label: 'Pages', what: 'Put your photos on the pages', icon: LayoutGrid },
            { value: 'single', label: 'Single page', what: 'Change anything on one page', icon: RectangleVertical },
            { value: 'sheets', label: 'Printed sheet', what: 'What comes out of the printer', icon: Printer },
            { value: 'book', label: 'Book', what: `Leaf through the finished ${noun}`, icon: BookOpen },
          ]}
          onChange={studio.show}
        />
        <div className="top-actions">
          <IconButton icon={Undo2} label="Undo" disabled={!s.canUndo} onClick={studio.undo} />
          <IconButton icon={Redo2} label="Redo" disabled={!s.canRedo} onClick={studio.redo} />
          {s.photos > 0 && <IconButton icon={FilePlus2} label={`New ${noun}`} what="Starts again. Undo brings this one back." onClick={studio.startOver} />}
          <IconButton icon={CircleHelp} label="How to fold" onClick={() => setGuide(true)} />
          <Download />
        </div>
      </header>

      <div className="columns">
        <Rail />
        {view === 'single' ? (
          <SingleView />
        ) : (
          <main>
            {view === 'pages' && s.photos === 0 && <Welcome noun={noun} />}
            {view === 'pages' ? <Flatplan /> : view === 'sheets' ? <SheetView /> : <BookView />}
          </main>
        )}
        {s.photos > 0 && view === 'pages' && <PhotoStrip />}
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
      <Tips />
      {guide && <FoldGuide onClose={() => setGuide(false)} />}
    </div>
  );
}

function Download() {
  const studio = useStudio();
  const { empty, busy } = useStudioState((s) => ({ empty: !s.doc.photos.length && !s.doc.pages.slice(0, s.doc.count).some((p) => p.text.trim()) && !Object.values(s.doc.info).some((v) => v.trim()), busy: !!s.busy }));
  return (
    <>
      <IconButton icon={FileImage} label="JPG" what="Download the sheets as pictures" disabled={empty || busy} onClick={() => void studio.download('jpg')} />
      <button type="button" className="primary" aria-label="Download PDF" disabled={empty || busy} onClick={() => void studio.download('pdf')} {...tip('Download PDF', 'Print it at actual size, 100%')}>
        <FileDown /> PDF
      </button>
    </>
  );
}

function Welcome({ noun }: { noun: string }) {
  const picker = useFilePicker();
  return (
    <section className="welcome">
      <h2>Add your photos to start the {noun}</h2>
      <p>They fill the pages in order and never leave your device.</p>
      {picker.input}
      <button type="button" className="primary" onClick={picker.open}>
        <ImagePlus /> Choose photos
      </button>
    </section>
  );
}
