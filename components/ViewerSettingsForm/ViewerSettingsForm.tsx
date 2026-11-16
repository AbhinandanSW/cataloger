"use client";

import { useState } from "react";
import { Button } from "@/components/Button/Button";
import { FormError } from "@/components/FormError/FormError";
import { Select } from "@/components/Select/Select";
import { TextField } from "@/components/TextField/TextField";
import { Switch } from "@/components/Switch/Switch";
import { useUpdateWorkspace } from "@/hooks/useWorkspace";
import {
  DEFAULT_SIDEBAR,
  SIDEBAR_ITEMS,
  SIDEBAR_LABELS,
  viewerSettingsSchema,
  type SidebarItemKey,
  type ViewerSettings,
} from "@/types/settings";
import styles from "./ViewerSettingsForm.module.css";

type Item = { key: SidebarItemKey; enabled: boolean };

const SWATCHES = ["#15803d", "#0f766e", "#1d4ed8", "#7c3aed", "#be123c", "#c2410c", "#111827"];
const DEFAULT_ACCENT = "#15803d";

/** Rail icons, shared look with the public viewer. */
export const RAIL_ICONS: Record<SidebarItemKey, string> = {
  contents: "M4 6h16M4 12h10M4 18h13M8 6v0",
  pages: "M3 3h7v9H3zM14 3h7v9h-7zM3 15h7v6H3zM14 15h7v6h-7z",
  products: "M20 12l-8 8-9-9V3h8zM7.5 7.5h.01",
  search: "M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4",
  saved: "M12 21s-7-4.5-7-10a4 4 0 017-2.5A4 4 0 0119 11c0 5.5-7 10-7 10z",
  share: "M18 8a3 3 0 100-6 3 3 0 000 6zM6 15a3 3 0 100-6 3 3 0 000 6zM18 22a3 3 0 100-6 3 3 0 000 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4",
  cart: "M6 6h15l-2 9H8zM6 6 5 2H2M9 20h.01M18 20h.01",
};

/** Saved items in order, with any new item types appended (disabled). */
function initialItems(settings: ViewerSettings): Item[] {
  const saved = settings.sidebar ?? DEFAULT_SIDEBAR;
  const missing = SIDEBAR_ITEMS.filter((k) => !saved.some((i) => i.key === k)).map((key) => ({ key, enabled: false }));
  return [...saved, ...missing];
}

/** JSON shown in the editor: everything except custom code (edited in its own tab). */
function editableJson(settings: ViewerSettings) {
  const { codeInjection: _code, ...rest } = settings;
  void _code;
  return JSON.stringify(rest, null, 2);
}

