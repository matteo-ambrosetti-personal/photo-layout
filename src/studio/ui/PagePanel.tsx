import { AlignCenter, AlignLeft, AlignRight, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, AlignVerticalJustifyStart, Bold, CalendarDays, Hash, Heading1, Heading2, Image as ImageIcon, ImagePlus, Images, Italic, LayoutTemplate, Link, PaintBucket, PanelBottom, PanelLeft, PanelRight, PanelTop, PenLine, RotateCw, Rows2, Stamp, Text, Trash2, Type, UserRound, ZoomIn, ChevronDown, CircleCheck, Contrast, Droplets, Palette, type LucideIcon } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { contentOf, emptyFrame, hasWords, isCover, ownerOf, usedPhotos } from '../book';
import { hasFace } from '../faces';
import { BOOK_FONTS, FONT_GROUPS } from '../fonts';
import { COUNTS, framesIn, gapsIn, hasGaps, LAYOUTS, placesIn } from '../layouts';
import { pageArt, SOFT_DPI, wordsPlace } from '../pageArt';
import { inkOn, textUnitPt } from '../textArt';
import { COVER_STYLES } from '../coverArt';
import type { CoverField, CoverLook, PageContent, PhotoFrame, Side, Size } from '../types';
import { measurer, usePlan, useStudio, useStudioState } from './context';
import { AllPages, Block, ColourRow, IconButton, Range, Segments, Swatches } from './controls';
import { Across, FitContain, FitCover, FitFull, WordsBeside, WordsInGaps, WordsOver } from './glyphs';
import { PageArtView } from './PageArtView';
import { useFilePicker } from './PhotoStrip';
import { SpecialBlock } from './SpecialBlock';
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
      <SpecialBlock page={page} />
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
  return (
    <Block icon={LayoutTemplate} label="Layout" end={page > 0 && !isCover(doc, page) ? <AllPages what="This layout" onClick={() => studio.copyToAll(page, 'layout')} /> : undefined}>
      <Segments label="Photos on this page" value={String(count)} options={COUNTS.map((n) => ({ value: String(n), label: String(n) }))} onChange={(n) => studio.setLayout(page, LAYOUTS.find((l) => placesIn(l.id) === Number(n))!.id)} />
      <div className="layouts" role="radiogroup" aria-label="Arrangement">
        {LAYOUTS.filter((l) => placesIn(l.id) === count).map((l) => (
          <button key={l.id} type="button" role="radio" aria-checked={c.layout === l.id} aria-label={l.name} onClick={() => studio.setLayout(page, l.id)} {...tip(l.name)}>
            <LayoutDrawing layout={l.id} size={size} />
          </button>
        ))}
      </div>
    </Block>
  );
}

/** A layout in small: photos as grey blocks, places for words as lines. `mark` picks out one of those places. */
function LayoutDrawing({ layout, size, mark }: { layout: string; size: Size; mark?: number }) {
  const h = 32;
  const w = Math.min(44, (h * size.w) / size.h);
  const area = { x: 3, y: 3, w: w - 6, h: h - 6 };
  return (
    <svg viewBox={`-1 -1 ${w + 2} ${h + 2}`} width={w} height={h} aria-hidden>
      <rect className="layout-page" width={w} height={h} />
      {framesIn(layout, area, 2).map((b, i) => (
        <rect key={i} className="layout-photo" x={b.x} y={b.y} width={b.w} height={b.h} />
      ))}
      {gapsIn(layout, area, 2).map((b, i) => (
        <path key={i} className={`layout-words${mark === i ? ' is-on' : ''}`} d={[0.3, 0.5, 0.7].map((k, n) => `M${b.x + 1} ${b.y + b.h * k}h${(b.w - 2) * (n === 2 ? 0.6 : 1)}`).join('')} />
      ))}
    </svg>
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
          <div className="tools">
            <Segments<PhotoFrame['tone']>
              label="Colours of the photo"
              value={f.tone}
              options={[
                { value: 'colour', label: 'In colour', icon: Palette },
                { value: 'mono', label: 'Black and white', icon: Contrast },
                { value: 'ink', label: 'One ink', what: 'One colour on white, like a screen print', icon: Droplets },
              ]}
              onChange={(tone) => set({ tone })}
            />
            <AllPages what="These colours" onClick={() => studio.copyToAll(page, 'tone')} />
          </div>
          {f.tone === 'ink' && <Swatches label="Ink" value={f.ink} palette={INKS} onChange={(ink, group) => set({ ink: ink ?? '#1f4e79' }, group)} />}
          {art && <Sharpness dpi={art.dpi} />}
        </>
      )}
    </Block>
  );
}

