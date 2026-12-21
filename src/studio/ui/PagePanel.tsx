import { AlignCenter, AlignLeft, AlignRight, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, AlignVerticalJustifyStart, Bold, CalendarDays, Hash, Heading1, Heading2, Image as ImageIcon, ImagePlus, Images, Italic, LayoutTemplate, Link, PaintBucket, PenLine, RotateCw, Rows2, Stamp, Text, Trash2, Type, UserRound, ZoomIn, type LucideIcon } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { contentOf, emptyFrame, isCover, ownerOf, usedPhotos } from '../book';
import { hasFace } from '../faces';
import { BOOK_FONTS } from '../fonts';
import { COUNTS, framesIn, LAYOUTS, placesIn } from '../layouts';
import { pageArt, wordsPlace } from '../pageArt';
import { inkOn, textUnitPt } from '../textArt';
import type { CoverField, CoverLook, CoverStyle, PageContent, PhotoFrame } from '../types';
import { measurer, usePlan, useStudio, useStudioState } from './context';
import { AllPages, Block, IconButton, Range, Segments, Swatches } from './controls';
import { Across, FitContain, FitCover, FitFull, WordsBeside, WordsOver } from './glyphs';
import { PageArtView } from './PageArtView';
import { useFilePicker } from './PhotoStrip';
import { tip } from './Tip';

/** Everything that can be changed on one page. The front and back have a title block, the others words. */
export function PagePanel({ page }: { page: number }) {
  const studio = useStudio();
  const doc = useStudioState((s) => s.doc);
  const own = contentOf(doc, page);
  return (
    <aside className="page-panel" aria-label="This page">
      <LayoutBlock page={page} />
      <PhotoBlock page={page} />
      {isCover(doc, page) ? <CoverBlock page={page} /> : <WordsBlock page={page} />}
      <Block icon={PaintBucket} label="Page colour" end={own.background !== null ? <AllPages what="This colour" onClick={() => studio.copyToAll(page, 'background')} /> : undefined}>
        <Swatches label="Page colour" value={own.background} auto={{ label: 'Same as the book', colour: doc.background }} onChange={(background, group) => studio.setPage(page, { background }, group)} />
      </Block>
    </aside>
  );
}

function LayoutBlock({ page }: { page: number }) {
  const studio = useStudio();
  const plan = usePlan();
  const doc = useStudioState((s) => s.doc);
  const c = contentOf(doc, ownerOf(doc, page));
  const count = placesIn(c.layout);
  const size = page === 0 ? plan.sheet : plan.page;
  const h = 32;
  const w = Math.min(44, (h * size.w) / size.h);
  return (
    <Block icon={LayoutTemplate} label="Layout" end={page > 0 && !isCover(doc, page) ? <AllPages what="This layout" onClick={() => studio.copyToAll(page, 'layout')} /> : undefined}>
      <Segments label="Photos on this page" value={String(count)} options={COUNTS.map((n) => ({ value: String(n), label: String(n) }))} onChange={(n) => studio.setLayout(page, LAYOUTS.find((l) => placesIn(l.id) === Number(n))!.id)} />
      <div className="layouts" role="radiogroup" aria-label="Arrangement">
        {LAYOUTS.filter((l) => placesIn(l.id) === count).map((l) => (
          <button key={l.id} type="button" role="radio" aria-checked={c.layout === l.id} aria-label={l.name} onClick={() => studio.setLayout(page, l.id)} {...tip(l.name)}>
            <svg viewBox={`-1 -1 ${w + 2} ${h + 2}`} width={w} height={h} aria-hidden>
              <rect className="layout-page" width={w} height={h} />
              {framesIn(l.id, { x: 3, y: 3, w: w - 6, h: h - 6 }, 2).map((b, i) => (
                <rect key={i} className="layout-photo" x={b.x} y={b.y} width={b.w} height={b.h} />
              ))}
            </svg>
          </button>
        ))}
      </div>
    </Block>
  );
}

