"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useRef, useState } from "react";
import { useElementSize } from "@/hooks/use_element_size";
import { usePublication } from "@/hooks/queries/use_publications";
import { DEVICES, DeviceFrame, FRAME_PADDING, type Device } from "./device_frame";

/** Room kept free around the frame inside the stage. */
const STAGE_MARGIN = 48;

const TOOL_CLASS =
  "h-[30px] cursor-pointer rounded-lg border border-[#2a3a31] bg-transparent px-3 text-[12.5px] font-semibold text-[#c9d8cf] disabled:cursor-default disabled:opacity-40 aria-pressed:border-[#22c55e] aria-pressed:text-[#86efac]";

/** The draft in desktop, tablet and phone frames: the real reader in an iframe, scaled to fit. */
export function PreviewScreen() {
  const { workspace: ws, id } = useParams<{ workspace: string; id: string }>();
  const publication = usePublication(id);
  const [device, set_device] = useState<Device>("desktop");
  const [landscape, set_landscape] = useState(false);
  const [reloads, set_reloads] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  const stage_size = useElementSize(stage, { w: 0, h: 0 });

  const size = DEVICES[device];
  const rotated = landscape && device !== "desktop";
  const width = rotated ? size.height : size.width;
  const height = rotated ? size.width : size.height;
  const frame = FRAME_PADDING * 2;
  const scale =
    stage_size.w && stage_size.h ? Math.min(1, (stage_size.w - STAGE_MARGIN) / (width + frame), (stage_size.h - STAGE_MARGIN) / (height + frame)) : 0;

  const reader_url = publication.data && `/v/${ws}/${publication.data.slug}?preview=1`;

  return (
    <div className="flex h-screen flex-col bg-[#0d1210] text-[#e6efe9]">
      <title>{publication.data ? `${publication.data.name} · Preview` : "Preview"}</title>

      <header className="flex flex-wrap items-center gap-3 border-b border-[#1f2a24] bg-[#111814] px-4 py-2.5 text-sm">
        <Link href={`/w/${ws}/p/${id}/edit`} className="font-semibold text-[#9fd5b4] no-underline">
          ← Editor
        </Link>
        <b className="text-sm">{publication.data?.name}</b>
        <span className="rounded-full bg-[rgba(234,179,8,0.16)] px-2 py-0.5 text-[11.5px] font-semibold text-[#facc15]">Draft preview</span>

        <div role="group" aria-label="Device" className="ml-auto flex overflow-hidden rounded-lg border border-[#2a3a31]">
          {(Object.keys(DEVICES) as Device[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={device === key}
              onClick={() => set_device(key)}
              className="h-[30px] cursor-pointer border-0 bg-transparent px-3 text-[12.5px] font-semibold text-[#c9d8cf] not-first:border-l not-first:border-[#2a3a31] aria-pressed:bg-[#15803d] aria-pressed:text-white"
            >
              {DEVICES[key].label}
            </button>
          ))}
        </div>
        <button type="button" className={TOOL_CLASS} onClick={() => set_landscape(!landscape)} disabled={device === "desktop"} aria-pressed={landscape}>
          ⟲ Rotate
        </button>
        <button type="button" className={TOOL_CLASS} onClick={() => set_reloads(reloads + 1)} title="Reload with the latest draft">
          ↻ Reload
        </button>
        <span className="text-[#7d8f85] tabular-nums">
          {width} × {height}
        </span>
        {reader_url && (
          <a href={reader_url} target="_blank" rel="noreferrer" className="font-semibold text-[#86efac] no-underline">
            Open in new tab ↗
          </a>
        )}
      </header>

      <div ref={stage} className="relative min-h-0 flex-1 overflow-hidden">
        {reader_url && scale > 0 && (
          <DeviceFrame device={device} width={width} height={height} scale={scale}>
            <iframe key={`${device}-${landscape}-${reloads}`} title="Viewer preview" src={reader_url} style={{ width, height }} />
          </DeviceFrame>
        )}
      </div>
    </div>
  );
}
