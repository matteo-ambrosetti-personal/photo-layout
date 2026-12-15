import { BookOpen, FileOutput, ListChecks } from 'lucide-react';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import { technique } from '../../model/techniques';
import { navigate } from '../App';

/** Step 4: check the album, export the files and follow the steps to make it. */
export function PrintStep() {
  const project = useProjectStore((s) => s.project)!;
  const openDialog = useUI((s) => s.openDialog);
  const tech = technique(project.production.techniqueId);
  return (
    <div className="step-page">
      <div className="step-page-inner">
        <h2>Print and make</h2>
        <div className="step-cards">
          <section className="step-card">
            <ListChecks size={20} className="faint" />
            <div className="grow">
              <h3>1. Check the album</h3>
              <p className="muted">Resolution, links to the originals and empty frames.</p>
            </div>
            <button className="btn" onClick={() => openDialog('preflight')}>
              Preflight
            </button>
          </section>
          <section className="step-card">
            <FileOutput size={20} className="faint" />
            <div className="grow">
              <h3>2. Export the files</h3>
              <p className="muted">Print-ready PDF or JPEG files for a shop, a lab or your own printer.</p>
            </div>
            <button className="btn primary" onClick={() => openDialog('export')}>
              Export
            </button>
          </section>
          <section className="step-card">
            <BookOpen size={20} className="faint" />
            <div className="grow">
              <h3>3. Make it</h3>
              <p className="muted">Step by step: {tech.name}.</p>
            </div>
            <button className="btn" onClick={() => navigate(`/p/${project.id}/guide/${tech.id}`)}>
              Open the steps
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
