import { FormError } from "@/components/form_error";
import { Modal } from "@/components/modal";
import { Button } from "@/ui";

type DeletePagesDialogProps = { open: boolean; pageNumbers: (number | undefined)[]; saving: boolean; error: unknown; onSave: () => void; onClose: () => void };

/** Saving an order that drops pages asks first: their hotspots go with them. */
export function DeletePagesDialog({ open, pageNumbers, saving, error, onSave, onClose }: DeletePagesDialogProps) {
  const count = pageNumbers.length;

  return (
    <Modal
      open={open}
      title={`Delete ${count} page${count === 1 ? "" : "s"}?`}
      onClose={() => !saving && onClose()}
      footer={
        <>
          <Button onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="danger" onClick={onSave} disabled={saving}>
            {saving ? "Saving…" : "Delete and save"}
          </Button>
        </>
      }
    >
      <FormError error={error} />
      <p className="text-sm text-muted">
        Pages {pageNumbers.join(", ")} and their hotspots are removed from the draft. Page jumps and contents entries that pointed to them move to the nearest remaining page. Readers keep the
        published version until you publish again.
      </p>
    </Modal>
  );
}
