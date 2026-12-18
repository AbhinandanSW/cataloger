import type { LimitKey } from "@/types/plans";

export const format_count = (count: number) => count.toLocaleString("en-IN");

/** Megabytes as "750 MB" or "2.5 GB". */
export function format_size(megabytes: number) {
  if (megabytes < 1000) return `${format_count(megabytes)} MB`;
  return `${(megabytes / 1000).toLocaleString("en-IN", { maximumFractionDigits: 1 })} GB`;
}

/** A plan limit for people: a number, a size, or "Unlimited". */
export function format_limit(key: LimitKey, value: number | null) {
  if (value == null) return "Unlimited";
  return key === "storageMb" ? format_size(value) : format_count(value);
}
