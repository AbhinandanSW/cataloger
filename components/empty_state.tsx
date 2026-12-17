import type { ReactNode } from "react";
import { Box } from "@/ui";

/** Friendly placeholder for an empty list: an open booklet, a title, a hint and an action. */
export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <Box tone="dashed" className="flex flex-col items-center gap-2.5 px-6 py-14 text-center">
      <div aria-hidden="true" className="mb-2 flex drop-shadow-[0_4px_8px_rgba(21,128,61,0.18)]">
        <span className="h-[52px] w-[38px] rounded-l-[3px] border-[1.5px] border-accent bg-accent-soft" />
        <span className="h-[52px] w-[38px] rounded-r-[3px] border-[1.5px] border-l-0 border-accent bg-accent-soft-2" />
      </div>
      <h2 className="text-xl">{title}</h2>
      {children && <p className="max-w-[46ch] text-muted">{children}</p>}
      {action}
    </Box>
  );
}
