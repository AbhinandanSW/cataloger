import type { ReactNode } from "react";
import { TabLinks, type TabLink } from "@/ui";

type PageHeaderProps = {
  crumbs?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  /** Buttons on the right. */
  actions?: ReactNode;
  /** Section links under the title. */
  tabs?: TabLink[];
};

/** Top of every studio page: breadcrumb, title, description, actions and optional tabs. */
export function PageHeader({ crumbs, title, description, actions, tabs }: PageHeaderProps) {
  return (
    <header className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1.5">
          {crumbs && <div className="text-sm text-muted [&_a]:text-muted [&_a]:no-underline [&_a:hover]:text-accent">{crumbs}</div>}
          <h1 className="text-[26px]">{title}</h1>
          {description && <p className="max-w-[70ch] text-muted">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {tabs && <TabLinks tabs={tabs} />}
    </header>
  );
}