function PhotoBlock({ page }: { page: number }) {
  const studio = useStudio();
  const plan = usePlan();
  const { doc, frame } = useStudioState((s) => ({ doc: s.doc, frame: s.frame }));
  const [picking, setPicking] = useState(false);
  const c = contentOf(doc, ownerOf(doc, page));
  const across = page > 0 && c.across !== null && !!c.frames[c.across]?.photo;
  const f = c.frames[across ? c.across! : frame] ?? emptyFrame();
  const art = pageArt(doc, page, page === 0 ? plan.sheet : plan.page, measurer()).photos.find((p) => across || p.index === frame);
  const at = { page, frame };
  const set = (patch: Partial<PhotoFrame>, group?: string) => studio.setFrame(at, patch, group);
  const fit = c.bleed ? 'full' : f.fit;
  useEffect(() => setPicking(false), [page, frame]);
  return (
    <Block
      icon={ImageIcon}
      label="Photo"
      end={
        f.photo && (
          <div className="tools">
            <IconButton icon={Images} label="Change the photo" pressed={picking} onClick={() => setPicking(!picking)} />
            {page > 0 && <IconButton icon={Across} label="Across both pages" what="One photo over this page and the one beside it" pressed={across} onClick={() => studio.setAcross(at, !across)} />}
            <IconButton icon={RotateCw} label="Rotate" what="A quarter turn" onClick={() => set({ turn: ((f.turn + 90) % 360) as PhotoFrame['turn'], cx: 0.5, cy: 0.5 })} />
            <IconButton icon={Trash2} label="Take the photo out" what="It stays with your photos" onClick={() => studio.putPhoto(at, null)} />
          </div>
        )
      }
    >
      {(picking || !f.photo) && (
        <PhotoPicker
          onPick={(id) => {
            studio.putPhoto(at, id);
            setPicking(false);
          }}
        />
      )}
      {f.photo && (
        <>
          <Segments<'cover' | 'contain' | 'full'>
            label="Photo fit"
            value={fit}
            options={[
              { value: 'cover', label: 'Fill inside the border', what: 'Crops the photo if its shape is different', icon: FitCover },
              { value: 'contain', label: 'Show it all', what: 'The whole photo, inside the border', icon: FitContain },
              { value: 'full', label: 'Fill the full page', what: 'To the edges of the page, over the border', icon: FitFull },
            ]}
            onChange={(v) => {
              const own = contentOf(doc, page);
              studio.edit((d) => {
                const owner = ownerOf(d, page);
                const change = (x: PageContent, n: number): PageContent => {
                  let next = x;
                  if (n === owner) {
                    const i = x.across ?? frame;
                    next = { ...x, bleed: v === 'full', frames: x.frames.map((q, k) => (k === i ? { ...q, fit: v === 'contain' ? 'contain' : 'cover', zoom: 1, cx: 0.5, cy: 0.5 } : q)) };
                  }
                  // A photo to the page's edges leaves no room beside it.
                  return n === page && v === 'full' && own.text.trim() ? { ...next, place: 'over' } : next;
                };
                return { ...d, pages: d.pages.map((x, k) => change(x, k + 1)), posterPage: change(d.posterPage, 0) };
              });
            }}
          />
          <Range label="Zoom" icon={ZoomIn} value={f.zoom * 100} min={100} max={300} step={1} unit="%" onChange={(v) => set({ zoom: v / 100 }, 'zoom')} />
          {art && art.dpi < 150 && <p className="warn">This photo is small for its frame and may print soft.</p>}
        </>
      )}
    </Block>
  );
}

/** Your photos, to pick one for the selected frame. */
function PhotoPicker({ onPick }: { onPick: (id: string) => void }) {
  const { lib } = useStudio();
  const { poster } = usePlan();
  const doc = useStudioState((s) => s.doc);
  const files = useFilePicker();
  const used = usedPhotos(doc, poster);
  return (
    <div className="picker" role="group" aria-label="Pick a photo">
      {doc.photos.map((p) => (
        <button key={p.id} type="button" className={used.has(p.id) ? 'is-used' : undefined} aria-label={`Use ${p.name}`} onClick={() => onPick(p.id)}>
          <img src={lib.urls.get(p.id)} alt="" loading="lazy" />
        </button>
      ))}
      {files.input}
      <IconButton icon={ImagePlus} label="Add photos" onClick={files.open} />
    </div>
  );
}

