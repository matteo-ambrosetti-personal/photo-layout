import { Seg } from '../components/common';
import type { Production } from '../../model/types';

export function CmykPanel({ draft, set }: { draft: Production; set(p: Partial<Production>): void }) {
  return (
    <div className="col" style={{ gap: 10 }}>
      <div className="field" role="group" aria-label="Colour mode">
        Colour of the print files
        <Seg
          value={draft.colour.mode}
          onChange={(mode) => set({ colour: { ...draft.colour, mode } })}
          options={[
            { value: 'rgb', label: 'RGB (sRGB, PDF/X-4)' },
            { value: 'cmyk', label: 'CMYK (printer profile)' },
          ]}
        />
      </div>
      <span className="small muted">Most digital print shops and photo printers accept RGB with an embedded profile. Use CMYK when the printer asks for it.</span>
    </div>
  );
}
