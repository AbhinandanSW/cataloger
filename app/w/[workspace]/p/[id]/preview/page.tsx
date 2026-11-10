"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useRef, useState } from "react";
import { useElementSize } from "@/hooks/useElementSize";
import { usePublication } from "@/hooks/usePublications";
import styles from "./page.module.css";

const DEVICES = {
  desktop: { label: "Desktop", w: 1280, h: 800 },
  tablet: { label: "Tablet", w: 820, h: 1180 },
  phone: { label: "Phone", w: 390, h: 844 },
} as const;
type Device = keyof typeof DEVICES;

/** Draft preview in desktop, tablet and phone frames (the real viewer in an iframe, scaled to fit). */
export default function PreviewPage() {
  return (
    <Suspense fallback={<div className={styles.page} />}>
      <Preview />
    </Suspense>
  );
}

function Preview() {
  const { workspace: ws, id } = useParams<{ workspace: string; id: string }>();
  const pub = usePublication(id);
  const [device, setDevice] = useState<Device>("desktop");
  const [landscape, setLandscape] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const box = useElementSize(stageRef, { w: 0, h: 0 });
  const [reload, setReload] = useState(0);

  const d = DEVICES[device];
  const rotate = landscape && device !== "desktop";
  const w = rotate ? d.h : d.w;
  const h = rotate ? d.w : d.h;
  const scale = box.w && box.h ? Math.min(1, (box.w - 48) / (w + 24), (box.h - 48) / (h + 24)) : 0;

  return (
    <div className={styles.page}>
      <title>{pub.data ? `${pub.data.name} · Preview` : "Preview"}</title>
      <header className={styles.bar}>
        <Link href={`/w/${ws}/p/${id}/edit`} className={styles.back}>
          ← Editor
        </Link>
        <b className={styles.name}>{pub.data?.name}</b>
        <span className={styles.badge}>Draft preview</span>
        <div className={styles.seg} role="group" aria-label="Device">
          {(Object.keys(DEVICES) as Device[]).map((k) => (
            <button key={k} type="button" aria-pressed={device === k} onClick={() => setDevice(k)}>
              {DEVICES[k].label}
            </button>
          ))}
        </div>
        <button type="button" className={styles.tool} onClick={() => setLandscape(!landscape)} disabled={device === "desktop"} aria-pressed={landscape}>
          ⟲ Rotate
        </button>
        <button type="button" className={styles.tool} onClick={() => setReload((n) => n + 1)} title="Reload with the latest draft">
          ↻ Reload
        </button>
        <span className={styles.size}>
          {w} × {h}
        </span>
        {pub.data && (
          <a className={styles.open} href={`/v/${ws}/${pub.data.slug}?preview=1`} target="_blank" rel="noreferrer">
            Open in new tab ↗
          </a>
        )}
      </header>
      <div ref={stageRef} className={styles.stage}>
        {pub.data && scale > 0 && (
          <div
            className={`${styles.device} ${styles[device]}`}
            style={{ width: w + 24, height: h + 24, transform: `translate(-50%, -50%) scale(${scale})` }}
          >
            <iframe
              key={`${device}-${landscape}-${reload}`}
              title="Viewer preview"
              src={`/v/${ws}/${pub.data.slug}?preview=1`}
              style={{ width: w, height: h }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