const INKS: [string, string][] = [
  ['#1f4e79', 'Blue'],
  ['#d8341f', 'Red'],
  ['#e5267d', 'Pink'],
  ['#00805a', 'Green'],
  ['#5b2c91', 'Violet'],
  ['#8a4b1f', 'Sepia'],
];

/** Whether the photo has enough dots for the size it is printed at. */
function Sharpness({ dpi }: { dpi: number }) {
  const shown = Math.round(dpi);
  if (dpi < SOFT_DPI) return <p className="warn">{shown} dpi. This photo is small for its frame and may print soft.</p>;
  return (
    <p className="hint" {...tip('Print sharpness', 'The dots of your photo in each inch of paper. The file is made with up to 300; under 150 looks soft.')}>
      <CircleCheck aria-hidden /> {shown} dpi, {dpi < 220 ? 'good' : 'sharp'}
    </p>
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
  const [open, setOpen] = useState(false);
  const now = BOOK_FONTS.find((f) => f.family === font) ?? BOOK_FONTS[0];
  const pick = (family: string) => onChange({ font: family, ...(bold !== undefined ? { bold: bold && hasFace(family, 700, 'normal'), italic: italic && hasFace(family, 400, 'italic') } : {}) });
  return (
    <>
      <div className="tools">
        <button type="button" className="font-now" aria-label={`Lettering: ${now.label}`} aria-expanded={open} style={{ fontFamily: `"${font}"` }} onClick={() => setOpen(!open)}>
          <span>{now.label}</span>
          <ChevronDown />
        </button>
        {bold !== undefined && (
          <>
            <IconButton icon={Bold} label="Bold" pressed={bold} disabled={!hasFace(font, 700, 'normal')} onClick={() => onChange({ bold: !bold })} />
            <IconButton icon={Italic} label="Italic" pressed={italic} disabled={!hasFace(font, 400, 'italic')} onClick={() => onChange({ italic: !italic })} />
          </>
        )}
      </div>
      {open && (
        <div className="fonts" role="radiogroup" aria-label="Lettering">
          {FONT_GROUPS.map((g) => (
            <section key={g.name} aria-label={g.name}>
              <h3>{g.name}</h3>
              {g.fonts.map((f) => (
                <button key={f.family} type="button" role="radio" aria-checked={f.family === font} style={{ fontFamily: `"${f.family}"` }} onClick={() => pick(f.family)}>
                  {f.label}
                </button>
              ))}
            </section>
          ))}
        </div>
      )}
    </>
  );
}

const SIDES: { value: Side; label: string; icon: LucideIcon }[] = [
  { value: 'top', label: 'Above the photo', icon: PanelTop },
  { value: 'bottom', label: 'Under the photo', icon: PanelBottom },
  { value: 'left', label: 'Left of the photo', icon: PanelLeft },
  { value: 'right', label: 'Right of the photo', icon: PanelRight },
];

function WordsBlock({ page }: { page: number }) {
  const studio = useStudio();
  const plan = usePlan();
  const doc = useStudioState((s) => s.doc);
  const own = contentOf(doc, page);
  const src = contentOf(doc, ownerOf(doc, page));
  const size = page === 0 ? plan.sheet : plan.page;
  const hasPhoto = pageArt(doc, page, size, measurer()).photos.length > 0;
  const across = page > 0 && src.across !== null && !!src.frames[src.across]?.photo;
  const font = own.font ?? doc.font;
  const unit = textUnitPt(size);
  const words = wordsPlace(own, hasPhoto, across);
  const gaps = !across && hasGaps(own.layout);
  const set = (patch: Partial<PageContent>, group?: string) => studio.setPage(page, patch, group);
  const count = words.where === 'gaps' ? gapsIn(own.layout, { x: 0, y: 0, w: 1, h: 1 }, 0).length : 1;
  const write = (i: number, text: string) => set(i ? { more: Array.from({ length: Math.max(own.more.length, i) }, (_, k) => (k === i - 1 ? text : (own.more[k] ?? ''))) } : { text }, `text-${i}`);
  const beside = words.where === 'beside';
  return (
    <Block icon={Type} label="Words" end={hasWords(own) ? <AllPages what="This lettering" onClick={() => studio.copyToAll(page, 'words')} /> : undefined}>
      {(hasPhoto || gaps) && (
        <Segments
          label="Words and photo"
          value={words.where === 'page' ? 'below' : words.where === 'beside' ? 'below' : words.where}
          options={[
            ...(gaps ? [{ value: 'gaps' as const, label: 'In the empty places', what: 'Where the layout leaves room', icon: WordsInGaps }] : []),
            { value: 'below' as const, label: 'Beside the photo', what: 'The photo makes room for the words', icon: WordsBeside },
            { value: 'over' as const, label: 'On the photo', icon: WordsOver },
          ]}
          onChange={(place) => set({ place })}
        />
      )}
      {Array.from({ length: count }, (_, i) => {
        const text = i ? (own.more[i - 1] ?? '') : own.text;
        return (
          <div key={i} className="field-row">
            {words.where === 'gaps' && <LayoutDrawing layout={own.layout} size={size} mark={i} />}
            <textarea rows={text.length > 120 ? 9 : count > 1 ? 3 : 4} aria-label={i ? `Words, place ${i + 1}` : 'Words'} data-words={i} value={text} placeholder="Write something" onChange={(e) => write(i, e.target.value)} />
          </div>
        );
      })}
      {hasWords(own) && (
        <>
          {beside && <Segments label="Side" value={words.side} options={across ? SIDES.slice(0, 2) : SIDES} onChange={(side) => set({ side })} />}
          {beside && <Range label="Room for words" what="Share of the page. At 0 the words take what they need." icon={Rows2} value={own.room} min={0} max={85} step={1} unit="%" onChange={(room) => set({ room }, 'room')} />}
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
            {/* A strip that is as tall as its words has no higher or lower. */}
            {!(beside && (words.side === 'top' || words.side === 'bottom') && !own.room) && (
              <Segments
                label="Position"
                value={words.at}
                options={[
                  { value: 'top', label: 'Top', icon: AlignVerticalJustifyStart },
                  { value: 'middle', label: 'Middle', icon: AlignVerticalJustifyCenter },
                  { value: 'bottom', label: 'Bottom', icon: AlignVerticalJustifyEnd },
                ]}
                onChange={(valign) => set({ valign })}
              />
            )}
          </div>
          <ColourRow part="Text" colour={own.color ?? (words.where === 'over' ? '#ffffff' : inkOn(own.background ?? doc.background))} page={words.where === 'over' ? '#7d8b8d' : (own.background ?? doc.background)}>
            <Swatches label="Text colour" value={own.color} auto={{ label: 'Automatic', colour: words.where === 'over' ? '#ffffff' : inkOn(own.background ?? doc.background) }} onChange={(color, group) => set({ color }, group)} />
          </ColourRow>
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
  { id: 'copies', label: 'Number of copies', what: 'Prints "Edition of 50". Left empty, "No.    of" to fill in by hand', hint: 'How many? 50', icon: Stamp },
  { id: 'about', label: 'About', what: 'A few lines on what is inside', hint: 'What is inside', icon: Text },
  { id: 'link', label: 'Website or contact', hint: 'Website or contact', icon: Link },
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
  const style = COVER_STYLES.find((x) => x.id === look.style)!;
  const art = pageArt(doc, page, plan.page, measurer());
  // What the first words of the block are on: the shape, a photo or the bare page.
  const filled = style.accent && !['frame', 'rules'].includes(look.style);
  const ground = filled ? look.accent : art.photos.length ? '#7d8b8d' : art.background;
  const ink = look.color ?? (!filled && art.photos.length ? '#ffffff' : inkOn(ground));
  const written = look.show.some((f) => doc.info[f].trim()) || look.show.includes('copies');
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
            {f.id === 'copies' && <IconButton icon={PenLine} label="Number by hand" what="Prints &quot;No.    of 50&quot;, to write each copy's number in" pressed={doc.byHand} onClick={() => studio.edit((d) => ({ ...d, byHand: !d.byHand }))} />}
          </div>
        ))}
      </div>
      <div className="styles" role="radiogroup" aria-label="Style">
        {COVER_STYLES.map(({ id, name }) => (
          <button key={id} type="button" role="radio" aria-checked={look.style === id} aria-label={name} onClick={() => set({ style: id })} {...tip(name)}>
            <svg viewBox={`0 0 ${plan.page.w} ${plan.page.h}`} aria-hidden>
              <PageArtView doc={{ ...sample, [side]: { ...sample[side], style: id } }} page={page} size={plan.page} id={`style-${side}-${id}`} />
            </svg>
          </button>
        ))}
      </div>
      <FontTools font={look.font ?? doc.font} onChange={({ font }) => set({ font })} />
      <Range label="Text size" icon={Type} value={look.scale * 100} min={40} max={250} step={5} unit="%" onChange={(v) => set({ scale: v / 100 }, 'size')} />
      <ColourRow part="Text" colour={ink} page={ground}>
        <Swatches label="Text colour" value={look.color} auto={{ label: 'Automatic', colour: ink }} onChange={(color, group) => set({ color }, group)} />
      </ColourRow>
      {style.accent && (
        <ColourRow part="Shape" colour={look.accent} page={ground}>
          <Swatches label="Shape colour" value={look.accent} onChange={(accent, group) => set({ accent: accent ?? '#ffffff' }, group)} />
        </ColourRow>
      )}
    </Block>
  );
}
