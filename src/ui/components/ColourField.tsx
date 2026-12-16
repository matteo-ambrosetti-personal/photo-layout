import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Palette, Pipette } from 'lucide-react';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import { albumPalette } from '../../model/palette';
import { GREYS, canPickFromScreen, coloursFromPhotos, pickFromScreen, recentColours, rememberColour, sameColour, sheetSamples } from './colours';

/** A ref for an input that calls `fn` (the latest one) on its native 'change' event: a colour picker closing. */
export function useNativeChange(fn: (value: string) => void) {
  const latest = useRef(fn);
  latest.current = fn;
  return useCallback((el: HTMLInputElement | null) => {
    if (!el) return;
    const on = () => latest.current(el.value);
    el.addEventListener('change', on);
    return () => el.removeEventListener('change', on);
  }, []);
}

/** A row of colour buttons; the one matching `value` is marked. */
export function Swatches({ colours, value, onPick, label }: { colours: string[]; value?: string; onPick(hex: string): void; label?: string }) {
  return (
    <div className="colour-swatches" role="group" aria-label={label}>
      {colours.map((c) => {
        const on = !!value && sameColour(c, value);
        return <button key={c} type="button" className={`swatch sm ${on ? 'active' : ''}`} style={{ background: c }} title={c} aria-label={c} aria-pressed={on} onClick={() => onPick(c)} />;
      })}
    </div>
  );
}

/**
 * A colour: the album's colours one click away, the system picker, and "More colours" (from the
 * photos on this page, greys, recent colours, anywhere on the screen). `onChange(hex, history)`:
 * history is false while the system picker is open, which then counts as one undo step.
 */
export function ColourField({ value, label, onChange, children }: { value: string; label: string; onChange(hex: string, history: boolean): void; children?: ReactNode }) {
  const palette = useProjectStore((s) => (s.project ? albumPalette(s.project) : null));
  const [open, setOpen] = useState(false);
  const picking = useRef(false);
  const pick = (hex: string) => {
    onChange(hex, true);
    rememberColour(hex);
  };
  const done = useCallback(() => {
    if (!picking.current) return;
    picking.current = false;
    useProjectStore.getState().endGesture();
  }, []);
  // The system picker reports every colour it passes over, and 'change' when it closes.
  const nativeRef = useCallback(
    (el: HTMLInputElement | null) => {
      if (!el) return;
      const onCommit = () => {
        done();
        rememberColour(el.value);
      };
      el.addEventListener('change', onCommit);
      return () => el.removeEventListener('change', onCommit);
    },
    [done],
  );
  return (
    <div className={`colour-field ${open ? 'open' : ''}`}>
      {children}
      <input
        type="color"
        ref={nativeRef}
        value={value}
        aria-label={label}
        onBlur={done}
        onChange={(e) => {
          if (!picking.current) {
            useProjectStore.getState().beginGesture();
            picking.current = true;
          }
          onChange(e.target.value, false);
        }}
      />
      {palette && <Swatches colours={palette.colours} value={value} onPick={pick} label="Album colours" />}
      <button type="button" className={`btn icon sm ghost ${open ? 'active' : ''}`} aria-label="More colours" aria-expanded={open} title="More colours: from the photos, greys, recent, from the screen" onClick={() => setOpen(!open)}>
        <Palette size={14} />
      </button>
      {open && <MoreColours value={value} onPick={pick} onClose={() => setOpen(false)} />}
    </div>
  );
}

function MoreColours({ value, onPick, onClose }: { value: string; onPick(hex: string): void; onClose(): void }) {
  const ref = useRef<HTMLDivElement>(null);
  const sheetIndex = useUI((s) => s.sheetIndex);
  const sheet = useProjectStore((s) => s.project?.sheets[sheetIndex]);
  const samples = useMemo(() => sheetSamples(sheet), [sheet]);
  const key = samples.map((s) => `${s.photoId}:${s.bw}`).join('|');
  const [fromPhotos, setFromPhotos] = useState<string[] | null>(null);
  const recent = useMemo(recentColours, []);
  useEffect(() => {
    let live = true;
    setFromPhotos(samples.length ? null : []);
    if (samples.length)
      coloursFromPhotos(samples)
        .then((c) => live && setFromPhotos(c))
        .catch(() => live && setFromPhotos([]));
    return () => {
      live = false;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  // A click anywhere else closes it.
  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (!ref.current?.parentElement?.contains(e.target as Node)) onClose();
    };
    window.addEventListener('pointerdown', down, true);
    return () => window.removeEventListener('pointerdown', down, true);
  }, [onClose]);
  return (
    <div
      className="colour-pop"
      role="dialog"
      aria-label="More colours"
      ref={ref}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        onClose();
      }}
    >
      <span className="small muted">From this page&apos;s photos</span>
      {fromPhotos === null ? (
        <span className="faint small">Reading the photos…</span>
      ) : fromPhotos.length ? (
        <Swatches colours={fromPhotos} value={value} onPick={onPick} label="From this page's photos" />
      ) : (
        <span className="faint small">No photos on this page yet.</span>
      )}
      <span className="small muted">Greys</span>
      <Swatches colours={GREYS} value={value} onPick={onPick} label="Greys" />
      {recent.length > 0 && (
        <>
          <span className="small muted">Recent</span>
          <Swatches colours={recent} value={value} onPick={onPick} label="Recent colours" />
        </>
      )}
      {canPickFromScreen() && (
        <button
          type="button"
          className="btn sm"
          title="Click any spot on the screen, a photo included, to use its colour"
          onClick={async () => {
            const c = await pickFromScreen();
            if (c) onPick(c);
          }}
        >
          <Pipette size={13} /> Pick from the screen
        </button>
      )}
    </div>
  );
}
