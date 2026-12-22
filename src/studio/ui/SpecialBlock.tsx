import { Blend, Dices, Droplet, Eraser, EyeOff, Highlighter, Search, Sparkles, Trash2, Type, ZoomIn } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { contentOf } from '../book';
import { COLOURLESS, PEN_START, VARIES } from '../pens';
import type { Brushes, Tool } from '../store';
import type { Extra, Pen, Secret, Tiny } from '../types';
import { useStudio, useStudioState } from './context';
import { Block, IconButton, Range, Segments, Swatches } from './controls';
import { PenComic, PenHighlighter, PenMarker, PenNegative, PenSample, RedFilm, TinyWords, WordLine } from './glyphs';

const TOOLS: { id: Tool; label: string; what: string; icon: Parameters<typeof IconButton>[0]['icon'] }[] = [
  { id: 'pen', label: 'Pens', what: 'Draw over the page. Hold Shift for a straight line.', icon: Highlighter },
  { id: 'colour', label: 'Bring back colour', what: 'The photo turns black and white, and keeps its colours where you paint', icon: Droplet },
  { id: 'words', label: 'A line made of words', what: 'Looks like a thin line until someone takes a magnifier', icon: WordLine },
  { id: 'tiny', label: 'Tiny words', what: 'Click anywhere on the page to hide them there', icon: TinyWords },
  { id: 'secret', label: 'Secret for a red film', what: 'Words lost in confetti, that stand out through a red transparent sheet', icon: EyeOff },
  { id: 'erase', label: 'Eraser', what: 'Click a line, tiny words or a secret to remove it', icon: Eraser },
  { id: 'loupe', label: 'Magnifier', what: 'See the page eight times larger under the pointer', icon: Search },
];

const PENS: { value: Pen; label: string; what?: string; icon: () => React.ReactNode }[] = [
  { value: 'highlighter', label: 'Highlighter', icon: PenHighlighter },
  { value: 'marker', label: 'Marker', icon: PenMarker },
  { value: 'comic', label: 'Comic, with a black edge', icon: PenComic },
  { value: 'dots', label: 'Dots', icon: () => <PenSample pen="dots" size={16} /> },
  { value: 'zigzag', label: 'Zigzag', icon: () => <PenSample pen="zigzag" size={34} /> },
  { value: 'coil', label: 'Telephone cord', icon: () => <PenSample pen="coil" size={52} /> },
  { value: 'stitches', label: 'Stitches', what: 'Thread, with the holes of the needle', icon: () => <PenSample pen="stitches" size={36} /> },
  { value: 'zip', label: 'Zip', what: 'The slider stops where your line ends', icon: () => <PenSample pen="zip" size={44} /> },
  { value: 'tear', label: 'Tear', what: 'Rips the page open and shows the colour under it', icon: () => <PenSample pen="tear" size={52} /> },
  { value: 'vine', label: 'Vine', icon: () => <PenSample pen="vine" size={46} /> },
  { value: 'ants', label: 'Ants', what: 'They walk the way you draw', icon: () => <PenSample pen="ants" size={48} /> },
  { value: 'heartbeat', label: 'Heartbeat', icon: () => <PenSample pen="heartbeat" size={38} /> },
  { value: 'stave', label: 'Music', what: 'Five lines and a tune', icon: () => <PenSample pen="stave" size={80} /> },
  { value: 'negative', label: 'Negative', what: 'Turns the photo into its film negative where you paint', icon: PenNegative },
  { value: 'lightning', label: 'Lightning', what: 'Branches its own way each time', icon: () => <PenSample pen="lightning" size={60} /> },
  { value: 'smoke', label: 'Smoke', what: 'Threads that drift apart and fold together', icon: () => <PenSample pen="smoke" size={90} /> },
  { value: 'splash', label: 'Splash', what: 'Ink that spills, flies and runs down', icon: () => <PenSample pen="splash" size={26} /> },
  { value: 'shatter', label: 'Broken glass', what: 'Cracks the photo into splinters', icon: () => <PenSample pen="shatter" size={90} /> },
  { value: 'glitch', label: 'Glitch', what: 'Tears the photo into strips that jump sideways', icon: () => <PenSample pen="glitch" size={90} /> },
  { value: 'melt', label: 'Melt', what: 'The colours of the photo run down from your line', icon: () => <PenSample pen="melt" size={44} /> },
  { value: 'drops', label: 'Water drops', what: 'Each shows the photo upside down', icon: () => <PenSample pen="drops" size={90} /> },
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
        <PenOptions value={brushes} onChange={set} />
      )}
      {!tool && chosen?.kind === 'mark' && chosen.pen !== 'colour' && chosen.pen !== 'words' && (
        <div className="special-item" role="group" aria-label="This line">
          <PenOptions value={{ pen: chosen.pen, size: chosen.size, color: chosen.color, opacity: chosen.opacity ?? PEN_START[chosen.pen].opacity }} onChange={(p, group) => studio.setExtra(page, chosen.id, p, group ?? 'pen')} />
          <div className="tools">
            {VARIES.includes(chosen.pen) && <IconButton icon={Dices} label="Another version" what="The same line, come out differently" onClick={() => studio.setExtra(page, chosen.id, { seed: crypto.randomUUID() })} />}
            <IconButton icon={Trash2} label="Remove" onClick={() => studio.removeExtra(page, chosen.id)} />
          </div>
        </div>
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

type PenLook = Pick<Brushes, 'pen' | 'size' | 'color' | 'opacity'>;

/** For the pen in hand, or for a line already on the page. */
function PenOptions({ value, onChange }: { value: PenLook; onChange: (p: Partial<PenLook>, group?: string) => void }) {
  return (
    <>
      <Pens value={value.pen} onChange={(pen) => onChange({ pen, ...PEN_START[pen] })} />
      <Range label="Pen width" icon={Highlighter} value={value.size} min={0.5} max={40} step={0.5} unit="%" onChange={(size) => onChange({ size })} />
      <Range label="Transparency" what="0 hides what is underneath, higher lets more of it through" icon={Blend} value={Math.round((1 - value.opacity) * 100)} min={0} max={95} step={1} unit="%" onChange={(v) => onChange({ opacity: 1 - v / 100 })} />
      {!COLOURLESS.includes(value.pen) && <Swatches label="Pen colour" palette={NEON} value={value.color} onChange={(c, group) => onChange({ color: c ?? '#fff200' }, group)} />}
    </>
  );
}

const Pens = ({ value, onChange }: { value: Pen; onChange: (p: Pen) => void }) => <Segments<Pen> label="Pen" className="pens" value={value} options={PENS} onChange={onChange} />;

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
