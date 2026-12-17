import { Box, Button } from "@/ui";

type BoardToolbarProps = {
  count: number;
  selected: number;
  editable: boolean;
  dirty: boolean;
  saving: boolean;
  onSelectAll: () => void;
  onClear: () => void;
  onMoveToStart: () => void;
  onMoveToEnd: () => void;
  onDelete: () => void;
  onReplace: () => void;
  onAdd: () => void;
  onDiscard: () => void;
  onSave: () => void;
};

/** Selection actions on the left; add, replace, or save and discard on the right. */
export function BoardToolbar(props: BoardToolbarProps) {
  const { count, selected, editable, dirty, saving } = props;

  return (
    <Box padding="none" className="sticky top-0 z-5 flex flex-wrap items-center gap-2 px-3 py-2.5">
      <span className="mr-1 text-sm text-muted">
        {count} pages{selected > 0 && <b className="text-accent"> · {selected} selected</b>}
      </span>

      {editable && (
        <>
          <Button size="sm" variant="ghost" onClick={props.onSelectAll}>
            Select all
          </Button>
          {selected > 0 && (
            <>
              <Button size="sm" variant="ghost" onClick={props.onClear}>
                Clear
              </Button>
              <span className="h-5 w-px bg-line" />
              <Button size="sm" onClick={props.onMoveToStart} title="Move the selected pages to the start">
                ⇤ To start
              </Button>
              <Button size="sm" onClick={props.onMoveToEnd} title="Move the selected pages to the end">
                To end ⇥
              </Button>
              <Button size="sm" variant="danger" onClick={props.onDelete} disabled={selected >= count} title="Delete (Del)">
                Delete {selected}
              </Button>
            </>
          )}
        </>
      )}

      <span className="flex-1" />

      {editable && !dirty && (
        <>
          <Button size="sm" onClick={props.onReplace}>
            Replace PDF
          </Button>
          <Button size="sm" variant="primary" onClick={props.onAdd}>
            + Add pages
          </Button>
        </>
      )}
      {dirty && (
        <>
          <span className="text-[12.5px] font-semibold text-warn">Unsaved changes</span>
          <Button size="sm" onClick={props.onDiscard} disabled={saving}>
            Discard
          </Button>
          <Button size="sm" variant="primary" disabled={saving} onClick={props.onSave}>
            {saving ? "Saving…" : "Save changes"}
          </Button>
        </>
      )}
    </Box>
  );
}
