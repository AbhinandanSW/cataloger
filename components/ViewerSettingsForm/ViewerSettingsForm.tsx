"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/Button/Button";
import { RAIL_ICONS } from "@/components/FlipbookViewer/railIcons";
import { FormError } from "@/components/FormError/FormError";
import { Select } from "@/components/Select/Select";
import { TextField } from "@/components/TextField/TextField";
import { Switch } from "@/components/Switch/Switch";
import {
  DEFAULT_SIDEBAR,
  PAGE_EFFECT_LABELS,
  PAGE_EFFECTS,
  PAGE_NUMBER_LABELS,
  PAGE_NUMBER_STYLES,
  resolveSidebar,
  type PageEffect,
  type PageNumberStyle,
  SIDEBAR_ITEMS,
  SIDEBAR_LABELS,
  viewerSettingsSchema,
  type SidebarItemKey,
  type ViewerSettings,
} from "@/types/settings";
import styles from "./ViewerSettingsForm.module.css";

type Item = { key: SidebarItemKey; enabled: boolean };

function ItemIcon({ item }: { item: SidebarItemKey }) {
  const Icon = RAIL_ICONS[item];
  return <Icon strokeWidth={1.8} aria-hidden="true" />;
}

const SWATCHES = [
  "#15803d",
  "#0f766e",
  "#1d4ed8",
  "#7c3aed",
  "#be123c",
  "#c2410c",
  "#811459",
  "#111827",
];
const DEFAULT_ACCENT = "#15803d";

/** What the form shows (and readers get) for settings that were never saved. */
export const FORM_DEFAULTS = {
  theme: { accentColor: DEFAULT_ACCENT },
  defaultView: "double",
  pageEffect: "slide",
  pageNumbers: "bar",
  currency: "EUR",
  googleAnalyticsId: "",
  orders: true,
} satisfies ViewerSettings;

/**
 * The items as readers see them (resolveSidebar: shown items in order, including ones added
 * after the sidebar was saved), then the hidden ones.
 */
function initialItems(settings: ViewerSettings): Item[] {
  const saved = settings.sidebar ?? DEFAULT_SIDEBAR;
  const shown = resolveSidebar(settings);
  const hidden = [...saved.map((i) => i.key), ...SIDEBAR_ITEMS].filter(
    (k, i, all) => !shown.includes(k) && all.indexOf(k) === i,
  );
  return [
    ...shown.map((key) => ({ key, enabled: true })),
    ...hidden.map((key) => ({ key, enabled: false })),
  ];
}

/** JSON shown in the editor: everything except custom code (edited in its own tab). */
function editableJson(settings: ViewerSettings) {
  const { codeInjection: _code, ...rest } = settings;
  void _code;
  return JSON.stringify(rest, null, 2);
}

type Props = {
  settings: ViewerSettings;
  canEdit: boolean;
  /** Saves the settings: "merge" changes only the keys sent, "replace" stores exactly what is sent. */
  onSave: (
    settings: ViewerSettings,
    mode: "merge" | "replace",
  ) => Promise<unknown>;
  pending: boolean;
  error: unknown;
  title?: string;
  description?: string;
  /** The JSON tab (workspace settings only). */
  allowJson?: boolean;
  /** Extra controls next to the Save button. */
  actions?: ReactNode;
};

