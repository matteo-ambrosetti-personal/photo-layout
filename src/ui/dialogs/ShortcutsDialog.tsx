import { Keyboard } from 'lucide-react';
import { Dialog } from '../components/common';
import { SHORTCUTS } from '../editor/shortcuts';

export function ShortcutsDialog({ onClose }: { onClose(): void }) {
  return (
    <Dialog title="Keyboard shortcuts and tips" icon={<Keyboard size={18} />} onClose={onClose}>
      <table className="plain">
        <tbody>
          {SHORTCUTS.map(([k, v]) => (
            <tr key={k}>
              <td style={{ width: 190 }}>
                <span className="kbd">{k}</span>
              </td>
              <td>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="col small muted">
        <span>Drag photos from the tray onto a frame. Drop several selected photos on a page and the layout adapts to the count.</span>
        <span>Drag a photo from one frame to another to swap them; drag it back to the tray to remove it.</span>
        <span>Drop photos onto a page thumbnail at the bottom to fill that page.</span>
        <span>Double-click a photo in the tray to put it in the selected frame.</span>
        <span>Drag page thumbnails to reorder pages.</span>
      </div>
    </Dialog>
  );
}
