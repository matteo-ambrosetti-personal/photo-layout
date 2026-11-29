import { useEffect, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { getBlob } from '../../db/db';
import { useUI } from '../../store/uiStore';

export function Dialog({ title, onClose, children, footer, wide, icon }: { title: string; onClose(): void; children: ReactNode; footer?: ReactNode; wide?: boolean; icon?: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`dialog ${wide ? 'wide' : ''}`} role="dialog" aria-label={title}>
        <header>
          {icon}
          <h2 className="grow">{title}</h2>
          <button className="btn icon ghost" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </header>
        <div className="body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </div>
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { value: NoInfer<T>; label: ReactNode; title?: string }[]; onChange(v: NoInfer<T>): void; label?: string }) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} className={o.value === value ? 'active' : ''} title={o.title} role="radio" aria-checked={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SliderRow({ label, value, min, max, step, onChange, format, onStart, onEnd }: { label: string; value: number; min: number; max: number; step: number; onChange(v: number): void; format?(v: number): string; onStart?(): void; onEnd?(): void }) {
  return (
    <label className="slider-row">
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onPointerDown={onStart}
        onPointerUp={onEnd}
        onKeyDown={onStart}
        onKeyUp={onEnd}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={label}
      />
      <span>{format ? format(value) : value}</span>
    </label>
  );
}

export function NumberField({ label, value, onChange, step = 1, min, max, suffix }: { label: string; value: number; onChange(v: number): void; step?: number; min?: number; max?: number; suffix?: string }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(Math.round(value * 100) / 100)), [value]);
  return (
    <label className="field">
      {label}
      <span className="row" style={{ gap: 6 }}>
        <input
          className="input num"
          type="number"
          value={text}
          step={step}
          min={min}
          max={max}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            const v = Number(text);
            if (Number.isFinite(v)) onChange(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v)));
            else setText(String(value));
          }}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
        {suffix && <span className="faint">{suffix}</span>}
      </span>
    </label>
  );
}

// ---------- object URLs for proxies and thumbnails ----------

const urlCache = new Map<string, Promise<string | null>>();
const resolved = new Map<string, string | null>();

export function photoUrl(photoId: string, kind: 'proxy' | 'thumb'): Promise<string | null> {
  const key = `${photoId}:${kind}`;
  let p = urlCache.get(key);
  if (!p) {
    p = getBlob(photoId, kind).then((b) => {
      const u = b ? URL.createObjectURL(b) : null;
      resolved.set(key, u);
      return u;
    });
    urlCache.set(key, p);
  }
  return p;
}

export function invalidatePhotoUrls(photoId: string) {
  for (const kind of ['proxy', 'thumb'] as const) {
    const key = `${photoId}:${kind}`;
    const u = resolved.get(key);
    if (u) URL.revokeObjectURL(u);
    urlCache.delete(key);
    resolved.delete(key);
  }
  urlVersion.set(photoId, (urlVersion.get(photoId) ?? 0) + 1);
}

const urlVersion = new Map<string, number>();

export function clearPhotoUrls() {
  for (const u of resolved.values()) if (u) URL.revokeObjectURL(u);
  urlCache.clear();
  resolved.clear();
}

export function usePhotoUrl(photoId: string | null | undefined, kind: 'proxy' | 'thumb', version = 0): string | null {
  const key = photoId ? `${photoId}:${kind}` : '';
  const [url, setUrl] = useState<string | null>(() => (key ? resolved.get(key) ?? null : null));
  useEffect(() => {
    if (!photoId) {
      setUrl(null);
      return;
    }
    let live = true;
    const cached = resolved.get(key);
    if (cached !== undefined) setUrl(cached);
    else photoUrl(photoId, kind).then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
  }, [photoId, kind, key, version]);
  return url;
}

export function Toast() {
  const toast = useUI((s) => s.toast);
  const [visible, setVisible] = useState<number | null>(null);
  useEffect(() => {
    if (!toast) return;
    setVisible(toast.id);
    const t = setTimeout(() => setVisible(null), toast.tone === 'error' ? 7000 : 3500);
    return () => clearTimeout(t);
  }, [toast]);
  if (!toast || visible !== toast.id) return null;
  return (
    <div className={`toast ${toast.tone}`} role="status" onClick={() => setVisible(null)}>
      {toast.text}
    </div>
  );
}

export function ProgressBar({ value }: { value: number }) {
  return (
    <div className="progress" role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}>
      <div style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
    </div>
  );
}
