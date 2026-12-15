import { BookOpenCheck, Ruler } from 'lucide-react';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import { describeFormat } from '../../model/formats';
import { technique } from '../../model/techniques';
import { navigate } from '../App';
import { stepPath } from '../project/steps';

/** Step 2: the page shape, its size and how the book is made. */
export function BookStep() {
  const project = useProjectStore((s) => s.project)!;
  const openDialog = useUI((s) => s.openDialog);
  const tech = technique(project.production.techniqueId);
  return (
    <div className="step-page">
      <div className="step-page-inner">
        <h2>Your book</h2>
        <div className="step-cards">
          <section className="step-card">
            <Ruler size={20} className="faint" />
            <div className="grow">
              <h3>Page shape and size</h3>
              <p className="muted">{describeFormat(project.format)}</p>
            </div>
            <button className="btn" onClick={() => openDialog('format')}>
              Change
            </button>
          </section>
          <section className="step-card">
            <BookOpenCheck size={20} className="faint" />
            <div className="grow">
              <h3>How it is made</h3>
              <p className="muted">{tech.name}</p>
            </div>
            <button className="btn" onClick={() => openDialog('production')}>
              Change
            </button>
          </section>
        </div>
        <div className="step-next">
          <button className="btn primary" onClick={() => navigate(stepPath(project.id, 'layout'))}>
            Next: lay out the pages
          </button>
        </div>
      </div>
    </div>
  );
}
