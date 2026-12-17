import type { LimitKey } from "@/types/plans";

export const formatCount = (count: number) => count.toLocaleString("en-IN");

/** Megabytes as "750 MB" or "2.5 GB". */
export function formatSize(megabytes: number) {
  if (megabytes < 1000) return `${formatCount(megabytes)} MB`;
  return `${(megabytes / 1000).toLocaleString("en-IN", { maximumFractionDigits: 1 })} GB`;
}

/** A plan limit for people: a number, a size, or "Unlimited". */
export function formatLimit(key: LimitKey, value: number | null) {
  if (value == null) return "Unlimited";
  return key === "storageMb" ? formatSize(value) : formatCount(value);
}
