"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useState } from "react";
import { Button } from "@/components/Button/Button";
import { Modal } from "@/components/Modal/Modal";
import { KpiTiles } from "@/components/AnalyticsPanels/AnalyticsPanels";
import { EmptyState } from "@/components/EmptyState/EmptyState";
import { FormError } from "@/components/FormError/FormError";
import { PageHeader } from "@/components/PageHeader/PageHeader";
import { Select } from "@/components/Select/Select";
import { StatusPill } from "@/components/StatusPill/StatusPill";
import { usePublicationAnalytics } from "@/hooks/useAnalyticsData";
import { useCopyToClipboard } from "@/hooks/useCopyToClipboard";
import { useDuplicatePublication, useImportHotspots, useRestoreVersion } from "@/hooks/usePageManager";
import { useChangePublicationStatus, usePublication, usePublications, useSchedulePublication, useUpdatePublication, useVersions } from "@/hooks/usePublications";
import type { PublicationDetail } from "@/types/api";
import { useWorkspace } from "@/hooks/useWorkspace";
import { isPublicStatus, type PublicationStatus } from "@/types/enums";
import { ApiRequestError } from "@/utils/apiClient";
import { timeAgo } from "@/utils/format";
import { hasEditRights } from "@/utils/roles";
import { publicationTabs } from "@/utils/publicationTabs";
import styles from "./page.module.css";

const STATUS_OPTIONS: { value: PublicationStatus; label: string; description: string }[] = [
  { value: "draft", label: "Draft", description: "Only your team can see it" },
  { value: "unlisted", label: "Unlisted", description: "Anyone with the link" },
  { value: "live", label: "Live", description: "Public and embeddable" },
  { value: "archived", label: "Archived", description: "Hidden from lists and readers" },
];

export default function PublicationOverviewPage() {
  return (
    <Suspense fallback={<div className={styles.page} />}>
      <Overview />
    </Suspense>
  );
}

