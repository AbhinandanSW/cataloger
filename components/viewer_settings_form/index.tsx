"use client";

import { useState, type ReactNode } from "react";
import { FormError } from "@/components/form_error";
import {
  DEFAULT_SIDEBAR,
  PAGE_EFFECT_LABELS,
  PAGE_EFFECTS,
  PAGE_NUMBER_LABELS,
  PAGE_NUMBER_STYLES,
  SIDEBAR_ITEMS,
  resolveSidebar,
  viewerSettingsSchema,
  type PageEffect,
  type PageNumberStyle,
  type ViewerSettings,
} from "@/types/settings";
import { Box, Button, Segmented, Select, SwitchField, TextField, Textarea } from "@/ui";
import { AccentPicker, isHexColour } from "./accent_picker";
import { ReaderPreview } from "./preview";
import { SidebarItems, type SidebarItem } from "./sidebar_items";

const DEFAULT_ACCENT = "#15803d";

/** What the form shows, and readers get, for settings that were never saved. */
export const FORM_DEFAULTS = {
  theme: { accentColor: DEFAULT_ACCENT },
  defaultView: "double",
  pageEffect: "slide",
  pageNumbers: "bar",
  currency: "EUR",
  googleAnalyticsId: "",
  orders: true,
} satisfies ViewerSettings;

const CURRENCIES = [
  { value: "EUR", label: "EUR · Euro" },
  { value: "USD", label: "USD · US dollar" },
  { value: "GBP", label: "GBP · Pound" },
  { value: "INR", label: "INR · Rupee" },
];

/** Shown items in the order readers see them (including ones added later), then the hidden ones. */
function initialItems(settings: ViewerSettings): SidebarItem[] {
  const saved = settings.sidebar ?? DEFAULT_SIDEBAR;
  const shown = resolveSidebar(settings);
  const hidden = [...saved.map((item) => item.key), ...SIDEBAR_ITEMS].filter((key, index, all) => !shown.includes(key) && all.indexOf(key) === index);
  return [...shown.map((key) => ({ key, enabled: true })), ...hidden.map((key) => ({ key, enabled: false }))];
}

/** The settings as JSON, without custom code (that has its own tab). */
function editableJson(settings: ViewerSettings) {
  const { codeInjection: _custom_code, ...rest } = settings;
  void _custom_code;
  return JSON.stringify(rest, null, 2);
}

type ViewerSettingsFormProps = {
  settings: ViewerSettings;
  canEdit: boolean;
  /** "merge" changes only the keys sent; "replace" stores exactly what is sent. */
  onSave: (settings: ViewerSettings, mode: "merge" | "replace") => Promise<unknown>;
  pending: boolean;
  error: unknown;
  title?: string;
  description?: string;
  /** Offer the JSON mode (workspace settings only). */
  allowJson?: boolean;
  /** Extra controls next to Save. */
  actions?: ReactNode;
};

