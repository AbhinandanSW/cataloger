"use client";

import { useParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/Button/Button";
import { MediaPicker } from "@/components/MediaLibrary/MediaLibrary";
import { Select } from "@/components/Select/Select";
import { useAssets } from "@/hooks/useAssets";
import type { HotspotAction } from "@/types/overlay";
import styles from "../page.module.css";

/**
 * Form fields used by Properties: media pickers, image and slideshow settings, custom actions.
 */

type ImageAction = Extract<HotspotAction, { type: "image" }>;

type SlideshowAction = Extract<HotspotAction, { type: "slideshow" }>;

/** One asset with a thumbnail and a "Choose…" button that opens the media library. */
export function AssetField({
  kind,
  assetId,
  onChange,
}: {
  kind: "image" | "video";
  assetId: string;
  onChange: (id: string) => void;
}) {
  const { workspace: ws } = useParams<{ workspace: string }>();
  const assets = useAssets(ws, { kind });
  const [picking, setPicking] = useState(false);
  const item = assets.data?.find((x) => x.id === assetId);
  return (
    <div className={styles.field}>
      <span>{kind === "image" ? "Image" : "Video file"}</span>
      <div className={styles.assetPick}>
        <span className={styles.assetThumb}>
          {item?.thumbUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- thumbnail from our API
            <img src={item.thumbUrl} alt="" />
          ) : item ? (
            <b>▶</b>
          ) : null}
        </span>
        <span className={styles.assetName}>
          {item?.fileName ??
            (assetId ? "Missing from the library" : "None chosen")}
        </span>
        <Button size="sm" onClick={() => setPicking(true)}>
          {assetId ? "Change…" : "Choose…"}
        </Button>
      </div>
      {picking && (
        <MediaPicker
          ws={ws}
          open
          kind={kind}
          initial={assetId ? [assetId] : []}
          onClose={() => setPicking(false)}
          onPick={([id]) => onChange(id)}
        />
      )}
    </div>
  );
}

export function ImageFields({
  action,
  onChange,
}: {
  action: ImageAction;
  onChange: (patch: Partial<ImageAction>) => void;
}) {
  return (
    <>
      <AssetField
        kind="image"
        assetId={action.assetId}
        onChange={(assetId) => onChange({ assetId })}
      />
      <Select
        label="Show"
        value={action.display}
        onChange={(display) => onChange({ display })}
        options={[
          {
            value: "click",
            label: "Large, when clicked",
            description: "Readers click the area to open the image",
          },
          {
            value: "embed",
            label: "On the page",
            description: "The image fills the hotspot area",
          },
          { value: "both", label: "On the page, larger when clicked" },
        ]}
      />
      <Field
        label="Description"
        hint="For screen readers and when the image cannot load"
      >
        <input
          value={action.alt}
          maxLength={300}
          onChange={(e) => onChange({ alt: e.target.value })}
          placeholder="Linen sofa in a sunny living room"
        />
      </Field>
    </>
  );
}

export function SlideshowFields({
  action,
  onChange,
}: {
  action: SlideshowAction;
  onChange: (patch: Partial<SlideshowAction>) => void;
}) {
  const { workspace: ws } = useParams<{ workspace: string }>();
  const assets = useAssets(ws, { kind: "image" });
  const [picking, setPicking] = useState(false);
  const byId = new Map((assets.data ?? []).map((x) => [x.id, x]));
  const ids = action.assetIds;
  return (
    <>
      <div className={styles.field}>
        <span>Images · {ids.length} of 10</span>
        {ids.length > 0 && (
          <ol className={styles.slides}>
            {ids.map((id, i) => {
              const item = byId.get(id);
              return (
                <li key={id}>
                  <span className={styles.assetThumb}>
                    {item?.thumbUrl && (
                      // eslint-disable-next-line @next/next/no-img-element -- thumbnail from our API
                      <img src={item.thumbUrl} alt="" />
                    )}
                  </span>
                  <span className={styles.assetName}>
                    {item?.fileName ?? "Missing from the library"}
                  </span>
                  <span className={styles.chipBtns}>
                    <button
                      type="button"
                      aria-label="Move up"
                      disabled={i === 0}
                      onClick={() =>
                        onChange({ assetIds: swap(ids, i, i - 1) })
                      }
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      aria-label="Remove"
                      onClick={() =>
                        onChange({ assetIds: ids.filter((x) => x !== id) })
                      }
                    >
                      ×
                    </button>
                  </span>
                </li>
              );
            })}
          </ol>
        )}
        <div>
          <Button size="sm" onClick={() => setPicking(true)}>
            {ids.length ? "Change images…" : "Choose images…"}
          </Button>
        </div>
      </div>
      <Select
        label="Next image every"
        value={String(action.intervalMs)}
        onChange={(v) => onChange({ intervalMs: Number(v) })}
        options={["2000", "3000", "4000", "5000", "8000"].map((v) => ({
          value: v,
          label: `${Number(v) / 1000} seconds`,
        }))}
      />
      {picking && (
        <MediaPicker
          ws={ws}
          open
          kind="image"
          multiple
          initial={ids}
          onClose={() => setPicking(false)}
          onPick={(picked) => onChange({ assetIds: picked.slice(0, 10) })}
        />
      )}
    </>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className={styles.field}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

/** SKU chips + a search box that suggests products from the workspace's feeds. */
export const swap = <T,>(list: T[], a: number, b: number) => {
  const next = [...list];
  [next[a], next[b]] = [next[b], next[a]];
  return next;
};

export function CustomFields({
  action,
  onChange,
}: {
  action: Extract<HotspotAction, { type: "custom" }>;
  onChange: (
    patch: Partial<Extract<HotspotAction, { type: "custom" }>>,
  ) => void;
}) {
  const [text, setText] = useState(() =>
    JSON.stringify(action.config, null, 2),
  );
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <Field
        label="Action key"
        hint="Your website's script receives this, e.g. add_to_cart"
      >
        <input
          value={action.key}
          onChange={(e) => onChange({ key: e.target.value.toLowerCase() })}
        />
      </Field>
      <label className={styles.field}>
        <span>Data (JSON)</span>
        <textarea
          rows={5}
          value={text}
          spellCheck={false}
          onChange={(e) => {
            setText(e.target.value);
            try {
              const v = JSON.parse(e.target.value || "{}");
              if (typeof v !== "object" || v === null || Array.isArray(v))
                throw new Error('Use an object, e.g. {"sku": "A1"}');
              setError(null);
              onChange({ config: v });
            } catch (err) {
              setError(err instanceof Error ? err.message : "Invalid JSON");
            }
          }}
        />
        {error ? (
          <small className={styles.issueText}>{error}</small>
        ) : (
          <small>Sent with the event, e.g. {`{"sku": "MG-1100"}`}</small>
        )}
      </label>
    </>
  );
}
