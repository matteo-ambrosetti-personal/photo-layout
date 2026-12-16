import { useEffect, useState } from 'react';
import { useProjectStore, flushSave } from '../../store/projectStore';
import { useUI } from '../../store/uiStore';
import { clearPhotoUrls } from '../components/common';
import { navigate } from '../App';
import { Dialogs } from '../dialogs/Dialogs';
import { checkLinks } from '../../files/linker';
import { photoUsage } from '../../model/ops';
import { TopBar } from '../editor/TopBar';
import { LayoutStep } from '../editor/LayoutStep';
import { PhotosStep } from '../photos/PhotosStep';
import { BookStep } from '../book/BookStep';
import { PrintStep } from '../print/PrintStep';
import type { Step } from './steps';

/**
 * An open album: loads it once, then shows one of the four steps.
 * Without a step in the address, an album with no photos opens on Photos, any other on Layout.
 */
export function ProjectView({ projectId, step }: { projectId: string; step: Step | null }) {
  const project = useProjectStore((s) => s.project);
  const hasPhotos = useProjectStore((s) => Object.keys(s.photos).length > 0);
  const load = useProjectStore((s) => s.load);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let live = true;
    useUI.getState().reset();
    load(projectId).then(async (ok) => {
      if (!live) return;
      if (!ok) setMissing(true);
      else {
        // Quietly check links (no permission prompt) so badges show the drive state.
        const photos = Object.values(useProjectStore.getState().photos);
        if (photos.length) useProjectStore.getState().setLinkStatus(await checkLinks(photos, false));
      }
    });
    return () => {
      live = false;
      void flushSave();
      useProjectStore.getState().close();
      clearPhotoUrls();
    };
  }, [projectId, load]);

  // A photo placed on a page is in the book: keep it picked even after it is taken off the page.
  const photos = useProjectStore((s) => s.photos);
  useEffect(() => {
    if (!project) return;
    const ids = [...photoUsage(project).keys()].filter((id) => photos[id] && !photos[id].picked);
    if (ids.length) void useProjectStore.getState().updatePhotos(ids, { picked: true });
  }, [project, photos]);

  // A dialog opened in one step should not follow the user into the next.
  useEffect(() => {
    useUI.getState().openDialog(null);
  }, [step]);

  if (missing)
    return (
      <div className="empty-state" style={{ margin: 40 }}>
        <h2>Album not found</h2>
        <button className="btn" onClick={() => navigate('/')}>
          Back to albums
        </button>
      </div>
    );
  if (!project || project.id !== projectId) return <div className="muted" style={{ padding: 40 }}>Opening album...</div>;

  const current: Step = step ?? (hasPhotos ? 'layout' : 'photos');
  return (
    <div className="project" data-step={current}>
      <TopBar step={current} />
      <div className="project-body">
        {current === 'photos' ? <PhotosStep /> : current === 'book' ? <BookStep /> : current === 'layout' ? <LayoutStep /> : <PrintStep />}
      </div>
      <Dialogs />
    </div>
  );
}
