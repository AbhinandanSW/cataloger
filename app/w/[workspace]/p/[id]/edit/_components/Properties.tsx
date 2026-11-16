"use client";

import { Button } from "@/components/Button/Button";
import { Select } from "@/components/Select/Select";
import { useEditorStore } from "@/hooks/useEditorStore";
import type { Hotspot, HotspotAction } from "@/types/overlay";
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

export function Properties({ pageCount }: { pageCount: number }) {
  const selected = useEditorStore((s) => s.selected);
  const hotspot = useEditorStore((s) =>
    s.selected
      ? s.overlays[s.selected.page]?.items.find((h) => h.id === s.selected!.id)
      : undefined,
  );
  const spreadPages = useEditorStore((s) => s.pages.length);

  if (!selected || !hotspot) {
    return (
      <aside className={styles.props}>
        <h2>Hotspots</h2>
        <p className={styles.muted}>
          Pick a tool on the left and drag on a page to add a hotspot. Click a
          hotspot to edit it.
        </p>
        <ul className={styles.shortcuts}>
          <li>
            <kbd>V</kbd> select, <kbd>P</kbd> product, <kbd>L</kbd> link,{" "}
            <kbd>J</kbd> page jump
          </li>
          <li>
            <kbd>Del</kbd> delete, <kbd>Ctrl</kbd>+<kbd>D</kbd> duplicate
          </li>
          <li>
            <kbd>Ctrl</kbd>+<kbd>Z</kbd> undo, arrows nudge (Shift = more)
          </li>
          <li>
            <kbd>←</kbd> <kbd>→</kbd> change pages when nothing is selected
          </li>
        </ul>
        <p className={styles.muted}>
          {spreadPages} pages · use ✦ Auto hotspots to add links and products
          found on the pages.
        </p>
      </aside>
    );
  }

  return (
    <HotspotForm
      key={hotspot.id}
      page={selected.page}
      hotspot={hotspot}
      pageCount={pageCount}
    />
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
