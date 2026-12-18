"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen } from "lucide-react";
import { EndpointTable } from "@/components/api_reference";
import { OperationCard } from "@/components/api_reference/operation_card";
import { group_by_tag, operation_anchor, type ApiOperation } from "@/common/openapi";
import { cn } from "@/common/cn";
import { useApiSpec } from "@/hooks/queries/use_api_spec";
import { Alert, MethodBadge, Skeleton } from "@/ui";
import { RestApiSection } from "./rest_api_section";

const START = "start";
const slug_of = (tag: string) => tag.toLowerCase();

/**
 * The External API tab: a sidebar of the API's groups (Workspaces, Publications, Analytics …)
 * beside either the getting-started guide or the endpoints of one group. The open group lives
 * in the address (?group=), so a link can point at it.
 */
export function ApiTab({ ws, base, group }: { ws: string; base: string; group: string | null }) {
  const pathname = usePathname();
  const spec = useApiSpec();
  const groups = spec.data ? group_by_tag(spec.data) : [];
  const active = groups.find((item) => slug_of(item.tag) === group);
  const href_of = (slug: string) => `${pathname}?tab=api&group=${slug}`;
  const link_for = (operation: ApiOperation) => `${href_of(slug_of(operation.tag))}#${operation_anchor(operation)}`;

  return (
    <div className="grid items-start gap-6 min-[901px]:grid-cols-[210px_minmax(0,1fr)]">
      <nav aria-label="API groups" className="flex flex-col gap-0.5 min-[901px]:sticky min-[901px]:top-4">
        <SideLink href={href_of(START)} active={!active}>
          <BookOpen size={15} strokeWidth={1.8} aria-hidden="true" />
          Getting started
        </SideLink>
        <span className="mt-3 mb-1 px-2.5 text-[11px] font-semibold tracking-[0.07em] text-faint uppercase">Endpoints</span>
        {spec.data
          ? groups.map((item) => {
              const on = item === active;
              return (
                <div key={item.tag} className="flex flex-col">
                  <SideLink href={href_of(slug_of(item.tag))} active={on}>
                    <span className="flex-1">{item.tag}</span>
                    <span className="text-xs text-faint tabular-nums">{item.operations.length}</span>
                  </SideLink>
                  {on && (
                    <ul className="my-1 ml-3 flex list-none flex-col gap-0.5 border-l border-line p-0 pl-2">
                      {item.operations.map((operation) => (
                        <li key={operation.method + operation.path}>
                          <a href={`#${operation_anchor(operation)}`} className="block truncate rounded-sm px-2 py-1 text-xs text-muted no-underline hover:bg-surface-2 hover:text-ink" title={operation.summary}>
                            {operation.summary}
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })
          : !spec.error && <Skeleton className="h-56" />}
      </nav>

      <div className="flex min-w-0 flex-col gap-4">
        {spec.error && <Alert tone="bad">{spec.error.message}</Alert>}
        {!active ? (
          <>
            <RestApiSection ws={ws} base={base} />
            {spec.data && (
              <section aria-labelledby="all-endpoints" className="flex flex-col gap-3">
                <h2 id="all-endpoints" className="text-[17px]">
                  All endpoints
                </h2>
                <EndpointTable operations={groups.flatMap((item) => item.operations)} ws={ws} linkFor={link_for} />
              </section>
            )}
          </>
        ) : (
          <section aria-labelledby="group-title" className="flex flex-col gap-3">
            <header className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="group-title" className="text-xl">
                {active.tag}
              </h2>
              <span className="flex flex-wrap gap-1.5">
                {[...new Set(active.operations.map((operation) => operation.method))].map((method) => (
                  <MethodBadge key={method} method={method} />
                ))}
              </span>
            </header>
            {active.operations.map((operation) => (
              <OperationCard key={operation.method + operation.path} operation={operation} />
            ))}
          </section>
        )}
      </div>
    </div>
  );
}

function SideLink({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-9 items-center gap-2 rounded-md px-2.5 text-sm no-underline",
        active ? "bg-surface-2 font-semibold text-ink [&>svg]:text-orange" : "font-medium text-muted hover:bg-surface-2 hover:text-ink",
      )}
    >
      {children}
    </Link>
  );
}
