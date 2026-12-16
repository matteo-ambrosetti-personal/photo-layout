import { useState } from 'react';
import { BookOpen } from 'lucide-react';
import { Dialog } from '../components/common';
import { makeFormat, presetById } from '../../model/formats';
import { createProject, reflowProject } from '../../model/ops';
import { db } from '../../db/db';
import { navigate } from '../App';

/**
 * A new album only needs a name: photos, size and how it is made are the next steps.
 * It starts as a 30 × 30 cm lab book with 20 pages, which the Book step replaces.
 */
export function NewProjectDialog({ onClose }: { onClose(): void }) {
  const [name, setName] = useState('My album');

  const create = async () => {
    const p = createProject(name.trim() || 'Untitled album', makeFormat(presetById('sq-30')!, 'spreads'), 10);
    reflowProject(p);
    await db.projects.put({ id: p.id, name: p.name, updatedAt: p.updatedAt, data: p, coverPhotoId: null });
    navigate(`/p/${p.id}/photos`);
  };

  return (
    <Dialog
      title="New album"
      icon={<BookOpen size={18} />}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" onClick={create}>
            Create album
          </button>
        </>
      }
    >
      <label className="field">
        Name
        <input className="input" value={name} autoFocus onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && create()} />
      </label>
      <ol className="new-steps muted small">
        <li>
          <strong>Photos</strong>: add your photos and pick the ones for the book.
        </li>
        <li>
          <strong>Book</strong>: choose the page shape and size, and how the book is made.
        </li>
        <li>
          <strong>Layout</strong>: arrange the photos on the pages.
        </li>
        <li>
          <strong>Print & make</strong>: check, export the files, and follow the steps.
        </li>
      </ol>
    </Dialog>
  );
}