/** Viewer settings (sidebar, colours, page view, page effect, page numbers…) for a workspace or one publication. */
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
}: Props) {
  const [mode, setMode] = useState<"form" | "json">("form");
  const [items, setItems] = useState<Item[]>(() => initialItems(settings));
  const [accent, setAccent] = useState(
    settings.theme?.accentColor ?? DEFAULT_ACCENT,
  );
  const [defaultView, setDefaultView] = useState<"double" | "single">(
    settings.defaultView ?? FORM_DEFAULTS.defaultView,
  );
  const [pageEffect, setPageEffect] = useState<PageEffect>(
    settings.pageEffect ?? FORM_DEFAULTS.pageEffect,
  );
  const [pageNumbers, setPageNumbers] = useState<PageNumberStyle>(
    settings.pageNumbers ?? FORM_DEFAULTS.pageNumbers,
  );
  const [currency, setCurrency] = useState(
    settings.currency ?? FORM_DEFAULTS.currency,
  );
  const [orders, setOrders] = useState(settings.orders ?? FORM_DEFAULTS.orders);
  const [gaId, setGaId] = useState(settings.googleAnalyticsId ?? "");
  const gaValid = gaId === "" || /^G-[A-Z0-9]{4,16}$/.test(gaId);
  const [json, setJson] = useState(() => editableJson(settings));
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const accentValid = /^#[0-9a-fA-F]{6}$/.test(accent);
  const move = (i: number, d: -1 | 1) =>
    setItems((list) => {
      const next = [...list];
      [next[i], next[i + d]] = [next[i + d], next[i]];
      return next;
    });
  const touched = () => setSaved(false);

  async function saveForm() {
    await onSave(
      {
        sidebar: items,
        theme: { ...settings.theme, accentColor: accent },
        defaultView,
        pageEffect,
        pageNumbers,
        currency,
        googleAnalyticsId: gaId,
        orders,
      },
      "merge",
    );
    setSaved(true);
  }

  async function saveJson() {
    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : "Invalid JSON");
      return;
    }
    const result = viewerSettingsSchema.safeParse(parsed);
    if (!result.success) {
      const issue = result.error.issues[0];
      setJsonError(`${issue.path.join(".") || "settings"}: ${issue.message}`);
      return;
    }
    setJsonError(null);
    // Replace everything except the custom code, which keeps its saved value.
    await onSave(
      { ...result.data, codeInjection: settings.codeInjection },
      "replace",
    );
    setSaved(true);
  }

  const enabled = items.filter((i) => i.enabled);

  return (
    <section className={styles.card} aria-labelledby="viewer-h">
      <div className={styles.head}>
        <div>
          <h2 id="viewer-h">{title}</h2>
          <p className={styles.muted}>{description}</p>
        </div>
        {allowJson && (
          <div
            className={styles.modeSwitch}
            role="group"
            aria-label="Edit mode"
          >
            <button
              type="button"
              aria-pressed={mode === "form"}
              onClick={() => setMode("form")}
            >
              Form
            </button>
            <button
              type="button"
              aria-pressed={mode === "json"}
              onClick={() => {
                setJson(editableJson(settings));
                setJsonError(null);
                setMode("json");
              }}
            >
              JSON
            </button>
          </div>
        )}
      </div>

      <FormError error={error} />

      {mode === "form" ? (
        <div className={styles.layoutBox}>
          <div className={styles.layout}>
            <div className={styles.fields}>
              <fieldset className={styles.group} disabled={!canEdit}>
                <legend>Sidebar</legend>
                <p className={styles.muted}>
                  Turn items on or off and set their order. Readers see them top
                  to bottom.
                </p>
                <ol className={styles.items}>
                  {items.map((item, i) => (
                    <li
                      key={item.key}
                      className={
                        item.enabled
                          ? styles.item
                          : `${styles.item} ${styles.off}`
                      }
                    >
                      <ItemIcon item={item.key} />
                      <span className={styles.itemText}>
                        <b>{SIDEBAR_LABELS[item.key].label}</b>
                        <small>{SIDEBAR_LABELS[item.key].help}</small>
                      </span>
                      <span className={styles.order}>
                        <button
                          type="button"
                          aria-label={`Move ${item.key} up`}
                          disabled={i === 0}
                          onClick={() => (move(i, -1), touched())}
                        >
                          <ChevronUp
                            size={15}
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                        </button>
                        <button
                          type="button"
                          aria-label={`Move ${item.key} down`}
                          disabled={i === items.length - 1}
                          onClick={() => (move(i, 1), touched())}
                        >
                          <ChevronDown
                            size={15}
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                        </button>
                      </span>
                      <Switch
                        label={`Show ${SIDEBAR_LABELS[item.key].label}`}
                        checked={item.enabled}
                        disabled={!canEdit}
                        onChange={(v) => {
                          setItems((list) =>
                            list.map((x) =>
                              x.key === item.key ? { ...x, enabled: v } : x,
                            ),
                          );
                          touched();
                        }}
                      />
                    </li>
                  ))}
                </ol>
              </fieldset>

              <fieldset className={styles.group} disabled={!canEdit}>
                <legend>Brand colour</legend>
                <div className={styles.colorRow}>
                  {SWATCHES.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={
                        accent.toLowerCase() === c
                          ? `${styles.swatch} ${styles.swatchOn}`
                          : styles.swatch
                      }
                      style={{ background: c }}
                      aria-label={`Use ${c}`}
                      aria-pressed={accent.toLowerCase() === c}
                      onClick={() => (setAccent(c), touched())}
                    />
                  ))}
                  <label className={styles.hex}>
                    <span
                      className={styles.hexDot}
                      style={{
                        background: accentValid ? accent : "transparent",
                      }}
                    />
                    <input
                      value={accent}
                      maxLength={7}
                      aria-label="Hex colour"
                      aria-invalid={!accentValid}
                      onChange={(e) => (setAccent(e.target.value), touched())}
                    />
                  </label>
                </div>
                {!accentValid && (
                  <small className={styles.error}>
                    Use a hex colour like #15803d
                  </small>
                )}
              </fieldset>

              <div className={styles.twoCols}>
                <Select
                  label="Default page view"
                  value={defaultView}
                  disabled={!canEdit}
                  onChange={(v) => (setDefaultView(v), touched())}
                  options={[
                    {
                      value: "double",
                      label: "Two pages",
                      description: "Spreads on desktop, one page on phones",
                    },
                    {
                      value: "single",
                      label: "One page",
                      description: "Always one page at a time",
                    },
                  ]}
                />
                <Select
                  label="Currency"
                  value={currency}
                  disabled={!canEdit}
                  onChange={(v) => (setCurrency(v), touched())}
                  options={[
                    { value: "EUR", label: "EUR · Euro" },
                    { value: "USD", label: "USD · US dollar" },
                    { value: "GBP", label: "GBP · Pound" },
                    { value: "INR", label: "INR · Rupee" },
                  ]}
                />
              </div>

              <div className={styles.twoCols}>
                <Select
                  label="Page turn effect"
                  value={pageEffect}
                  disabled={!canEdit}
                  onChange={(v) => (setPageEffect(v), touched())}
                  options={PAGE_EFFECTS.map((v) => ({
                    value: v,
                    label: PAGE_EFFECT_LABELS[v].label,
                    description: PAGE_EFFECT_LABELS[v].help,
                  }))}
                />
                <Select
                  label="Page numbers"
                  value={pageNumbers}
                  disabled={!canEdit}
                  onChange={(v) => (setPageNumbers(v), touched())}
                  options={PAGE_NUMBER_STYLES.map((v) => ({
                    value: v,
                    label: PAGE_NUMBER_LABELS[v].label,
                    description: PAGE_NUMBER_LABELS[v].help,
                  }))}
                />
              </div>

              <fieldset className={styles.group} disabled={!canEdit}>
                <legend>Shopping</legend>
                <div className={styles.switchRow}>
                  <span>
                    <b>Online orders</b>
                    <small>
                      Readers can place orders from the cart after confirming
                      their email with a code. Orders appear under Sales.
                    </small>
                  </span>
                  <Switch
                    label="Online orders"
                    checked={orders}
                    disabled={!canEdit}
                    onChange={(v) => (setOrders(v), touched())}
                  />
                </div>
              </fieldset>

              <TextField
                label="Google Analytics 4"
                placeholder="G-AB12CD34EF"
                value={gaId}
                disabled={!canEdit}
                onChange={(e) => (
                  setGaId(e.target.value.trim().toUpperCase()),
                  touched()
                )}
                error={
                  gaValid
                    ? undefined
                    : "Use a measurement ID like G-AB12CD34EF (GA4 > Admin > Data streams)"
                }
                hint="Optional. Readers' page views and clicks also go to your GA4 property, as flipbook_* events. Your site's cookie notice should mention it."
              />
            </div>

            {/* Live preview of the reader's sidebar */}
            <div
              className={styles.preview}
              aria-label="Preview"
              style={{
                ["--pv-accent" as string]: accentValid
                  ? accent
                  : DEFAULT_ACCENT,
              }}
            >
              <div className={styles.pvTop}>
                <span className={styles.pvLogo} />
                <span className={styles.pvTitle} />
                {pageNumbers === "top" && (
                  <span className={styles.pvNum}>Page 4–5 of 24</span>
                )}
                <span className={styles.pvToggle}>
                  {defaultView === "double" ? "2 pages" : "1 page"}
                </span>
              </div>
              <div className={styles.pvBody}>
                <div className={styles.pvRail}>
                  {enabled.length === 0 && <small>No sidebar</small>}
                  {enabled.map((i, n) => (
                    <span
                      key={i.key}
                      className={
                        n === 0
                          ? `${styles.pvItem} ${styles.pvOn}`
                          : styles.pvItem
                      }
                    >
                      <ItemIcon item={i.key} />
                      {SIDEBAR_LABELS[i.key].label}
                    </span>
                  ))}
                </div>
                <div className={styles.pvStage}>
                  <span className={styles.pvPage}>
                    <i
                      className={styles.pvDot}
                      style={{ left: "40%", top: "45%" }}
                    />
                    {pageNumbers === "onPage" && (
                      <small className={styles.pvPageNum}>4</small>
                    )}
                  </span>
                  {defaultView === "double" && (
                    <span className={styles.pvPage}>
                      <i
                        className={styles.pvDot}
                        style={{ left: "60%", top: "35%" }}
                      />
                      {pageNumbers === "onPage" && (
                        <small className={styles.pvPageNum}>5</small>
                      )}
                    </span>
                  )}
                  {pageNumbers === "counter" && (
                    <span className={styles.pvCounter}>
                      {defaultView === "double" ? "4–5" : "4"} / 24
                    </span>
                  )}
                </div>
              </div>
              {pageNumbers === "bar" && (
                <div className={styles.pvBar}>
                  <span>{defaultView === "double" ? "4–5" : "4"}</span>
                  <i />
                  <span>24</span>
                </div>
              )}
              <p className={styles.pvCaption}>
                {PAGE_EFFECT_LABELS[pageEffect].label} ·{" "}
                {PAGE_NUMBER_LABELS[pageNumbers].label}
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className={styles.jsonWrap}>
          <p className={styles.muted}>
            The workspace&apos;s viewer settings as JSON. Keys:{" "}
            <code>sidebar</code>, <code>theme</code>, <code>defaultView</code>,{" "}
            <code>currency</code>, <code>language</code>, <code>utm</code>…
            Custom code is edited in its own tab.
          </p>
          <textarea
            className={styles.json}
            value={json}
            spellCheck={false}
            readOnly={!canEdit}
            rows={18}
            aria-label="Viewer settings JSON"
            onChange={(e) => (
              setJson(e.target.value),
              setJsonError(null),
              touched()
            )}
          />
          {jsonError && <p className={styles.error}>{jsonError}</p>}
        </div>
      )}

      {canEdit && (
        <div className={styles.actions}>
          <Button
            variant="primary"
            disabled={
              pending || (mode === "form" && (!accentValid || !gaValid))
            }
            onClick={() =>
              (mode === "form" ? saveForm() : saveJson()).catch(() => {})
            }
          >
            {pending ? "Saving…" : "Save viewer settings"}
          </Button>
          {actions}
          {saved && (
            <span className={styles.ok}>
              Saved. Readers see the change on their next visit.
            </span>
          )}
        </div>
      )}
    </section>
  );
}
