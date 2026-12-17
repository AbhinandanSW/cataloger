"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense } from "react";
import { Button } from "@/components/Button/Button";
import { EmptyState } from "@/components/EmptyState/EmptyState";
import { PageHeader } from "@/components/PageHeader/PageHeader";
import { FORM_DEFAULTS, ViewerSettingsForm } from "@/components/ViewerSettingsForm/ViewerSettingsForm";
import { usePublication, useUpdatePublication } from "@/hooks/usePublications";
import { useWorkspace } from "@/hooks/useWorkspace";
import type { PublicationDetail } from "@/types/api";
import { resolveSidebar, type ViewerSettings } from "@/types/settings";
import { ApiRequestError } from "@/utils/apiClient";
import { publicationTabs } from "@/utils/publicationTabs";
import { hasEditRights } from "@/utils/roles";
import styles from "./page.module.css";

/**
 * Viewer settings for one publication (/w/<ws>/p/<id>/viewer). The form starts from the
 * workspace's settings with this publication's overrides on top; saving stores only the
 * values that differ from the workspace, so later workspace changes still apply to the rest.
 */
export default function PublicationViewerPage() {
  return (
    <Suspense fallback={<div className={styles.page} />}>
      <PublicationViewer />
    </Suspense>
  );
}

function PublicationViewer() {
  const { workspace: ws, id } = useParams<{ workspace: string; id: string }>();
  const workspace = useWorkspace(ws);
  const pub = usePublication(id);
  const base = `/w/${ws}/p/${id}`;

  if (pub.error instanceof ApiRequestError && pub.error.status === 404) {
    return (
      <div className={styles.page}>
        <EmptyState title="Publication not found" action={<Link href={`/w/${ws}`}>Back to publications</Link>}>
          It may have been deleted.
        </EmptyState>
      </div>
    );
  }
  const p = pub.data;
  const wsSettings = workspace.data?.workspace.settings;
  if (!p || !wsSettings) return <div className={styles.page} />;

  return (
    <div className={styles.page}>
      <title>{`${p.name} · Viewer`}</title>
      <PageHeader
        crumbs={
          <>
            <Link href={`/w/${ws}`}>Publications</Link> /
          </>
        }
        title={p.name}
        description="How readers see this publication: page turn effect, page numbers, sidebar, colours."
        tabs={publicationTabs(base, "viewer")}
      />
      <PublicationViewerForm
        key={JSON.stringify(p.settings)}
        ws={ws}
        pub={p}
        wsSettings={wsSettings}
        canEdit={hasEditRights(workspace.data?.role)}
      />
    </div>
  );
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** Two sidebars are the same when readers would see the same items in the same order. */
const sameSidebar = (a: ViewerSettings["sidebar"], b: ViewerSettings["sidebar"]) =>
  same(resolveSidebar({ sidebar: a }), resolveSidebar({ sidebar: b }));

function PublicationViewerForm({
  ws,
  pub,
  wsSettings,
  canEdit,
}: {
  ws: string;
  pub: PublicationDetail;
  wsSettings: ViewerSettings;
  canEdit: boolean;
}) {
  const update = useUpdatePublication(ws);
  const overrides = Object.keys(pub.settings ?? {}).length;
  const effective: ViewerSettings = { ...wsSettings, ...pub.settings };

  /** Keeps only what differs from the workspace (custom code stays a workspace setting). */
  function save(next: ViewerSettings) {
    const merged = { ...effective, ...next } as Record<string, unknown>;
    const own = Object.fromEntries(
      Object.entries(merged).filter(
        ([k, v]) =>
          k !== "codeInjection" &&
          !(k === "sidebar"
            ? sameSidebar(v as ViewerSettings["sidebar"], wsSettings.sidebar)
            : k === "theme"
              ? same(v, { ...FORM_DEFAULTS.theme, ...wsSettings.theme })
              : same(v, (wsSettings as Record<string, unknown>)[k] ?? (FORM_DEFAULTS as Record<string, unknown>)[k])),
      ),
    ) as ViewerSettings;
    return update.mutateAsync({ id: pub.id, settings: own });
  }

  return (
    <>
      <p className={styles.note}>
        {overrides > 0 ? (
          <>
            <span>
              <b>
                {overrides} setting{overrides === 1 ? "" : "s"}
              </b>{" "}
              differ from the workspace&apos;s viewer settings. Everything else follows the workspace.
            </span>
            {canEdit && (
              <Button
                size="sm"
                disabled={update.isPending}
                onClick={() => update.mutateAsync({ id: pub.id, settings: {} }).catch(() => {})}
              >
                Use workspace settings
              </Button>
            )}
          </>
        ) : (
          <span>
            Uses the workspace&apos;s viewer settings (
            <Link href={`/w/${ws}/settings?tab=viewer`}>Settings › Viewer</Link>). Change anything here to make it different for
            this publication only.
          </span>
        )}
        <span>Changes reach readers right away, no need to publish again.</span>
      </p>
      <ViewerSettingsForm
        settings={effective}
        canEdit={canEdit}
        pending={update.isPending}
        error={update.error}
        allowJson={false}
        title="Viewer for this publication"
        description="Starts from the workspace's settings; only what you change is stored here."
        onSave={(next) => save(next)}
      />
    </>
  );
}