export function ViewerSettingsForm({ ws, settings, canEdit }: { ws: string; settings: ViewerSettings; canEdit: boolean }) {
  const update = useUpdateWorkspace(ws);
  const [mode, setMode] = useState<"form" | "json">("form");
  const [items, setItems] = useState<Item[]>(() => initialItems(settings));
  const [accent, setAccent] = useState(settings.theme?.accentColor ?? DEFAULT_ACCENT);
  const [defaultView, setDefaultView] = useState<"double" | "single">(settings.defaultView ?? "double");
  const [currency, setCurrency] = useState(settings.currency ?? "EUR");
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
    await update.mutateAsync({
      settings: {
        sidebar: items,
        theme: { ...settings.theme, accentColor: accent },
        defaultView,
        currency,
        googleAnalyticsId: gaId,
      },
    });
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
    await update.mutateAsync({
      settings: { ...result.data, codeInjection: settings.codeInjection },
      settingsMode: "replace",
    });
    setSaved(true);
  }

  const enabled = items.filter((i) => i.enabled);

  return (
    <section className={styles.card} aria-labelledby="viewer-h">
      <div className={styles.head}>
        <div>
          <h2 id="viewer-h">Viewer</h2>
          <p className={styles.muted}>How readers see every publication in this workspace.</p>
        </div>
        <div className={styles.modeSwitch} role="group" aria-label="Edit mode">
          <button type="button" aria-pressed={mode === "form"} onClick={() => setMode("form")}>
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
      </div>

      <FormError error={update.error} />

      {mode === "form" ? (
        <div className={styles.layout}>
          <div className={styles.fields}>
            <fieldset className={styles.group} disabled={!canEdit}>
              <legend>Sidebar</legend>
              <p className={styles.muted}>Turn items on or off and set their order. Readers see them top to bottom.</p>
              <ol className={styles.items}>
                {items.map((item, i) => (
                  <li key={item.key} className={item.enabled ? styles.item : `${styles.item} ${styles.off}`}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d={RAIL_ICONS[item.key]} />
                    </svg>
                    <span className={styles.itemText}>
                      <b>{SIDEBAR_LABELS[item.key].label}</b>
                      <small>{SIDEBAR_LABELS[item.key].help}</small>
                    </span>
                    <span className={styles.order}>
                      <button type="button" aria-label={`Move ${item.key} up`} disabled={i === 0} onClick={() => (move(i, -1), touched())}>
                        ↑
                      </button>
                      <button
                        type="button"
                        aria-label={`Move ${item.key} down`}
                        disabled={i === items.length - 1}
                        onClick={() => (move(i, 1), touched())}
                      >
                        ↓
                      </button>
                    </span>
                    <Switch
                      label={`Show ${SIDEBAR_LABELS[item.key].label}`}
                      checked={item.enabled}
                      disabled={!canEdit}
                      onChange={(v) => {
                        setItems((list) => list.map((x) => (x.key === item.key ? { ...x, enabled: v } : x)));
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
                    className={accent.toLowerCase() === c ? `${styles.swatch} ${styles.swatchOn}` : styles.swatch}
                    style={{ background: c }}
                    aria-label={`Use ${c}`}
                    aria-pressed={accent.toLowerCase() === c}
                    onClick={() => (setAccent(c), touched())}
                  />
                ))}
                <label className={styles.hex}>
                  <span className={styles.hexDot} style={{ background: accentValid ? accent : "transparent" }} />
                  <input
                    value={accent}
                    maxLength={7}
                    aria-label="Hex colour"
                    aria-invalid={!accentValid}
                    onChange={(e) => (setAccent(e.target.value), touched())}
                  />
                </label>
              </div>
              {!accentValid && <small className={styles.error}>Use a hex colour like #15803d</small>}
            </fieldset>

            <div className={styles.twoCols}>
              <Select
                label="Default page view"
                value={defaultView}
                disabled={!canEdit}
                onChange={(v) => (setDefaultView(v), touched())}
                options={[
                  { value: "double", label: "Two pages", description: "Spreads on desktop, one page on phones" },
                  { value: "single", label: "One page", description: "Always one page at a time" },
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

            <TextField
              label="Google Analytics 4"
              placeholder="G-AB12CD34EF"
              value={gaId}
              disabled={!canEdit}
              onChange={(e) => (setGaId(e.target.value.trim().toUpperCase()), touched())}
              error={gaValid ? undefined : "Use a measurement ID like G-AB12CD34EF (GA4 > Admin > Data streams)"}
              hint="Optional. Readers' page views and clicks also go to your GA4 property, as flipbook_* events. Your site's cookie notice should mention it."
            />
          </div>

          {/* Live preview of the reader's sidebar */}
          <div className={styles.preview} aria-label="Preview" style={{ ["--pv-accent" as string]: accentValid ? accent : DEFAULT_ACCENT }}>
            <div className={styles.pvTop}>
              <span className={styles.pvLogo} />
              <span className={styles.pvTitle} />
              <span className={styles.pvToggle}>{defaultView === "double" ? "2 pages" : "1 page"}</span>
            </div>
            <div className={styles.pvBody}>
              <div className={styles.pvRail}>
                {enabled.length === 0 && <small>No sidebar</small>}
                {enabled.map((i, n) => (
                  <span key={i.key} className={n === 0 ? `${styles.pvItem} ${styles.pvOn}` : styles.pvItem}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                      <path d={RAIL_ICONS[i.key]} />
                    </svg>
                    {SIDEBAR_LABELS[i.key].label}
                  </span>
                ))}
              </div>
              <div className={styles.pvStage}>
                <span className={styles.pvPage}>
                  <i className={styles.pvDot} style={{ left: "40%", top: "45%" }} />
                </span>
                {defaultView === "double" && (
                  <span className={styles.pvPage}>
                    <i className={styles.pvDot} style={{ left: "60%", top: "35%" }} />
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className={styles.jsonWrap}>
          <p className={styles.muted}>
            The workspace&apos;s viewer settings as JSON. Keys: <code>sidebar</code>, <code>theme</code>,{" "}
            <code>defaultView</code>, <code>currency</code>, <code>language</code>, <code>utm</code>… Custom code is
            edited in its own tab.
          </p>
          <textarea
            className={styles.json}
            value={json}
            spellCheck={false}
            readOnly={!canEdit}
            rows={18}
            aria-label="Viewer settings JSON"
            onChange={(e) => (setJson(e.target.value), setJsonError(null), touched())}
          />
          {jsonError && <p className={styles.error}>{jsonError}</p>}
        </div>
      )}

      {canEdit && (
        <div className={styles.actions}>
          <Button
            variant="primary"
            disabled={update.isPending || (mode === "form" && (!accentValid || !gaValid))}
            onClick={() => (mode === "form" ? saveForm() : saveJson()).catch(() => {})}
          >
            {update.isPending ? "Saving…" : "Save viewer settings"}
          </Button>
          {saved && <span className={styles.ok}>Saved. Readers see the change on their next visit.</span>}
        </div>
      )}
    </section>
  );
}
