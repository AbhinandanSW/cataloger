import type { ReactNode } from "react";
import { cn } from "@/common/cn";

export const DEVICES = {
  desktop: { label: "Desktop", width: 1280, height: 800 },
  tablet: { label: "Tablet", width: 820, height: 1180 },
  phone: { label: "Phone", width: 390, height: 844 },
} as const;

export type Device = keyof typeof DEVICES;

/** Padding around the screen inside the frame, on each side. */
export const FRAME_PADDING = 12;

const FRAME_ROUNDING: Record<Device, string> = {
  desktop: "rounded-[10px] [&_iframe]:rounded-lg",
  tablet: "rounded-[28px] [&_iframe]:rounded-[14px]",
  phone: "rounded-[40px] [&_iframe]:rounded-[28px]",
};

type DeviceFrameProps = { device: Device; width: number; height: number; scale: number; children: ReactNode };

/** A device bezel, centred in its stage and scaled around the middle so large frames still fit. */
export function DeviceFrame({ device, width, height, scale, children }: DeviceFrameProps) {
  return (
    <div
      style={{ width: width + FRAME_PADDING * 2, height: height + FRAME_PADDING * 2, transform: `translate(-50%, -50%) scale(${scale})` }}
      className={cn(
        "absolute top-1/2 left-1/2 origin-center bg-[#1b1b1b] p-3 shadow-[0_0_0_1px_#333333,0_30px_80px_rgba(0,0,0,0.5)] [&_iframe]:block [&_iframe]:border-0 [&_iframe]:bg-white",
        FRAME_ROUNDING[device],
      )}
    >
      {children}
    </div>
  );
}