function FontTools({ font, bold, italic, onChange }: { font: string; bold?: boolean; italic?: boolean; onChange: (patch: { font?: string; bold?: boolean; italic?: boolean }) => void }) {
  return (
    <div className="tools">
      <select aria-label="Lettering" value={font} style={{ fontFamily: `"${font}"` }} onChange={(e) => onChange({ font: e.target.value, ...(bold !== undefined ? { bold: bold && hasFace(e.target.value, 700, 'normal'), italic: italic && hasFace(e.target.value, 400, 'italic') } : {}) })}>
        {BOOK_FONTS.map((f) => (
          <option key={f.family} value={f.family} style={{ fontFamily: `"${f.family}"` }}>
            {f.label}
          </option>
        ))}
      </select>
      {bold !== undefined && (
        <>
          <IconButton icon={Bold} label="Bold" pressed={bold} disabled={!hasFace(font, 700, 'normal')} onClick={() => onChange({ bold: !bold })} />
          <IconButton icon={Italic} label="Italic" pressed={italic} disabled={!hasFace(font, 400, 'italic')} onClick={() => onChange({ italic: !italic })} />
        </>
      )}
    </div>
  );
}

function WordsBlock({ page }: { page: number }) {
  const studio = useStudio();
  const plan = usePlan();
  const doc = useStudioState((s) => s.doc);
  const own = contentOf(doc, page);
  const size = page === 0 ? plan.sheet : plan.page;
  const hasPhoto = pageArt(doc, page, size, measurer()).photos.length > 0;
  const font = own.font ?? doc.font;
  const unit = textUnitPt(size);
  const words = wordsPlace(own, hasPhoto);
  const set = (patch: Partial<PageContent>, group?: string) => studio.setPage(page, patch, group);
  return (
    <Block icon={Type} label="Words" end={own.text.trim() ? <AllPages what="This lettering" onClick={() => studio.copyToAll(page, 'words')} /> : undefined}>
      <textarea rows={own.text.length > 120 ? 9 : 4} aria-label="Words" value={own.text} placeholder="Write something" onChange={(e) => set({ text: e.target.value }, 'text')} />
      {own.text.trim() && (
        <>
          {hasPhoto && (
            <Segments
              label="Words and photo"
              value={words.over ? 'over' : 'below'}
              options={[
                { value: 'below', label: 'Beside the photo', what: 'The photo makes room for the words', icon: WordsBeside },
                { value: 'over', label: 'On the photo', icon: WordsOver },
              ]}
              onChange={(place) => set({ place, ...(place === 'below' && words.at === 'middle' ? { valign: 'bottom' as const } : {}) })}
            />
          )}
          {hasPhoto && !words.over && <Range label="Room for words" what="Share of the page. At 0 the words take what they need." icon={Rows2} value={own.room} min={0} max={85} step={1} unit="%" onChange={(room) => set({ room }, 'room')} />}
          <FontTools font={font} bold={own.bold} italic={own.italic} onChange={set} />
          <Range label="Text size" icon={Type} value={Math.round(own.scale * unit * 2) / 2} min={5} max={Math.round(unit * 8)} step={0.5} unit="pt" onChange={(pt) => set({ scale: pt / unit }, 'size')} />
          <div className="tools is-even">
            <Segments
              label="Alignment"
              value={own.align}
              options={[
                { value: 'left', label: 'Left', icon: AlignLeft },
                { value: 'center', label: 'Centre', icon: AlignCenter },
                { value: 'right', label: 'Right', icon: AlignRight },
              ]}
              onChange={(align) => set({ align })}
            />
            <Segments
              label="Position"
              value={words.at}
              options={[
                { value: 'top', label: 'Top', icon: AlignVerticalJustifyStart },
                { value: 'middle', label: 'Middle', icon: AlignVerticalJustifyCenter },
                { value: 'bottom', label: 'Bottom', icon: AlignVerticalJustifyEnd },
              ]}
              onChange={(valign) => set({ valign, ...(valign === 'middle' && hasPhoto ? { place: 'over' as const } : {}) })}
            />
          </div>
          <Swatches label="Text colour" value={own.color} auto={{ label: 'Automatic', colour: words.over ? '#ffffff' : inkOn(own.background ?? doc.background) }} onChange={(color, group) => set({ color }, group)} />
        </>
      )}
    </Block>
  );
}

const FIELDS: { id: CoverField; label: string; what?: string; hint: string; icon: LucideIcon }[] = [
  { id: 'title', label: 'Title', hint: 'Title', icon: Heading1 },
  { id: 'subtitle', label: 'Subtitle', hint: 'Subtitle', icon: Heading2 },
  { id: 'author', label: 'Author', hint: 'Your name', icon: UserRound },
  { id: 'date', label: 'Date', hint: 'Winter 2026', icon: CalendarDays },
  { id: 'issue', label: 'Issue', hint: 'Issue 1', icon: Hash },
  { id: 'copies', label: 'Number of copies', what: 'Prints "Edition of 50"', hint: '50', icon: Stamp },
  { id: 'about', label: 'About', what: 'A few lines on what is inside', hint: 'What is inside', icon: Text },
  { id: 'link', label: 'Website or contact', hint: 'Website or contact', icon: Link },
];

