import { Fragment, useMemo } from 'react';
import { Check, ChevronRight } from 'lucide-react';
import { useProjectStore } from '../../store/projectStore';
import { isPicked, photoUsage } from '../../model/ops';
import { bookPages } from '../../model/bookPages';
import { technique } from '../../model/techniques';
import { fmtMm } from '../../model/formats';
import { navigate } from '../App';
import { STEPS, stepPath, type Step } from './steps';

/** "1 Photos > 2 Book > 3 Layout > 4 Print & make", each with a one-line status. */
export function Stepper({ step }: { step: Step }) {
  const project = useProjectStore((s) => s.project)!;
  const photos = useProjectStore((s) => s.photos);
  const status = useMemo(() => {
    const used = photoUsage(project);
    const all = Object.values(photos);
    const picked = all.filter((p) => isPicked(p, used)).length;
    const pages = bookPages(project).pages.length;
    const f = project.format;
    return {
      photos: all.length ? `${picked} of ${all.length} picked` : 'Add your photos',
      book: `${fmtMm(f.widthMm / 10)} × ${fmtMm(f.heightMm / 10)} cm · ${technique(project.production.techniqueId).name}`,
      layout: `${pages} page${pages === 1 ? '' : 's'} · ${used.size} placed`,
      print: 'Check, export, assemble',
      done: { photos: picked > 0, book: true, layout: used.size > 0, print: false } as Record<Step, boolean>,
    };
  }, [project, photos]);

  return (
    <nav className="stepper" aria-label="Album steps">
      {STEPS.map((s, i) => {
        const active = s.id === step;
        return (
          <Fragment key={s.id}>
            {i > 0 && <ChevronRight size={14} className="faint sep" aria-hidden />}
            <button className={`step ${active ? 'active' : ''}`} aria-current={active ? 'step' : undefined} onClick={() => navigate(stepPath(project.id, s.id))} title={status[s.id]}>
              <span className="num" aria-hidden>
                {status.done[s.id] && !active ? <Check size={12} strokeWidth={3} /> : i + 1}
              </span>
              <span className="lbl">
                <b>{s.label}</b>
                <small className="ellipsis">{status[s.id]}</small>
              </span>
            </button>
          </Fragment>
        );
      })}
    </nav>
  );
}
