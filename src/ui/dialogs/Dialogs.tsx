import { useUI } from '../../store/uiStore';
import { ImportDialog } from './ImportDialog';
import { LinksDialog } from './LinksDialog';
import { FormatDialog } from './FormatDialog';
import { ShortcutsDialog } from './ShortcutsDialog';
import { SaveLayoutDialog } from './SaveLayoutDialog';
import { PreflightDialog } from './PreflightDialog';
import { ExportDialog } from './ExportDialog';
import { AutofillDialog } from './AutofillDialog';
import { ProductionDialog } from './ProductionDialog';
import { PaletteDialog } from './PaletteDialog';
import { DuplicatesDialog } from './DuplicatesDialog';
import { FolderBrowser } from './FolderBrowser';

export function Dialogs() {
  const dialog = useUI((s) => s.dialog);
  const close = () => useUI.getState().openDialog(null);
  switch (dialog) {
    case 'import':
      return <ImportDialog onClose={close} />;
    case 'links':
      return <LinksDialog onClose={close} />;
    case 'format':
      return <FormatDialog onClose={close} />;
    case 'shortcuts':
      return <ShortcutsDialog onClose={close} />;
    case 'saveLayout':
      return <SaveLayoutDialog onClose={close} />;
    case 'preflight':
      return <PreflightDialog onClose={close} onExport={() => useUI.getState().openDialog('export')} />;
    case 'export':
      return <ExportDialog onClose={close} />;
    case 'autofill':
      return <AutofillDialog onClose={close} />;
    case 'production':
      return <ProductionDialog onClose={close} />;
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