/** Reader settings (sidebar, colour, page view, effects, page numbers …) for a workspace or one publication. */
export function ViewerSettingsForm({
  settings,
  canEdit,
  onSave,
  pending,
  error,
  title = "Viewer",
  description = "How readers see every publication in this workspace.",
  allowJson = true,
  actions,
}: ViewerSettingsFormProps) {
  const [mode, set_mode] = useState<"form" | "json">("form");
  const [items, set_items] = useState(() => initialItems(settings));
  const [accent, set_accent] = useState(settings.theme?.accentColor ?? DEFAULT_ACCENT);
  const [default_view, set_default_view] = useState<"double" | "single">(settings.defaultView ?? FORM_DEFAULTS.defaultView);
  const [page_effect, set_page_effect] = useState<PageEffect>(settings.pageEffect ?? FORM_DEFAULTS.pageEffect);
  const [page_numbers, set_page_numbers] = useState<PageNumberStyle>(settings.pageNumbers ?? FORM_DEFAULTS.pageNumbers);
  const [currency, set_currency] = useState(settings.currency ?? FORM_DEFAULTS.currency);
  const [orders, set_orders] = useState(settings.orders ?? FORM_DEFAULTS.orders);
  const [analytics_id, set_analytics_id] = useState(settings.googleAnalyticsId ?? "");
  const [json, set_json] = useState(() => editableJson(settings));
  const [json_error, set_json_error] = useState<string | null>(null);
  const [saved, set_saved] = useState(false);

  const accent_valid = isHexColour(accent);
  const analytics_id_valid = analytics_id === "" || /^G-[A-Z0-9]{4,16}$/.test(analytics_id);

  /** Wraps a setter so any change hides the "Saved" message. */
  const changed =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      set_saved(false);
    };

  const save_form = async () => {
    await onSave(
      {
        sidebar: items,
        theme: { ...settings.theme, accentColor: accent },
        defaultView: default_view,
        pageEffect: page_effect,
        pageNumbers: page_numbers,
        currency,
        googleAnalyticsId: analytics_id,
        orders,
      },
      "merge",
    );
    set_saved(true);
  };

  const save_json = async () => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch (err) {
      set_json_error(err instanceof Error ? err.message : "Invalid JSON");
      return;
    }

    const result = viewerSettingsSchema.safeParse(parsed);
    if (!result.success) {
      const issue = result.error.issues[0];
      set_json_error(`${issue.path.join(".") || "settings"}: ${issue.message}`);
      return;
    }

    set_json_error(null);
    // Everything is replaced except custom code, which keeps its saved value.
    await onSave({ ...result.data, codeInjection: settings.codeInjection }, "replace");
    set_saved(true);
  };

  const switch_mode = (next: "form" | "json") => {
    if (next === "json") {
      set_json(editableJson(settings));
      set_json_error(null);
    }
    set_mode(next);
  };

  const form_invalid = mode === "form" && (!accent_valid || !analytics_id_valid);

  return (
    <Box as="section" aria-label={title} className="flex flex-col gap-[18px] px-6 py-[22px]">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="mb-1 text-lg">{title}</h2>
          <p className="text-sm text-muted">{description}</p>
        </div>
        {allowJson && (
          <Segmented
            label="Edit mode"
            size="sm"
            value={mode}
            onChange={switch_mode}
            options={[
              { value: "form", label: "Form" },
              { value: "json", label: "JSON" },
            ]}
          />
        )}
      </div>

      <FormError error={error} />

      {mode === "form" ? (
        <div className="@container">
          <div className="grid grid-cols-[minmax(0,1fr)_280px] items-start gap-7 @max-[760px]:grid-cols-1">
            <fieldset disabled={!canEdit} className="m-0 flex min-w-0 flex-col gap-[22px] border-0 p-0">
              <div className="flex flex-col gap-2">
                <h3 className="text-base font-semibold">Sidebar</h3>
                <p className="text-sm text-muted">Turn items on or off and set their order. Readers see them top to bottom.</p>
                <SidebarItems items={items} disabled={!canEdit} onChange={changed(set_items)} />
              </div>

              <div className="flex flex-col gap-2">
                <h3 className="text-base font-semibold">Brand colour</h3>
                <AccentPicker value={accent} disabled={!canEdit} onChange={changed(set_accent)} />
              </div>

              <div className="grid grid-cols-1 gap-3 min-[901px]:grid-cols-2">
                <Select
                  label="Default page view"
                  value={default_view}
                  disabled={!canEdit}
                  onChange={changed(set_default_view)}
                  options={[
                    { value: "double", label: "Two pages", description: "Spreads on desktop, one page on phones" },
                    { value: "single", label: "One page", description: "Always one page at a time" },
                  ]}
                />
                <Select label="Currency" value={currency} disabled={!canEdit} onChange={changed(set_currency)} options={CURRENCIES} />
                <Select
                  label="Page turn effect"
                  value={page_effect}
                  disabled={!canEdit}
                  onChange={changed(set_page_effect)}
                  options={PAGE_EFFECTS.map((effect) => ({ value: effect, label: PAGE_EFFECT_LABELS[effect].label, description: PAGE_EFFECT_LABELS[effect].help }))}
                />
                <Select
                  label="Page numbers"
                  value={page_numbers}
                  disabled={!canEdit}
                  onChange={changed(set_page_numbers)}
                  options={PAGE_NUMBER_STYLES.map((style) => ({ value: style, label: PAGE_NUMBER_LABELS[style].label, description: PAGE_NUMBER_LABELS[style].help }))}
                />
              </div>

              <div className="flex flex-col gap-2">
                <h3 className="text-base font-semibold">Shopping</h3>
                <SwitchField
                  label="Online orders"
                  description="Readers can place orders from the cart after confirming their email with a code. Orders appear under Sales."
                  checked={orders}
                  disabled={!canEdit}
                  onChange={changed(set_orders)}
                />
              </div>

              <TextField
                label="Google Analytics 4"
                placeholder="G-AB12CD34EF"
                value={analytics_id}
                disabled={!canEdit}
                onChange={(event) => changed(set_analytics_id)(event.target.value.trim().toUpperCase())}
                error={analytics_id_valid ? undefined : "Use a measurement ID like G-AB12CD34EF (GA4 > Admin > Data streams)"}
                hint="Optional. Readers' page views and clicks also go to your GA4 property, as flipbook_* events. Your site's cookie notice should mention it."
              />
            </fieldset>

            <ReaderPreview
              accent={accent_valid ? accent : DEFAULT_ACCENT}
              items={items}
              defaultView={default_view}
              pageEffect={page_effect}
              pageNumbers={page_numbers}
            />
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          <p className="text-sm text-muted">
            The workspace&apos;s viewer settings as JSON. Keys: <code>sidebar</code>, <code>theme</code>, <code>defaultView</code>, <code>currency</code>,{" "}
            <code>language</code>, <code>utm</code>… Custom code is edited in its own tab.
          </p>
          <Textarea
            value={json}
            rows={18}
            spellCheck={false}
            readOnly={!canEdit}
            aria-label="Viewer settings JSON"
            onChange={(event) => {
              set_json(event.target.value);
              set_json_error(null);
              set_saved(false);
            }}
            className="rounded-lg border-line-strong bg-code px-4 py-3.5 font-mono text-sm leading-relaxed text-code-ink [tab-size:2] focus:bg-code"
          />
          {json_error && <p className="text-[12.5px] text-bad">{json_error}</p>}
        </div>
      )}

      {canEdit && (
        <div className="flex items-center gap-3 border-t border-line pt-4">
          <Button variant="primary" disabled={pending || form_invalid} onClick={() => (mode === "form" ? save_form() : save_json()).catch(() => {})}>
            {pending ? "Saving…" : "Save viewer settings"}
          </Button>
          {actions}
          {saved && <span className="text-sm font-semibold text-ok">Saved. Readers see the change on their next visit.</span>}
        </div>
      )}
    </Box>
  );
}