function Overview() {
  const { workspace: ws, id } = useParams<{ workspace: string; id: string }>();
  const workspace = useWorkspace(ws);
  const pub = usePublication(id);
  const versions = useVersions(id);
  const stats = usePublicationAnalytics(id, 30);
  const changeStatus = useChangePublicationStatus(ws);
  const link = useCopyToClipboard();
  const embed = useCopyToClipboard();
  const canEdit = hasEditRights(workspace.data?.role);
  const base = `/w/${ws}/p/${id}`;
  const [restoreVersion, setRestoreVersion] = useState<number | null>(null);
  const restore = useRestoreVersion(ws, id);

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
  if (!p) return <div className={styles.page} />;

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const viewerUrl = `${origin}${p.viewerUrl}`;
  const embedCode = `<iframe src="${viewerUrl}/embed" width="100%" height="640" style="border:0" allowfullscreen title="${p.name.replace(/"/g, "&quot;")}"></iframe>`;
  const ready = p.processingStatus === "ready";
  const shareable = isPublicStatus(p.status);

  return (
    <div className={styles.page}>
      <title>{`${p.name} · Overview`}</title>
      <PageHeader
        crumbs={
          <>
            <Link href={`/w/${ws}`}>Publications</Link> /
          </>
        }
        title={p.name}
        actions={
          <>
            <a className={styles.secondaryLink} href={`${p.viewerUrl}${shareable ? "" : "?preview=1"}`} target="_blank" rel="noreferrer">
              {shareable ? "View ↗" : "Preview ↗"}
            </a>
            {canEdit && ready && (
              <Link className={styles.primaryLink} href={`${base}/edit`}>
                Edit hotspots
              </Link>
            )}
          </>
        }
        tabs={publicationTabs(base, "overview")}
      />

      <div className={styles.layout}>
        <aside className={styles.coverCard}>
          <div className={styles.cover}>
            {p.coverUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- cover image from our API
              <img src={p.coverUrl} alt="" />
            ) : (
              <span className={styles.placeholder}>PDF</span>
            )}
          </div>
          <dl className={styles.details}>
            <div>
              <dt>Status</dt>
              <dd>
                <StatusPill status={p.processingStatus === "ready" ? p.status : p.processingStatus} />
              </dd>
            </div>
            <div>
              <dt>Pages</dt>
              <dd>
                {p.pageCount} · {p.layout === "booklet" ? "Booklet" : "Single page"}
              </dd>
            </div>
            <div>
              <dt>Published</dt>
              <dd>{p.publishedVersion ? `v${p.publishedVersion} · ${timeAgo(new Date(p.publishedAt!))}` : "Not yet"}</dd>
            </div>
            <div>
              <dt>Edited</dt>
              <dd>{timeAgo(new Date(p.updatedAt))}</dd>
            </div>
            <div>
              <dt>Address</dt>
              <dd>
                <code>{p.viewerUrl}</code>
              </dd>
            </div>
          </dl>
          {p.hasUnpublishedChanges && <p className={styles.note}>Edits are waiting to be published.</p>}
        </aside>

        <div className={styles.main}>
          {canEdit && (
            <section className={styles.card}>
              <h2>Visibility</h2>
              <Select
                ariaLabel="Status"
                value={p.status}
                disabled={changeStatus.isPending}
                onChange={(status) => changeStatus.mutate({ id: p.id, status })}
                options={STATUS_OPTIONS.map((o) => ({ ...o, disabled: !ready && isPublicStatus(o.value) }))}
              />
              <FormError error={changeStatus.error} />
              <PasswordSetting ws={ws} pub={p} />
              <Schedule ws={ws} pub={p} />
            </section>
          )}

          <section className={styles.card}>
            <h2>Share</h2>
            {!shareable && <p className={styles.muted}>Set the status to Live or Unlisted before you share. Until then the link only works for your team.</p>}
            <label className={styles.copyRow}>
              <span className="sr-only">Public link</span>
              <input readOnly value={viewerUrl} onFocus={(e) => e.currentTarget.select()} />
              <button type="button" onClick={() => link.copy(viewerUrl)}>
                {link.copied ? "Copied" : "Copy link"}
              </button>
            </label>
            <ShortLink ws={ws} pub={p} origin={origin} canEdit={canEdit} />
            <div className={styles.embed}>
              <div className={styles.embedHead}>
                <b>Embed on your website</b>
                <button type="button" onClick={() => embed.copy(embedCode)}>
                  {embed.copied ? "Copied" : "Copy code"}
                </button>
              </div>
              <pre>{embedCode}</pre>
              <small>Custom-action hotspots send a <code>flipbook:action</code> message to your page.</small>
            </div>
          </section>

          <section className={styles.card}>
            <div className={styles.cardHead}>
              <h2>Last 30 days</h2>
              <Link href={`${base}/analytics`}>All analytics →</Link>
            </div>
            {stats.data && <KpiTiles totals={stats.data.totals} />}
          </section>

          <section className={styles.card}>
            <h2>Published versions</h2>
            {versions.data?.length ? (
              <ol className={styles.versions}>
                {versions.data.map((v) => (
                  <li key={v.version}>
                    <b>v{v.version}</b>
                    <span>{new Date(v.publishedAt).toLocaleString()}</span>
                    <span className={styles.muted}>by {v.publishedBy}</span>
                    {v.version === p.publishedVersion && <em>Current</em>}
                    {canEdit && (
                      <button type="button" className={styles.restoreBtn} onClick={() => setRestoreVersion(v.version)}>
                        Restore
                      </button>
                    )}
                  </li>
                ))}
              </ol>
            ) : (
              <p className={styles.muted}>Not published yet.</p>
            )}
          </section>

          {canEdit && ready && <Tools ws={ws} pub={p} />}
        </div>
      </div>

      <Modal
        open={restoreVersion != null}
        title={`Restore version ${restoreVersion}?`}
        onClose={() => !restore.isPending && setRestoreVersion(null)}
        footer={
          <>
            <Button onClick={() => setRestoreVersion(null)} disabled={restore.isPending}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={restore.isPending}
              onClick={() => restore.mutateAsync(restoreVersion!).then(() => setRestoreVersion(null), () => {})}
            >
              {restore.isPending ? "Restoring…" : "Restore to draft"}
            </Button>
          </>
        }
      >
        <FormError error={restore.error} />
        <p className={styles.muted}>
          The hotspots and contents of v{restoreVersion} replace the current draft. The pages themselves stay as they are now. Readers keep seeing the
          published version until you publish again.
        </p>
      </Modal>
    </div>
  );
}

