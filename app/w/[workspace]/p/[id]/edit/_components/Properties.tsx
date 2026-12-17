"use client";

import { useMemo } from "react";
import {
  AppWindow,
  Code,
  FileSymlink,
  Image as ImageIcon,
  Images,
  Keyboard,
  Layers,
  Link2,
  ShoppingBag,
  Video,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/Button/Button";
import { Select } from "@/components/Select/Select";
import { useEditorStore } from "@/hooks/useEditorStore";
import type { Hotspot, HotspotAction } from "@/types/overlay";
import { toSpreads } from "@/utils/geometry";
import { ACTION_LABELS, hotspotIssue } from "@/utils/hotspots";
import styles from "../page.module.css";
import {
  AssetField,
  ImageFields,
  SlideshowFields,
  Field,
  CustomFields,
} from "./fields";
import { ProductSkus } from "./ProductSkus";

/**
 * Right panel: the form for the selected hotspot (action type and its settings).
 */

export function Properties({ pageCount, layout }: { pageCount: number; layout: "booklet" | "single" }) {
  const selected = useEditorStore((s) => s.selected);
  const hotspot = useEditorStore((s) =>
    s.selected ? s.overlays[s.selected.page]?.items.find((h) => h.id === s.selected!.id) : undefined,
  );

  if (!selected || !hotspot) return <PageHotspots pageCount={pageCount} layout={layout} />;

  return <HotspotForm key={hotspot.id} page={selected.page} hotspot={hotspot} pageCount={pageCount} />;
}

const TYPE_ICONS: Record<HotspotAction["type"], LucideIcon> = {
  product: ShoppingBag,
  link: Link2,
  page: FileSymlink,
  video: Video,
  image: ImageIcon,
  slideshow: Images,
  external: AppWindow,
  custom: Code,
};

/** Nothing selected: the hotspots on the pages on screen (click to select), and shortcuts. */
function PageHotspots({ pageCount, layout }: { pageCount: number; layout: "booklet" | "single" }) {
  const pages = useEditorStore((s) => s.pages);
  const spreadIndex = useEditorStore((s) => s.spread);
  const overlays = useEditorStore((s) => s.overlays);
  const select = useEditorStore((s) => s.select);
  const spreads = useMemo(() => toSpreads(pages.length, layout), [pages.length, layout]);
  const onScreen = spreads[Math.min(spreadIndex, spreads.length - 1)] ?? [];
  const items = onScreen.flatMap((n) => (overlays[n]?.items ?? []).map((h) => ({ page: n, h })));
  const total = Object.values(overlays).reduce((n, o) => n + o.items.length, 0);

  return (
    <aside className={styles.props}>
      <div className={styles.panelHead}>
        <Layers size={16} strokeWidth={1.9} aria-hidden="true" />
        <h2>{onScreen.length > 1 ? `Pages ${onScreen.join("–")}` : `Page ${onScreen[0] ?? 1}`}</h2>
        <span className={styles.countBadge}>{items.length}</span>
      </div>
      {items.length === 0 ? (
        <div className={styles.emptyPanel}>
          <b>No hotspots here yet</b>
          <p>Pick a tool on the left, then drag on the page. Or let ✦ Auto hotspots find links and products for you.</p>
        </div>
      ) : (
        <ul className={styles.layerList}>
          {items.map(({ page, h }) => {
            const Icon = TYPE_ICONS[h.action.type];
            const issue = hotspotIssue(h, pageCount);
            return (
              <li key={h.id}>
                <button type="button" onClick={() => select({ page, id: h.id })} className={issue ? styles.layerBad : undefined}>
                  <span className={`${styles.layerIcon} ${styles[`li_${h.action.type}`] ?? ""}`}>
                    <Icon size={14} strokeWidth={2} aria-hidden="true" />
                  </span>
                  <span className={styles.layerText}>
                    <b>{h.label || ACTION_LABELS[h.action.type]}</b>
                    <small>{issue ?? `${ACTION_LABELS[h.action.type]} · page ${page}`}</small>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className={styles.shortcutCard}>
        <span className={styles.shortcutTitle}>
          <Keyboard size={14} strokeWidth={1.9} aria-hidden="true" /> Shortcuts
        </span>
        <dl className={styles.shortcutList}>
          <div><dt>Tools</dt><dd><kbd>V</kbd> <kbd>P</kbd> <kbd>L</kbd> <kbd>J</kbd> <kbd>M</kbd></dd></div>
          <div><dt>Delete · duplicate</dt><dd><kbd>Del</kbd> <kbd>Ctrl</kbd>+<kbd>D</kbd></dd></div>
          <div><dt>Undo · redo</dt><dd><kbd>Ctrl</kbd>+<kbd>Z</kbd> <kbd>Ctrl</kbd>+<kbd>⇧</kbd>+<kbd>Z</kbd></dd></div>
          <div><dt>Nudge</dt><dd><kbd>←</kbd><kbd>↑</kbd><kbd>→</kbd><kbd>↓</kbd> +<kbd>⇧</kbd></dd></div>
          <div><dt>Zoom</dt><dd><kbd>+</kbd> <kbd>−</kbd> <kbd>0</kbd></dd></div>
        </dl>
      </div>
      <p className={styles.panelFoot}>
        {pages.length} pages · {total} hotspots in total
      </p>
    </aside>
  );
}

function HotspotForm({
  page,
  hotspot,
  pageCount,
}: {
  page: number;
  hotspot: Hotspot;
  pageCount: number;
}) {
  const { updateHotspot, setAction, removeHotspot, duplicateHotspot } =
    useEditorStore.getState();
  const issue = hotspotIssue(hotspot, pageCount);
  const a = hotspot.action;
  const set = (patch: Partial<HotspotAction>) =>
    setAction(page, hotspot.id, { ...a, ...patch } as HotspotAction);
  const shape = hotspot.shape.kind === "rect" ? hotspot.shape : null;

  return (
    <aside className={styles.props}>
      <div className={styles.propsHead}>
        <h2>{ACTION_LABELS[a.type]} hotspot</h2>
        <span className={styles.muted}>p.{page}</span>
      </div>
      {issue && <p className={styles.issue}>{issue}</p>}

      {a.type === "link" && (
        <>
          <Field
            label="Address"
            hint="https://…, mailto:name@shop.com or tel:+31…"
          >
            <input
              value={a.url}
              onChange={(e) => set({ url: e.target.value })}
              placeholder="https://shop.example/product"
            />
          </Field>
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={a.newTab}
              onChange={(e) => set({ newTab: e.target.checked })}
            />{" "}
            Open in a new tab
          </label>
        </>
      )}

      {a.type === "page" && (
        <Field label="Go to page">
          <input
            type="number"
            min={1}
            max={pageCount}
            value={a.page}
            onChange={(e) => set({ page: Number(e.target.value) || 1 })}
          />
        </Field>
      )}

      {a.type === "product" && (
        <ProductSkus skus={a.skus} onChange={(skus) => set({ skus })} />
      )}
      {a.type === "product" && (
        <Select
          label="When clicked"
          value={a.open}
          onChange={(open) => set({ open })}
          options={[
            {
              value: "overlay",
              label: "Side panel",
              description: "Product details beside the pages",
            },
            {
              value: "modal",
              label: "Full-page view",
              description: "Large product view over the catalog",
            },
            {
              value: "shop",
              label: "Shop page in a new tab",
              description: "Opens the product's link",
            },
          ]}
        />
      )}
      {a.type === "product" && (
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={!!a.quickAdd}
            onChange={(e) => set({ quickAdd: e.target.checked })}
          />{" "}
          Quick add-to-cart button
          <small className={styles.checkHint}>
            Shows “+ Add to cart” on the hotspot
            {a.skus.length > 1 ? " (adds the first product)" : ""}. Readers add
            it without opening the product.
          </small>
        </label>
      )}

      {a.type === "image" && <ImageFields action={a} onChange={set} />}
      {a.type === "slideshow" && <SlideshowFields action={a} onChange={set} />}

      {a.type === "video" && (
        <>
          <Select
            label="Video from"
            value={a.source === "upload" ? "upload" : "link"}
            onChange={(v) =>
              set(
                v === "upload"
                  ? { source: "upload", url: undefined }
                  : { source: "youtube", assetId: undefined },
              )
            }
            options={[
              { value: "link", label: "YouTube, Vimeo or a link" },
              {
                value: "upload",
                label: "Media library",
                description: "An MP4 you uploaded",
              },
            ]}
          />
          {a.source === "upload" ? (
            <AssetField
              kind="video"
              assetId={a.assetId ?? ""}
              onChange={(assetId) => set({ assetId })}
            />
          ) : (
            <Field
              label="Video link"
              hint="YouTube, Vimeo or a direct .mp4 address"
            >
              <input
                value={a.url ?? ""}
                onChange={(e) =>
                  set({
                    url: e.target.value,
                    source: /vimeo/i.test(e.target.value) ? "vimeo" : "youtube",
                  })
                }
                placeholder="https://www.youtube.com/watch?v=…"
              />
            </Field>
          )}
          <Select
            label="Play"
            value={a.display}
            onChange={(display) => set({ display })}
            options={[
              { value: "popup", label: "In a popup" },
              { value: "inline", label: "On the page" },
            ]}
          />
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={a.autoplay}
              onChange={(e) => set({ autoplay: e.target.checked })}
            />{" "}
            Autoplay (muted)
          </label>
        </>
      )}

      {a.type === "external" && (
        <>
          <Field
            label="Page to show"
            hint="Shown in a lightbox. Some sites block this."
          >
            <input
              value={a.url}
              onChange={(e) => set({ url: e.target.value })}
              placeholder="https://forms.example/signup"
            />
          </Field>
          <div className={styles.row2}>
            <Field label="Max width (px)">
              <input
                type="number"
                min={200}
                value={a.maxWidth ?? ""}
                onChange={(e) =>
                  set({
                    maxWidth: e.target.value
                      ? Number(e.target.value)
                      : undefined,
                  })
                }
              />
            </Field>
            <Field label="Max height (px)">
              <input
                type="number"
                min={200}
                value={a.maxHeight ?? ""}
                onChange={(e) =>
                  set({
                    maxHeight: e.target.value
                      ? Number(e.target.value)
                      : undefined,
                  })
                }
              />
            </Field>
          </div>
        </>
      )}

      {a.type === "custom" && (
        <CustomFields action={a} onChange={(patch) => set(patch)} />
      )}

      <hr />
      <Field label="Label" hint="Used for analytics and screen readers">
        <input
          value={hotspot.label ?? ""}
          maxLength={200}
          onChange={(e) =>
            updateHotspot(page, hotspot.id, {
              label: e.target.value || undefined,
            })
          }
          placeholder={ACTION_LABELS[a.type]}
        />
      </Field>
      <Select
        label="Marker readers see"
        value={hotspot.style?.icon ?? "pulse"}
        onChange={(icon) =>
          updateHotspot(page, hotspot.id, { style: { ...hotspot.style, icon } })
        }
        options={[
          { value: "pulse", label: "Pulsing dot" },
          { value: "tag", label: "Tag with label" },
          {
            value: "hidden",
            label: "None",
            description: "The area highlights on hover",
          },
        ]}
      />
      {shape && (
        <p className={styles.muted}>
          Position: x {(shape.x * 100).toFixed(1)}% · y{" "}
          {(shape.y * 100).toFixed(1)}% · {(shape.w * 100).toFixed(1)} ×{" "}
          {(shape.h * 100).toFixed(1)}%
        </p>
      )}
      <div className={styles.propsActions}>
        <Button size="sm" onClick={() => duplicateHotspot(page, hotspot.id)}>
          Duplicate
        </Button>
        <Button
          size="sm"
          variant="danger"
          onClick={() => removeHotspot(page, hotspot.id)}
        >
          Delete
        </Button>
      </div>
    </aside>
  );
}
