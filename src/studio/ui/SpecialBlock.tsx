import { Droplet, Eraser, EyeOff, Highlighter, Search, Sparkles, Trash2, Type, ZoomIn } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { contentOf } from '../book';
import type { Tool } from '../store';
import type { Extra, Pen, Secret, Tiny } from '../types';
import { useStudio, useStudioState } from './context';
import { Block, IconButton, Range, Segments, Swatches } from './controls';
import { PenComic, PenDots, PenHighlighter, PenMarker, PenZigzag, RedFilm, TinyWords, WordLine } from './glyphs';

const TOOLS: { id: Tool; label: string; what: string; icon: Parameters<typeof IconButton>[0]['icon'] }[] = [
  { id: 'pen', label: 'Pens', what: 'Draw bright lines over the page', icon: Highlighter },
  { id: 'colour', label: 'Bring back colour', what: 'The photo turns black and white, and keeps its colours where you paint', icon: Droplet },
  { id: 'words', label: 'A line made of words', what: 'Looks like a thin line until someone takes a magnifier', icon: WordLine },
  { id: 'tiny', label: 'Tiny words', what: 'Click anywhere on the page to hide them there', icon: TinyWords },
  { id: 'secret', label: 'Secret for a red film', what: 'Words lost in confetti, that stand out through a red transparent sheet', icon: EyeOff },
  { id: 'erase', label: 'Eraser', what: 'Click a line, tiny words or a secret to remove it', icon: Eraser },
  { id: 'loupe', label: 'Magnifier', what: 'See the page eight times larger under the pointer', icon: Search },
];

const PENS: { value: Pen; label: string; icon: () => React.ReactNode }[] = [
  { value: 'highlighter', label: 'Highlighter', icon: PenHighlighter },
  { value: 'marker', label: 'Marker', icon: PenMarker },
  { value: 'comic', label: 'Comic, with a black edge', icon: PenComic },
  { value: 'zigzag', label: 'Zigzag', icon: PenZigzag },
  { value: 'dots', label: 'Dots', icon: PenDots },
];

export const NEON: [string, string][] = [
  ['#fff200', 'Neon yellow'],
  ['#ff3ea5', 'Neon pink'],
  ['#ff7a1a', 'Neon orange'],
  ['#4dff6a', 'Neon green'],
  ['#1fe0ff', 'Neon blue'],
  ['#9a5bff', 'Violet'],
  ['#ff2a2a', 'Red'],
  ['#ffffff', 'White'],
  ['#111111', 'Black'],
];

/** Tools for things an ordinary photo book does not have. One is in hand at a time; its settings show below. */
export function SpecialBlock({ page }: { page: number }) {
  const studio = useStudio();
  const { tool, extra, brushes, film, content } = useStudioState((s) => ({ tool: s.tool, extra: s.extra, brushes: s.brushes, film: s.film, content: contentOf(s.doc, page) }));
  const chosen = content.extras.find((e) => e.id === extra);
  const set = studio.setBrush;
  return (
    <Block icon={Sparkles} label="Special tools">
      <div className="field-picks is-seven" role="group" aria-label="Special tools">
        {TOOLS.map((t) => (
          <IconButton key={t.id} icon={t.icon} label={t.label} what={t.what} pressed={tool === t.id} onClick={() => studio.take(tool === t.id ? null : t.id)} />
        ))}
      </div>
      {tool === 'pen' && (
        <>
          <Segments<Pen> label="Pen" value={brushes.pen} options={PENS} onChange={(pen) => set({ pen, size: pen === 'highlighter' ? 7 : pen === 'zigzag' ? 5 : 3 })} />
          <Range label="Pen width" icon={Highlighter} value={brushes.size} min={0.5} max={20} step={0.5} unit="%" onChange={(size) => set({ size })} />
          <Swatches label="Pen colour" palette={NEON} value={brushes.color} onChange={(c) => set({ color: c ?? '#fff200' })} />
        </>
      )}
      {tool === 'colour' && <Range label="Brush width" icon={Droplet} value={brushes.reveal} min={2} max={50} step={1} unit="%" onChange={(reveal) => set({ reveal })} />}
      {tool === 'words' && (
        <>
          <textarea rows={2} aria-label="Words of the line" placeholder="Write the words, then draw the line" value={brushes.words} onChange={(e) => set({ words: e.target.value })} />
          <PointSize value={brushes.wordsPt} onChange={(wordsPt) => set({ wordsPt })} />
          <Swatches label="Line colour" value={brushes.wordsColor} onChange={(c) => set({ wordsColor: c ?? '#111111' })} />
        </>
      )}
      {tool === 'tiny' && <p className="hint">Click the page where the words should hide.</p>}
      {tool === 'secret' && <p className="hint">Click the page where the secret should go.</p>}
      {chosen && chosen.kind !== 'mark' && <ItemOptions key={chosen.id} page={page} item={chosen} film={film} />}
    </Block>
  );
}

function PointSize({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <>
      <Range label="Size of the letters" icon={ZoomIn} value={value} min={0.5} max={6} step={0.1} unit="pt" onChange={onChange} />
      {value < 1.8 && <p className="hint">Under 1.8 pt a 600 dpi printer has only a few dots for each letter. Try one page first.</p>}
    </>
  );
}

function ItemOptions({ page, item, film }: { page: number; item: Tiny | Secret; film: boolean }) {
  const studio = useStudio();
  const words = useRef<HTMLTextAreaElement>(null);
  const set = (patch: Partial<Extra>, group?: string) => studio.setExtra(page, item.id, patch, group);
  // Ready to type as soon as it is placed.
  useEffect(() => {
    if (!item.text) words.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const tiny = item.kind === 'tiny';
  return (
    <div className="special-item" role="group" aria-label={tiny ? 'Tiny words' : 'Secret'}>
      <div className="field-row">
        <Type aria-hidden />
        <textarea ref={words} rows={2} aria-label={tiny ? 'Tiny words' : 'Secret words'} placeholder={tiny ? 'Something to find' : 'Your secret'} value={item.text} onChange={(e) => set({ text: e.target.value }, 'extra-text')} />
        <IconButton icon={Trash2} label="Remove" onClick={() => studio.removeExtra(page, item.id)} />
      </div>
      {tiny ? (
        <>
          <PointSize value={item.pt} onChange={(pt) => set({ pt }, 'extra-size')} />
          <Swatches label="Colour of the tiny words" value={item.color} onChange={(c, group) => set({ color: c ?? '#111111' }, group)} />
        </>
      ) : (
        <>
          <Range label="Width of the secret" icon={ZoomIn} value={item.size} min={20} max={95} step={1} unit="%" onChange={(size) => set({ size }, 'extra-size')} />
          <div className="tools">
            <IconButton icon={RedFilm} label="Look through the film" what="Shows the page as it looks through a red transparent sheet" pressed={film} onClick={() => studio.setFilm(!film)} />
            <p className="hint">Needs a colour print and a red film, such as a sweet wrapper.</p>
          </div>
        </>
      )}
    </div>
  );
}