/** Readers need a password to open the publication (team members never do). */
/**
 * Short public link /c/<alias>: easier to type, print or say than /v/<workspace>/<slug>.
 * Unique across all workspaces; the long link keeps working.
 */
function ShortLink({ ws, pub, origin, canEdit }: { ws: string; pub: PublicationDetail; origin: string; canEdit: boolean }) {
  const update = useUpdatePublication(ws);
  const copy = useCopyToClipboard();
  const [editing, setEditing] = useState(false);
  const [alias, setAlias] = useState(pub.alias ?? pub.slug);
  const valid = /^[a-z0-9](?:[a-z0-9-]{1,58}[a-z0-9])$/.test(alias);
  const shortUrl = pub.alias ? `${origin}/c/${pub.alias}` : null;
  const save = (value: string | null) =>
    update.mutateAsync({ id: pub.id, alias: value }).then(() => setEditing(false), () => {});

  return (
    <div className={styles.shortLink}>
      <b>Short link</b>
      {shortUrl && !editing ? (
        <>
          <label className={styles.copyRow}>
            <span className="sr-only">Short link</span>
            <input readOnly value={shortUrl} onFocus={(e) => e.currentTarget.select()} />
            <button type="button" onClick={() => copy.copy(shortUrl)}>
              {copy.copied ? "Copied" : "Copy"}
            </button>
          </label>
          {canEdit && (
            <span className={styles.plannedBtns}>
              <button type="button" onClick={() => (setAlias(pub.alias ?? ""), setEditing(true))}>
                Change
              </button>
              <button type="button" onClick={() => save(null)} disabled={update.isPending}>
                Remove
              </button>
            </span>
          )}
        </>
      ) : canEdit ? (
        <form
          className={styles.aliasRow}
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) void save(alias);
          }}
        >
          <span className={styles.aliasPrefix}>{origin.replace(/^https?:\/\//, "")}/c/</span>
          <input
            value={alias}
            onChange={(e) => setAlias(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 60))}
            aria-label="Short link name"
            aria-invalid={!valid}
            placeholder="spring-sale"
          />
          <Button size="sm" type="submit" disabled={!valid || update.isPending}>
            {pub.alias ? "Save" : "Create"}
          </Button>
          {editing && (
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          )}
        </form>
      ) : (
        <p className={styles.muted}>No short link yet.</p>
      )}
      {canEdit && (editing || !shortUrl) && (
        <small className={styles.muted}>3–60 lowercase letters, numbers and dashes. The link above keeps working too.</small>
      )}
      <FormError error={update.error} />
    </div>
  );
}

function PasswordSetting({ ws, pub }: { ws: string; pub: PublicationDetail }) {
  const update = useUpdatePublication(ws);
  const [editing, setEditing] = useState(false);
  const [password, setPassword] = useState("");
  const save = (value: string | null) =>
    update.mutateAsync({ id: pub.id, password: value }).then(() => {
      setEditing(false);
      setPassword("");
    }, () => {});

  return (
    <div className={styles.schedule}>
      <b>Password</b>
      {pub.passwordProtected && !editing ? (
        <div className={styles.planned}>
          <span>🔒 Readers need a password</span>
          <span className={styles.plannedBtns}>
            <button type="button" onClick={() => setEditing(true)}>
              Change
            </button>
            <button type="button" onClick={() => save(null)} disabled={update.isPending}>
              Remove
            </button>
          </span>
        </div>
      ) : editing || pub.passwordProtected ? null : (
        <p className={styles.muted}>Anyone with the link can open it. Add a password to share it with a few people only.</p>
      )}
      {(editing || !pub.passwordProtected) && (
        <form
          className={styles.scheduleRow}
          onSubmit={(e) => {
            e.preventDefault();
            void save(password);
          }}
        >
          <input
            type="text"
            className={styles.passwordInput}
            placeholder={pub.passwordProtected ? "New password" : "Set a password"}
            value={password}
            minLength={4}
            maxLength={100}
            autoComplete="off"
            onChange={(e) => setPassword(e.target.value)}
            aria-label="Password"
          />
          <Button size="sm" type="submit" disabled={password.length < 4 || update.isPending}>
            {pub.passwordProtected ? "Save" : "Protect"}
          </Button>
          {editing && (
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          )}
        </form>
      )}
      {pub.passwordProtected && <small className={styles.muted}>Changing or removing it asks everyone for the new password again.</small>}
      <FormError error={update.error} />
    </div>
  );
}

