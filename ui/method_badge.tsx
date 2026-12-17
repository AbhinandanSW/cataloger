import { cn } from "@/common/cn";

const METHOD_CLASS: Record<string, string> = {
  GET: "bg-[#e3ecfa] text-[#1d5fbf]",
  POST: "bg-warn-soft text-warn",
  PATCH: "bg-accent-soft text-accent",
  DELETE: "bg-bad-soft text-bad",
};

/** An HTTP method as a small coloured tag: GET, POST, PATCH, DELETE. */
export function MethodBadge({ method }: { method: string }) {
  return <span className={cn("inline-block min-w-11 rounded-[5px] px-1.5 py-px text-center font-mono text-[11px] font-bold", METHOD_CLASS[method] ?? "bg-surface-2 text-muted")}>{method}</span>;
}
