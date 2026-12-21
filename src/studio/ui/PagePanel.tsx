import { AlignCenter, AlignLeft, AlignRight, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, AlignVerticalJustifyStart, Bold, Image as ImageIcon, Italic, PaintBucket, RotateCw, Trash2, Type, X, ZoomIn } from 'lucide-react';
import { useEffect, useId, useRef, type CSSProperties, type PointerEvent } from 'react';
import { contentOf, ownerOf, partnerOf } from '../book';
import { BOOK_FONTS, hasFace } from '../fonts';
import { inkOn, pageArt, textUnitPt, wordsPlace } from '../pageArt';
import type { Fit, PageContent } from '../types';
import { measurer, usePlan, useStudio, useStudioState } from './context';
import { AllPages, Block, IconButton, Range, Segments, Swatches } from './controls';
import { pageName } from './Flatplan';
import { Across, FitContain, FitCover, FitFull, WordsBeside, WordsOver } from './glyphs';
import { PageArtView } from './PageArtView';
import { tip } from './Tip';

/** What can be done to the page that is selected: its photo, its words, its colour. */
export function PagePanel({ page }: { page: number }) {
  const studio = useStudio();
  const plan = usePlan();
  const doc = useStudioState((s) => s.doc);
  const id = useId();
  const drag = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // Photo controls act on the page that owns the photo; words and colour on the page that was pressed.
  const owner = ownerOf(doc, page);
  const c = contentOf(doc, owner);
  const own = contentOf(doc, page);
  const size = page === 0 ? plan.sheet : plan.page;
  const wide = owner > 0 && c.wide && !!c.photo;
  const pair = [page, page > 0 ? partnerOf(page, doc.count) : 0];
  const right = pair.find((p) => p === 1 || (p !== doc.count && p % 2 === 1)) ?? page;
  const left = pair.find((p) => p !== right) ?? page;
  const art = pageArt(doc, page, size, measurer());
  const set = (patch: Partial<PageContent>, group?: string) => studio.setPage(owner, patch, group);
  const setOwn = (patch: Partial<PageContent>, group?: string) => studio.setPage(page, patch, group);

  useEffect(() => heading.current?.focus({ preventScroll: true }), [page]);

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d || !art.photo) return;
    const box = e.currentTarget.getBoundingClientRect();
    const mmPerPx = (wide ? size.w * 2 : size.w) / box.width;
    const { display, frame } = art.photo;
    // The photo follows the pointer and stops when its edge reaches the frame.
    const clamp = (v: number, whole: number, part: number) => (whole <= part ? 0.5 : Math.min(1 - part / whole / 2, Math.max(part / whole / 2, v)));
    set({ cx: clamp(d.cx - ((e.clientX - d.x) * mmPerPx) / display.w, display.w, frame.w), cy: clamp(d.cy - ((e.clientY - d.y) * mmPerPx) / display.h, display.h, frame.h) }, 'move');
  };

  const font = own.font ?? doc.font;
  const unit = textUnitPt(size);
  const words = wordsPlace(own, page, c.photo ? c : null);
  const background = own.background ?? doc.background;

  return (
    <aside className="page-panel" aria-label="Selected page">
      <header className="panel-head">
        <h2 ref={heading} tabIndex={-1}>
          {pageName(page, doc.count)}
        </h2>
        <IconButton icon={X} label="Done" onClick={() => studio.select(null)} />
      </header>

      <svg
        className={`page-preview${art.photo ? ' can-move' : ''}`}
        viewBox={`0 0 ${wide ? size.w * 2 : size.w} ${size.h}`}
        style={{ '--ratio': (wide ? size.w * 2 : size.w) / size.h } as CSSProperties}
        aria-hidden
        {...(art.photo ? tip('Drag to move the photo') : {})}
        onPointerDown={(e) => {
          if (!art.photo) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, cx: c.cx, cy: c.cy };
        }}
        onPointerMove={onMove}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        <PageArtView doc={doc} page={wide ? left : page} size={size} id={`${id}-l`} />
        {wide && (
          <g transform={`translate(${size.w} 0)`}>
            <PageArtView doc={doc} page={right} size={size} id={`${id}-r`} />
            <line className="preview-fold" y2={size.h} strokeWidth={size.h / 300} />
          </g>
        )}
      </svg>

      {c.photo ? (
        <Block
          icon={ImageIcon}
          label="Photo"
          end={
            <div className="tools">
              {page > 0 && <IconButton icon={Across} label="Across both pages" what="One photo over this page and the one beside it" pressed={wide} onClick={() => studio.setWide(page, !wide)} />}
              <IconButton icon={RotateCw} label="Rotate" what="A quarter turn" onClick={() => set({ turn: ((c.turn + 90) % 360) as typeof c.turn, cx: 0.5, cy: 0.5 })} />
              <IconButton icon={Trash2} label="Take the photo out" what="It stays with your photos below" onClick={() => studio.putPhoto(page, null)} />
            </div>
          }
        >
          <Segments<Fit>
            label="Photo fit"
            value={c.fit}
            options={[
              { value: 'cover', label: 'Fill inside the border', what: 'Crops the photo if its shape is different', icon: FitCover },
              { value: 'contain', label: 'Show it all', what: 'The whole photo, inside the border', icon: FitContain },
              { value: 'full', label: 'Fill the full page', what: 'To the edges of the page, over the border', icon: FitFull },
            ]}
            onChange={(fit) => set({ fit, zoom: 1, cx: 0.5, cy: 0.5 })}
          />
          <Range label="Zoom" icon={ZoomIn} value={c.zoom * 100} min={100} max={300} step={1} unit="%" onChange={(v) => set({ zoom: v / 100 }, 'zoom')} />
          {art.photo && art.photo.dpi < 150 && <p className="warn">This photo is small for this page and may print soft.</p>}
        </Block>
      ) : (
        <p className="hint">{doc.photos.length ? 'Pick a photo below.' : 'Add photos to put one here.'}</p>
      )}

      <Block icon={Type} label="Words" end={own.text.trim() ? <AllPages what="This lettering" onClick={() => studio.copyToAll(page, 'words')} /> : undefined}>
        <textarea rows={2} aria-label="Words" value={own.text} placeholder={page === 1 ? 'Title' : 'Write something'} onChange={(e) => setOwn({ text: e.target.value }, 'text')} />
        {own.text.trim() && (
          <>
            <div className="tools">
              <select aria-label="Lettering" value={font} style={{ fontFamily: `"${font}"` }} onChange={(e) => setOwn({ font: e.target.value, bold: own.bold && hasFace(e.target.value, 700, 'normal'), italic: own.italic && hasFace(e.target.value, 400, 'italic') })}>
                {BOOK_FONTS.map((f) => (
                  <option key={f.family} value={f.family} style={{ fontFamily: `"${f.family}"` }}>
                    {f.label}
                  </option>
                ))}
              </select>
              <IconButton icon={Bold} label="Bold" pressed={own.bold} disabled={!hasFace(font, 700, 'normal')} onClick={() => setOwn({ bold: !own.bold })} />
              <IconButton icon={Italic} label="Italic" pressed={own.italic} disabled={!hasFace(font, 400, 'italic')} onClick={() => setOwn({ italic: !own.italic })} />
            </div>
            <Range label="Text size" icon={Type} value={Math.round(own.scale * unit * 2) / 2} min={5} max={Math.round(unit * 8)} step={0.5} unit="pt" onChange={(pt) => setOwn({ scale: pt / unit }, 'size')} />
            <div className="tools is-even">
              <Segments
                label="Alignment"
                value={own.align}
                options={[
                  { value: 'left', label: 'Left', icon: AlignLeft },
                  { value: 'center', label: 'Centre', icon: AlignCenter },
                  { value: 'right', label: 'Right', icon: AlignRight },
                ]}
                onChange={(align) => setOwn({ align })}
              />
              <Segments
                label="Position"
                value={words.at}
                options={[
                  { value: 'top', label: 'Top', icon: AlignVerticalJustifyStart },
                  { value: 'middle', label: 'Middle', icon: AlignVerticalJustifyCenter },
                  { value: 'bottom', label: 'Bottom', icon: AlignVerticalJustifyEnd },
                ]}
                onChange={(valign) => setOwn({ valign, ...(valign === 'middle' && c.photo ? { place: 'over' as const } : {}) })}
              />
            </div>
            {c.photo && c.fit !== 'full' && (
              <Segments
                label="Words and photo"
                value={words.over ? 'over' : 'below'}
                options={[
                  { value: 'below', label: 'Beside the photo', what: 'The photo makes room for the words', icon: WordsBeside },
                  { value: 'over', label: 'On the photo', icon: WordsOver },
                ]}
                onChange={(place) => setOwn({ place, ...(place === 'below' && words.at === 'middle' ? { valign: 'bottom' as const } : {}) })}
              />
            )}
            <Swatches label="Text colour" value={own.color} auto={{ label: 'Automatic', colour: words.over ? '#ffffff' : inkOn(background) }} onChange={(color, group) => setOwn({ color }, group)} />
          </>
        )}
      </Block>

      <Block icon={PaintBucket} label="Page colour" end={own.background !== null ? <AllPages what="This colour" onClick={() => studio.copyToAll(page, 'background')} /> : undefined}>
        <Swatches label="Page colour" value={own.background} auto={{ label: 'Same as the book', colour: doc.background }} onChange={(b, group) => setOwn({ background: b }, group)} />
      </Block>
    </aside>
  );
}
