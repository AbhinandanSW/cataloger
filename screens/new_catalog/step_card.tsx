import type { ReactNode } from "react";
import { Box } from "@/ui";

/** The card holding the current step's fields. */
export function StepCard({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <Box className="flex flex-col gap-4 px-6 py-[22px] shadow-none">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg">{title}</h2>
        <p className="text-[13.5px] text-muted">{description}</p>
      </div>
      {children}
    </Box>
  );
}
