import { CopyCheck, type LucideIcon } from 'lucide-react';
import { useId, useState, type ComponentType, type ReactNode } from 'react';
import { tip } from './Tip';

type Icon = LucideIcon | ComponentType;

/** A button that is only a symbol. Its name is read aloud, and shown with what it does on hover. */
export function IconButton({ icon: I, label, what, pressed, disabled, className, onClick }: { icon: Icon; label: string; what?: string; pressed?: boolean; disabled?: boolean; className?: string; onClick: () => void }) {
  return (
    <button type="button" className={`icon${className ? ` ${className}` : ''}`} aria-label={label} aria-pressed={pressed} disabled={disabled} onClick={onClick} {...tip(label, what)}>
      <I />
    </button>
  );
}

export interface Option<T> {
  value: T;
  label: string;
  what?: string;
  /** What is drawn; the label is written out when there is none. */
  icon?: Icon;
}

/** A few options side by side, one of them chosen. */
export function Segments<T extends string>({ label, value, options, onChange, className = '' }: { className?: string; label: string; value: T; options: Option<T>[]; onChange: (v: T) => void }) {
  const name = useId();
  return (
    <div className={`segments ${className}`.trim()} role="radiogroup" aria-label={label}>
      {options.map(({ value: v, label: l, what, icon: I }) => (
        <label key={v} {...(I || what ? tip(l, what) : {})}>
          <input type="radio" name={name} aria-label={l} checked={v === value} onChange={() => onChange(v)} />
          <span>{I ? <I /> : l}</span>
        </label>
      ))}
    </div>
  );
}

/** A box to type a number in. It takes effect while typing, and stays between its limits. */
export function NumberBox({ label, value, min, max, step, unit, onChange }: { label: string; value: number; min: number; max: number; step: number; unit: string; onChange: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const digits = step < 0.1 ? 2 : step < 1 ? 1 : 0;
  return (
    <label className="box">
      <input
        type="text"
        inputMode="decimal"
        aria-label={`${label}, ${unit}`}
        value={draft ?? String(Number(value.toFixed(digits)))}
        onChange={(e) => {
          setDraft(e.target.value);
          const v = Number(e.target.value.replace(',', '.'));
          if (e.target.value.trim() && Number.isFinite(v)) onChange(Math.min(max, Math.max(min, v)));
        }}
        onBlur={() => setDraft(null)}
        onKeyDown={(e) => e.key === 'Enter' && setDraft(null)}
      />
      <span aria-hidden>{unit}</span>
    </label>
  );
}

/** A bar to drag, and a box to type the exact number. */
export function Range({ label, what, icon: I, ...number }: { label: string; what?: string; icon?: Icon; value: number; min: number; max: number; step: number; unit: string; onChange: (v: number) => void }) {
  const { value, min, max, step, onChange } = number;
  return (
    <div className="range" role="group" aria-label={label} {...tip(label, what)}>
      {I && <I />}
      <input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <NumberBox label={label} {...number} />
    </div>
  );
}

const PALETTE: [string, string][] = [
  ['#ffffff', 'White'],
  ['#f4eddf', 'Cream'],
  ['#d9d9d6', 'Light grey'],
  ['#6e7376', 'Grey'],
  ['#111111', 'Black'],
  ['#c8452f', 'Red'],
  ['#e8b23a', 'Yellow'],
  ['#3f7355', 'Green'],
  ['#1f4e79', 'Blue'],
];

/** Ready colours, then any colour at all. `auto` offers going back to the one that is chosen for you. */
export function Swatches({ label, value, auto, palette = PALETTE, onChange }: { label: string; palette?: [string, string][]; value: string | null; auto?: { label: string; colour: string }; onChange: (v: string | null, group?: string) => void }) {
  const own = value !== null && !palette.some(([c]) => c === value);
  return (
    <div className="swatches" role="group" aria-label={label}>
      {auto && <button type="button" className="swatch is-auto" style={{ background: auto.colour }} aria-label={`${label}: ${auto.label}`} aria-pressed={value === null} onClick={() => onChange(null)} {...tip(auto.label)} />}
      {palette.map(([c, name]) => (
        <button key={c} type="button" className="swatch" style={{ background: c }} aria-label={`${label}: ${name}`} aria-pressed={value === c} onClick={() => onChange(c)} {...tip(name)} />
      ))}
      <label className={`swatch is-any${own ? ' is-on' : ''}`} style={own ? { background: value } : undefined} {...tip('Any colour')}>
        <input type="color" aria-label={`${label}: any colour`} value={value ?? auto?.colour ?? '#ffffff'} onChange={(e) => onChange(e.target.value, 'colour')} />
      </label>
    </div>
  );
}

/** Makes the rest of the book match this page. */
export const AllPages = ({ what, onClick }: { what: string; onClick: () => void }) => <IconButton icon={CopyCheck} className="small" label={`${what} on all pages`} what="Makes every page match this one" onClick={onClick} />;

export function Block({ icon: I, label, end, children }: { icon: Icon; label: string; end?: ReactNode; children: ReactNode }) {
  return (
    <section className="block" aria-label={label}>
      <header>
        <span className="block-icon" {...tip(label)}>
          <I />
        </span>
        {end}
      </header>
      {children}
    </section>
  );
}

/** A choice of colour with a small page beside it, on which only the part it changes is in colour. */
export function ColourRow({ part, colour, page, children }: { part: 'Text' | 'Shape'; colour: string; page: string; children: ReactNode }) {
  return (
    <div className="colour-row">
      <span className="colour-part">
        <svg viewBox="0 0 30 40" aria-hidden>
          <rect className="colour-page" x="0.5" y="0.5" width="29" height="39" style={{ fill: part === 'Text' ? page : undefined }} />
          {part === 'Text' ? (
            <text x="15" y="26" textAnchor="middle" style={{ fill: colour }}>
              Aa
            </text>
          ) : (
            <>
              <rect x="4" y="11" width="22" height="18" style={{ fill: colour }} />
              <path className="colour-lines" d="M9 18h12M11 22h8" />
            </>
          )}
        </svg>
        {part}
      </span>
      {children}
    </div>
  );
}
