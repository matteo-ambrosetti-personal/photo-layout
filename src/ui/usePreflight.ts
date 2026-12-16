import { useEffect, useMemo } from 'react';
import { preflight } from '../export/preflight';
import { useProjectStore } from '../store/projectStore';
import { fontAvailable, restoreLocalFonts, useLocalFonts } from './localFonts';

/** The album's preflight issues, checked again when links or the fonts on this computer change. */
export function usePreflight() {
  const project = useProjectStore((s) => s.project)!;
  const photos = useProjectStore((s) => s.photos);
  const linkStatus = useProjectStore((s) => s.linkStatus);
  const fonts = useLocalFonts((s) => s.status);
  useEffect(() => {
    void restoreLocalFonts();
  }, []);
  return useMemo(() => preflight(project, photos, linkStatus, { fontAvailable }), [project, photos, linkStatus, fonts]); // eslint-disable-line react-hooks/exhaustive-deps
}
