"use client";

import Link from "next/link";
import { FORM_DEFAULTS, ViewerSettingsForm } from "@/components/viewer_settings_form";
import { useUpdatePublication } from "@/hooks/queries/use_publications";
import type { PublicationDetail } from "@/types/api";
import { resolve_sidebar, resolve_toolbar, type ViewerSettings } from "@/types/settings";
import { Button } from "@/ui";

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Two sidebars are the same when readers would see the same items in the same order. */
const same_sidebar = (a: ViewerSettings["sidebar"], b: ViewerSettings["sidebar"]) => same(resolve_sidebar({ sidebar: a }), resolve_sidebar({ sidebar: b }));

/** Whether a setting has the value the workspace (or the default) already gives it. */
function inherits(key: string, value: unknown, workspace: ViewerSettings) {
  if (key === "sidebar") return same_sidebar(value as ViewerSettings["sidebar"], workspace.sidebar);
  if (key === "toolbar") return same(resolve_toolbar({ toolbar: value as ViewerSettings["toolbar"] }), resolve_toolbar(workspace));
  if (key === "theme") return same(value, { ...FORM_DEFAULTS.theme, ...workspace.theme });
  const inherited = (workspace as Record<string, unknown>)[key] ?? (FORM_DEFAULTS as Record<string, unknown>)[key];
  return same(value, inherited);
}

type ReaderCardProps = { ws: string; publication: PublicationDetail; workspaceSettings: ViewerSettings; canEdit: boolean };

/**
 * The flipbook's look and behaviour. It starts from the workspace's settings, and only what
 * differs is stored on the publication (custom code stays a workspace setting).
 */
export function ReaderCard({ ws, publication, workspaceSettings, canEdit }: ReaderCardProps) {
  const update = useUpdatePublication(ws);
  const overrides = Object.keys(publication.settings ?? {}).length;
  const effective: ViewerSettings = { ...workspaceSettings, ...publication.settings };
  const settings_link = <Link href={`/w/${ws}/settings?tab=viewer`}>Settings › Viewer</Link>;

  function save(next: ViewerSettings) {
    const merged = Object.entries({ ...effective, ...next });
    const own = Object.fromEntries(merged.filter(([key, value]) => key !== "codeInjection" && !inherits(key, value, workspaceSettings)));
    return update.mutateAsync({ id: publication.id, settings: own as ViewerSettings });
  }

  return (
    <div id="reader" className="flex scroll-mt-4 flex-col gap-3">
      <p className="flex flex-wrap items-center gap-x-3.5 gap-y-2 rounded-md bg-accent-soft px-4 py-3 text-sm text-ink">
        {overrides > 0 ? (
          <>
            <span>
              <b>
                {overrides} reader setting{overrides === 1 ? "" : "s"}
              </b>{" "}
              differ from the workspace. Everything else follows {settings_link}.
            </span>
            {canEdit && (
              <Button size="sm" disabled={update.isPending} onClick={() => update.mutateAsync({ id: publication.id, settings: {} }).catch(() => {})}>
                Use workspace settings
              </Button>
            )}
          </>
        ) : (
          <span>Follows the workspace ({settings_link}). Change anything below to make this flipbook different.</span>
        )}
        <span className="text-muted">Changes reach readers right away; no need to publish again.</span>
      </p>

      <ViewerSettingsForm
        settings={effective}
        canEdit={canEdit}
        pending={update.isPending}
        error={update.error}
        allowJson={false}
        title="Reader"
        description="Page turn effect, page numbers, sidebar, colours and online orders for this flipbook."
        onSave={save}
      />
    </div>
  );
}
