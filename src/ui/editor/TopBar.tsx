import { ArrowLeft, BookOpenCheck, FileOutput, HelpCircle, Link2, ListChecks, Redo2, Ruler, Undo2 } from 'lucide-react';
import { technique } from '../../model/techniques';
import { useProjectStore } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import { describeFormat } from '../../model/formats';
import { navigate } from '../App';
import { useMemo } from 'react';

export function TopBar() {
  const project = useProjectStore((s) => s.project)!;
  const canUndo = useProjectStore((s) => s.past.length > 0);
  const canRedo = useProjectStore((s) => s.future.length > 0);
  const saving = useProjectStore((s) => s.saving);
  const linkStatus = useProjectStore((s) => s.linkStatus);
  const photos = useProjectStore((s) => s.photos);
  const openDialog = useUI((s) => s.openDialog);
  const { undo, redo, update } = useProjectStore.getState();

  const linkSummary = useMemo(() => {
    const vals = Object.keys(photos).map((id) => linkStatus[id] ?? 'unknown');
    const bad = vals.filter((v) => v === 'missing' || v === 'modified' || v === 'unlinked').length;
    const offline = vals.filter((v) => v === 'offline' || v === 'no-permission').length;
    const unknown = vals.filter((v) => v === 'unknown').length;
    if (!vals.length) return { tone: 'idle', text: 'No photos' };
    if (bad) return { tone: 'danger', text: `${bad} need attention` };
    if (offline) return { tone: 'warn', text: 'Drive not connected' };
    if (unknown) return { tone: 'idle', text: 'Not checked' };
    return { tone: 'ok', text: 'All linked' };
  }, [photos, linkStatus]);

  return (
    <div className="topbar">
      <button className="btn icon ghost" title="All albums" aria-label="All albums" onClick={() => navigate('/')}>
        <ArrowLeft size={17} />
      </button>
      <input className="title" value={project.name} aria-label="Album name" onChange={(e) => update((d) => void (d.name = e.target.value), { history: false })} />
      <button className="btn sm ghost" title="Album format and print settings" onClick={() => openDialog('format')}>
        <Ruler size={14} /> <span className="ellipsis" style={{ maxWidth: 220 }}>{describeFormat(project.format)}</span>
      </button>
      <button className="btn sm ghost" title="How the book is printed and bound" onClick={() => openDialog('production')}>
        <BookOpenCheck size={14} /> <span className="ellipsis" style={{ maxWidth: 200 }}>{technique(project.production.techniqueId).name}</span>
      </button>
      <span className="faint small" style={{ minWidth: 50 }}>{saving ? 'Saving...' : 'Saved'}</span>
      <div className="spacer" />
      <button className="btn icon ghost" title="Undo (Cmd+Z)" aria-label="Undo" disabled={!canUndo} onClick={undo}>
        <Undo2 size={16} />
      </button>
      <button className="btn icon ghost" title="Redo (Shift+Cmd+Z)" aria-label="Redo" disabled={!canRedo} onClick={redo}>
        <Redo2 size={16} />
      </button>
      <button className="btn sm" title="High-res links" onClick={() => openDialog('links')}>
        <span className={`dot ${linkSummary.tone}`} />
        <Link2 size={14} /> <span className="hide-sm">{linkSummary.text}</span>
      </button>
      <button className="btn sm" title="Check the album before printing" onClick={() => openDialog('preflight')}>
        <ListChecks size={14} /> Preflight
      </button>
      <button className="btn sm primary" onClick={() => openDialog('export')}>
        <FileOutput size={14} /> Export
      </button>
      <button className="btn icon ghost" title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts" onClick={() => openDialog('shortcuts')}>
        <HelpCircle size={16} />
      </button>
    </div>
  );
}
