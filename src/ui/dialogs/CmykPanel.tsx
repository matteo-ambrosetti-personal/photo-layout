import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Trash2, Upload } from 'lucide-react';
import { Seg } from '../components/common';
import type { Production } from '../../model/types';
import { addProfile, listProfiles } from '../../export/cmyk/profiles';
import { db, type ProfileRow } from '../../db/db';
import { useUI } from '../../store/uiStore';

export function CmykPanel({ draft, set }: { draft: Production; set(p: Partial<Production>): void }) {
  const [profiles, setProfiles] = useState<ProfileRow[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const notify = useUI((s) => s.notify);
  const c = draft.colour;
  const refresh = () => listProfiles().then(setProfiles);
  useEffect(() => {
    void refresh();
  }, []);

  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="field" role="group" aria-label="Colour mode">
        Colour of the print files
        <Seg
          value={c.mode}
          onChange={(mode) => set({ colour: { ...c, mode } })}
          options={[
            { value: 'rgb', label: 'RGB (sRGB, PDF/X-4)' },
            { value: 'cmyk', label: 'CMYK (printer profile)' },
          ]}
        />
      </div>
      {c.mode === 'rgb' ? (
        <span className="small muted">Most digital print shops, photo labs and inkjet printers want RGB with an embedded profile: they convert to their inks themselves. Use CMYK only when the printer asks for it.</span>
      ) : (
        <>
          <span className="small muted">PDF exports (printed sheets, pages, spreads) are converted to CMYK with the profile below. JPEG exports stay RGB. Ask the print shop for their ICC profile; if they only say "FOGRA39", download "ISO Coated v2 (ECI)" from the ECI website.</span>
          <a className="small muted" href="https://www.eci.org/en/downloads" target="_blank" rel="noreferrer">
            ECI profile downloads <ExternalLink size={11} />
          </a>
          <div className="col" style={{ gap: 6 }}>
            <span className="small">Printer profile</span>
            {profiles.length === 0 && <span className="small" style={{ color: 'var(--warn)' }}>No CMYK profile loaded yet.</span>}
            {profiles.map((p) => (
              <label key={p.id} className="row card" style={{ padding: '6px 10px' }}>
                <input type="radio" name="profile" checked={c.profileId === p.id} onChange={() => set({ colour: { ...c, profileId: p.id } })} />
                <span className="grow">{p.name}</span>
                <span className="faint small">{Math.round(p.bytes.length / 1024)} KB</span>
                <button
                  className="btn icon sm ghost danger"
                  aria-label={`Remove ${p.name}`}
                  onClick={async (e) => {
                    e.preventDefault();
                    await db.profiles.delete(p.id);
                    if (c.profileId === p.id) set({ colour: { ...c, profileId: null } });
                    void refresh();
                  }}
                >
                  <Trash2 size={13} />
                </button>
              </label>
            ))}
            <input
              ref={input}
              type="file"
              accept=".icc,.icm"
              hidden
              aria-label="CMYK profile file"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                try {
                  const row = await addProfile(f);
                  set({ colour: { ...c, profileId: row.id } });
                  await refresh();
                  notify(`Profile "${row.name}" added.`, 'success');
                } catch (err) {
                  notify(err instanceof Error ? err.message : String(err), 'error');
                }
                e.target.value = '';
              }}
            />
            <button className="btn sm" onClick={() => input.current?.click()}>
              <Upload size={13} /> Load a CMYK profile (.icc)
            </button>
          </div>
          <div className="row wrap" style={{ gap: 16 }}>
            <div className="field" role="group" aria-label="Rendering intent">
              Rendering intent
              <Seg
                value={c.intent}
                onChange={(intent) => set({ colour: { ...c, intent } })}
                options={[
                  { value: 'relative', label: 'Relative colorimetric + BPC', title: 'Keeps in-gamut colours accurate' },
                  { value: 'perceptual', label: 'Perceptual', title: 'Compresses saturated colours smoothly' },
                ]}
              />
            </div>
            <div className="field" role="group" aria-label="PDF standard">
              PDF standard
              <Seg
                value={c.pdfx}
                onChange={(pdfx) => set({ colour: { ...c, pdfx } })}
                options={[
                  { value: 'x4', label: 'PDF/X-4' },
                  { value: 'x1a', label: 'PDF/X-1a' },
                ]}
              />
            </div>
          </div>
          <span className="faint small">Turn on "CMYK proof" in the editor toolbar to preview the conversion on screen.</span>
        </>
      )}
    </div>
  );
}
