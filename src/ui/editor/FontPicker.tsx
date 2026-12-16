import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { FONTS, FONT_GROUPS, bundledFont, loadPreviews, useFontEpoch } from '../fonts';
import { askForLocalFonts, loadLocalFamily, restoreLocalFonts, useLocalFonts } from '../localFonts';
import { fontStack } from '../../model/text';

type Source = 'bundled' | 'local';

/** How many fonts on this computer to list at once (a Mac has hundreds). */
const LOCAL_LIMIT = 150;

/** Picks a text font: the bundled families by kind, each shown in its own face, and the fonts on this computer. */
export function FontPicker({ family, source, onChange }: { family: string; source: Source | undefined; onChange(family: string, source: Source): void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  useFontEpoch((s) => s.epoch);
  const local = useLocalFonts();

  useEffect(() => {
    if (!open) return;
    void loadPreviews();
    void restoreLocalFonts();
    search.current?.focus();
    const away = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  const q = query.trim().toLowerCase();
  const bundled = useMemo(() => FONTS.filter((f) => !q || f.label.toLowerCase().includes(q) || f.group?.toLowerCase().includes(q)), [q]);
  const localMatches = useMemo(() => local.families.filter((f) => !bundledFont(f) && (!q || f.toLowerCase().includes(q))), [local.families, q]);

  const pick = (f: string, s: Source) => {
    if (s === 'local') void loadLocalFamily(f);
    onChange(f, s);
    setOpen(false);
    setQuery('');
  };
  const isLocal = source === 'local' && !bundledFont(family);

  return (
    <div className="font-picker" ref={root} onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), setOpen(false))}>
      <button className="select font-picker-button" aria-label="Font" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="grow" style={{ fontFamily: fontStack(family) }}>
          {family}
        </span>
        {isLocal && <span className="small muted">this computer</span>}
        <ChevronDown size={13} />
      </button>
      {open && (
        <div className="font-picker-pop">
          <label className="font-search">
            <Search size={13} />
            <input ref={search} className="input" placeholder="Search fonts" aria-label="Search fonts" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <div className="font-list" role="listbox" aria-label="Fonts">
            {FONT_GROUPS.map((g) => {
              const list = bundled.filter((f) => f.group === g);
              if (!list.length) return null;
              return (
                <div key={g} role="group" aria-label={g}>
                  <div className="font-group">{g}</div>
                  {list.map((f) => (
                    <button key={f.family} role="option" aria-selected={f.family === family} className={`font-option ${f.family === family ? 'active' : ''}`} style={{ fontFamily: fontStack(f.family) }} onClick={() => pick(f.family, 'bundled')}>
                      {f.label}
                    </button>
                  ))}
                </div>
              );
            })}
            <div role="group" aria-label="On this computer">
              <div className="font-group">On this computer</div>
              {local.status === 'unsupported' && <p className="small muted font-note">Fonts installed on your computer can be used in Chrome or Edge on a Mac or PC.</p>}
              {(local.status === 'idle' || local.status === 'denied') && (
                <div className="font-note col" style={{ gap: 4 }}>
                  <button className="btn sm" onClick={() => void askForLocalFonts()}>
                    Use fonts on this computer
                  </button>
                  <span className="small muted">
                    {local.status === 'denied'
                      ? 'Chrome did not allow it. Click the icon at the left of the address bar, allow Fonts, then try again.'
                      : 'Chrome asks once. The fonts stay on your computer; they are read only to show and print your text.'}
                  </span>
                </div>
              )}
              {local.status === 'asking' && <p className="small muted font-note">Waiting for Chrome...</p>}
              {local.status === 'ready' && (
                <>
                  {localMatches.slice(0, LOCAL_LIMIT).map((f) => (
                    <button key={f} role="option" aria-selected={isLocal && f === family} className={`font-option ${isLocal && f === family ? 'active' : ''}`} onClick={() => pick(f, 'local')}>
                      {f}
                    </button>
                  ))}
                  {localMatches.length > LOCAL_LIMIT && <p className="small muted font-note">{localMatches.length - LOCAL_LIMIT} more: type to search.</p>}
                  {!localMatches.length && <p className="small muted font-note">{q ? 'No font on this computer matches.' : 'No fonts found.'}</p>}
                </>
              )}
            </div>
            {!bundled.length && local.status !== 'ready' && <p className="small muted font-note">No bundled font matches "{query}".</p>}
          </div>
        </div>
      )}
    </div>
  );
}
