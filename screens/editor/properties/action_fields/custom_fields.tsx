import { useState } from "react";
import type { HotspotAction } from "@/types/overlay";
import { TextAreaField, TextField } from "@/ui";

type CustomAction = Extract<HotspotAction, { type: "custom" }>;

/** Settings of a custom hotspot: the action key and a JSON object sent along with the event. */
export function CustomFields({ action, on_change }: { action: CustomAction; on_change: (patch: Partial<CustomAction>) => void }) {
  const [text, set_text] = useState(() => JSON.stringify(action.config, null, 2));
  const [error, set_error] = useState<string | null>(null);

  const handle_data = (value: string) => {
    set_text(value);
    try {
      const parsed = JSON.parse(value || "{}");
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error('Use an object, e.g. {"sku": "A1"}');
      set_error(null);
      on_change({ config: parsed });
    } catch (caught) {
      set_error(caught instanceof Error ? caught.message : "Invalid JSON");
    }
  };

  return (
    <>
      <TextField label="Action key" hint="Your website's script receives this, e.g. add_to_cart" value={action.key} onChange={(event) => on_change({ key: event.target.value.toLowerCase() })} />
      <TextAreaField
        label="Data (JSON)"
        rows={5}
        value={text}
        spellCheck={false}
        error={error ?? undefined}
        hint={`Sent with the event, e.g. {"sku": "MG-1100"}`}
        className="[&_textarea]:font-mono [&_textarea]:text-xs"
        onChange={(event) => handle_data(event.target.value)}
      />
    </>
  );
}
