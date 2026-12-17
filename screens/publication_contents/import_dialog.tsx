import { Modal } from "@/components/modal";
import type { TocEntry } from "@/types/overlay";
import { Button } from "@/ui";

type ImportDialogProps = { found: TocEntry[] | null; current: number; onAppend: () => void; onReplace: () => void; onClose: () => void };

/** PDF bookmarks were found while there are entries already: add them, or replace? */
export function ImportDialog({ found, current, onAppend, onReplace, onClose }: ImportDialogProps) {
  return (
    <Modal
      open={found != null}
      title="Replace the contents?"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onAppend}>Add to the end</Button>
          <Button variant="primary" onClick={onReplace}>
            Replace
          </Button>
        </>
      }
    >
      <p className="text-sm text-muted">
        The PDF has {found?.length ?? 0} bookmarks. Replace your {current} entries with them, or add them to the end? Nothing is saved until you click Save contents.
      </p>
    </Modal>
  );
}