const STYLES: [CoverStyle, string][] = [
  ['middle', 'Centred'],
  ['top', 'At the top'],
  ['label', 'Label'],
  ['band', 'Band'],
  ['frame', 'Frame'],
  ['side', 'Along the side'],
];

/** Title, author, edition and the rest, and how they are set. What you type is shared by the front and the back. */
function CoverBlock({ page }: { page: number }) {
  const studio = useStudio();
  const plan = usePlan();
  const doc = useStudioState((s) => s.doc);
  const side = page === 1 ? 'front' : 'back';
  const look = doc[side];
  const set = (patch: Partial<CoverLook>, group?: string) => studio.edit((d) => ({ ...d, [side]: { ...d[side], ...patch } }), group && `${group}-${side}`);
  const say = (f: CoverField, text: string) => studio.edit((d) => ({ ...d, info: { ...d.info, [f]: text } }), `info-${f}`);
  const written = look.show.some((f) => doc.info[f].trim()) || (look.show.includes('copies') && doc.byHand);
  // The thumbnails need something to arrange before a title is written.
  const sample = useMemo(() => (written ? doc : { ...doc, info: { ...doc.info, title: 'Title', subtitle: 'Subtitle', about: page === 1 ? '' : 'A few words about it' }, [side]: { ...look, show: ['title', 'subtitle', 'about'] as CoverField[] } }), [doc, look, page, side, written]);
  return (
    <Block icon={Type} label={page === 1 ? 'Front' : 'Back'}>
      <div className="field-picks" role="group" aria-label="What it says">
        {FIELDS.map((f) => {
          const on = look.show.includes(f.id);
          return <IconButton key={f.id} icon={f.icon} label={f.label} what={f.what} pressed={on} onClick={() => set({ show: on ? look.show.filter((x) => x !== f.id) : [...look.show, f.id] })} />;
        })}
      </div>
      <div className="fields">
        {FIELDS.filter((f) => look.show.includes(f.id)).map((f) => (
          <div key={f.id} className="field-row">
            <f.icon aria-hidden />
            {f.id === 'about' ? (
              <textarea rows={4} aria-label={f.label} placeholder={f.hint} value={doc.info[f.id]} onChange={(e) => say(f.id, e.target.value)} />
            ) : (
              <input type="text" aria-label={f.label} placeholder={f.hint} inputMode={f.id === 'copies' ? 'numeric' : undefined} value={doc.info[f.id]} onChange={(e) => say(f.id, e.target.value)} />
            )}
            {f.id === 'copies' && <IconButton icon={PenLine} label="Number by hand" what="Leaves a blank to write each copy's number in" pressed={doc.byHand} onClick={() => studio.edit((d) => ({ ...d, byHand: !d.byHand }))} />}
          </div>
        ))}
      </div>
      <div className="styles" role="radiogroup" aria-label="Style">
        {STYLES.map(([id, name]) => (
          <button key={id} type="button" role="radio" aria-checked={look.style === id} aria-label={name} onClick={() => set({ style: id })} {...tip(name)}>
            <svg viewBox={`0 0 ${plan.page.w} ${plan.page.h}`} aria-hidden>
              <PageArtView doc={{ ...sample, [side]: { ...sample[side], style: id } }} page={page} size={plan.page} id={`style-${side}-${id}`} />
            </svg>
          </button>
        ))}
      </div>
      <FontTools font={look.font ?? doc.font} onChange={({ font }) => set({ font })} />
      <Range label="Text size" icon={Type} value={look.scale * 100} min={40} max={250} step={5} unit="%" onChange={(v) => set({ scale: v / 100 }, 'size')} />
      <Swatches label="Text colour" value={look.color} auto={{ label: 'Automatic', colour: '#ffffff' }} onChange={(color, group) => set({ color }, group)} />
      {['label', 'band', 'frame', 'side'].includes(look.style) && (
        <div className="accent">
          <span {...tip('Colour of the shape')}>
            <PaintBucket />
          </span>
          <Swatches label="Shape colour" value={look.accent} onChange={(accent, group) => set({ accent: accent ?? '#ffffff' }, group)} />
        </div>
      )}
    </Block>
  );
}
