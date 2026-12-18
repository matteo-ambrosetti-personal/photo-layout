import { useUI } from '../../store/uiStore';
import { ImportDialog } from './ImportDialog';
import { LinksDialog } from './LinksDialog';
import { ShortcutsDialog } from './ShortcutsDialog';
import { SaveLayoutDialog } from './SaveLayoutDialog';
import { PreflightDialog } from './PreflightDialog';
import { ExportDialog } from './ExportDialog';
import { AutofillDialog } from './AutofillDialog';
import { PaletteDialog } from './PaletteDialog';
import { DuplicatesDialog } from './DuplicatesDialog';
import { FolderBrowser } from './FolderBrowser';

export function Dialogs() {
  const dialog = useUI((s) => s.dialog);
  const exportKind = useUI((s) => s.exportKind);
  const close = () => useUI.getState().openDialog(null);
  switch (dialog) {
    case 'import':
      return <ImportDialog onClose={close} />;
    case 'links':
      return <LinksDialog onClose={close} />;
    case 'shortcuts':
      return <ShortcutsDialog onClose={close} />;
    case 'saveLayout':
      return <SaveLayoutDialog onClose={close} />;
    case 'preflight':
      return <PreflightDialog onClose={close} exportKind={exportKind} />;
    case 'export':
      return <ExportDialog onClose={close} />;
    case 'autofill':
      return <AutofillDialog onClose={close} />;
    case 'palette':
      return <PaletteDialog onClose={close} />;
    case 'duplicates':
      return <DuplicatesDialog onClose={close} />;
    case 'folders':
      return <FolderBrowser onClose={close} />;
    default:
      return null;
  }
}