/** Go live / back to draft at a set time (the worker applies it within a minute). */
function Schedule({ ws, pub }: { ws: string; pub: PublicationDetail }) {
  const schedule = useSchedulePublication(ws);
  const [kind, setKind] = useState<"live" | "draft">(pub.status === "live" ? "draft" : "live");
  const [at, setAt] = useState("");
  const planned = [
    pub.publishAt ? { status: "live" as const, label: "Goes live", at: pub.publishAt } : null,
    pub.unpublishAt ? { status: "draft" as const, label: "Back to draft", at: pub.unpublishAt } : null,
  ].filter((x) => x !== null);

  return (
    <div className={styles.schedule}>
      <b>Schedule</b>
      {planned.map((x) => (
        <div key={x.status} className={styles.planned}>
          <span>
            {x.label} {new Date(x.at).toLocaleString()}
          </span>
          <button type="button" onClick={() => schedule.mutate({ id: pub.id, status: x.status, at: null })} disabled={schedule.isPending}>
            Cancel
          </button>
        </div>
      ))}
      <div className={styles.scheduleRow}>
        <Select
          ariaLabel="Scheduled change"
          value={kind}
          onChange={setKind}
          options={[
            { value: "live", label: "Go live" },
            { value: "draft", label: "Back to draft" },
          ]}
        />
        <input type="datetime-local" aria-label="When" value={at} onChange={(e) => setAt(e.target.value)} />
        <Button
          size="sm"
          disabled={!at || schedule.isPending}
          onClick={() => schedule.mutateAsync({ id: pub.id, status: kind, at: new Date(at).toISOString() }).then(() => setAt(""), () => {})}
        >
          Schedule
        </Button>
      </div>
      <FormError error={schedule.error} />
    </div>
  );
}

/** Duplicate, and copy hotspots from another publication. */
function Tools({ ws, pub }: { ws: string; pub: PublicationDetail }) {
  const router = useRouter();
  const duplicate = useDuplicatePublication(ws);
  const copy = useImportHotspots(ws, pub.id);
  const others = usePublications(ws);
  const [from, setFrom] = useState("");
  const [mode, setMode] = useState<"append" | "replace">("append");
  const options = (others.data?.items ?? []).filter((o) => o.id !== pub.id && o.processingStatus === "ready");

  return (
    <section className={styles.card}>
      <h2>Tools</h2>
      <div className={styles.tool}>
        <span>
          <b>Duplicate</b>
          <small>A new draft with the same pages, hotspots and contents.</small>
        </span>
        <Button
          size="sm"
          disabled={duplicate.isPending}
          onClick={() => duplicate.mutateAsync({ id: pub.id }).then((c) => router.push(`/w/${ws}/p/${c.id}`), () => {})}
        >
          {duplicate.isPending ? "Copying…" : "Duplicate"}
        </Button>
      </div>
      <FormError error={duplicate.error} />
      <div className={styles.tool}>
        <span>
          <b>Copy hotspots</b>
          <small>From another publication onto the same page numbers, for a reprint or a new edition.</small>
        </span>
      </div>
      <div className={styles.scheduleRow}>
        <Select
          ariaLabel="Copy hotspots from"
          value={from}
          onChange={setFrom}
          placeholder="Pick a publication…"
          options={options.map((o) => ({ value: o.id, label: o.name, description: `${o.pageCount} pages` }))}
        />
        <Select
          ariaLabel="How"
          value={mode}
          onChange={setMode}
          options={[
            { value: "append", label: "Add to mine" },
            { value: "replace", label: "Replace mine" },
          ]}
        />
        <Button size="sm" disabled={!from || copy.isPending} onClick={() => copy.mutate({ fromPublicationId: from, mode })}>
          {copy.isPending ? "Copying…" : "Copy"}
        </Button>
      </div>
      {copy.data && <p className={styles.muted}>Copied {copy.data.copied} hotspots into the draft.</p>}
      <FormError error={copy.error} />
    </section>
  );
}
