import type { ReactNode } from "react";
import { cn } from "@/common/cn";
import { Box } from "@/ui";

type SectionCardProps = {
  title: ReactNode;
  description?: ReactNode;
  /** Controls on the right of the title. */
  actions?: ReactNode;
  /** Anchor for in-page links to the card. */
  id?: string;
  className?: string;
  children?: ReactNode;
};

/** A titled card on settings-like pages: account, workspace settings, publication settings. */
export function SectionCard({ title, description, actions, id, className, children }: SectionCardProps) {
  return (
    <Box as="section" id={id} className={cn("flex flex-col gap-3.5 px-[22px] py-5", className)}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-[15px]">{title}</h2>
          {description && <p className="text-sm text-muted">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </Box>
  );
}
