"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { Copy, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/Button/Button";
import { EmptyState } from "@/components/EmptyState/EmptyState";
import { FormError, fieldErrors } from "@/components/FormError/FormError";
import { Modal } from "@/components/Modal/Modal";
import { PageHeader } from "@/components/PageHeader/PageHeader";
import { Select } from "@/components/Select/Select";
import { TextField } from "@/components/TextField/TextField";
import { FORM_DEFAULTS, ViewerSettingsForm } from "@/components/ViewerSettingsForm/ViewerSettingsForm";
import { useFolders } from "@/hooks/useFolders";
import { useDuplicatePublication } from "@/hooks/usePageManager";
import { isConverting, useDeletePublication, usePublication, useUpdatePublication } from "@/hooks/usePublications";
import { useRebuildCatalog } from "@/hooks/useCatalogs";
import { CATALOG_LAYOUT_LABELS } from "@/types/catalog";
import { useWorkspace } from "@/hooks/useWorkspace";
import type { PublicationDetail } from "@/types/api";
import type { PublicationLayout } from "@/types/enums";
import { resolveSidebar, type ViewerSettings } from "@/types/settings";
import { ApiRequestError } from "@/utils/apiClient";
import { folderOptions } from "@/utils/folderTree";
import { publicationTabs } from "@/utils/publicationTabs";
import { hasEditRights } from "@/utils/roles";
import styles from "./page.module.css";

/**
 * Settings for one publication (/w/<ws>/p/<id>/settings):
 *  - General: name, address, folder, page layout
 *  - Reader: the flipbook's look and behaviour (page turn effect, page numbers, sidebar, colours,
 *    online orders…). Starts from the workspace's settings; only what differs is stored here.
 *  - Duplicate or delete
 * Visibility, password, schedule and sharing stay on the Overview tab.
 */
export default function PublicationSettingsPage() {
  return (
    <Suspense fallback={<div className={styles.page} />}>
      <PublicationSettings />
    </Suspense>
  );
}

const SECTIONS = [
  { id: "general", label: "General" },
  { id: "catalog", label: "Catalog" },
  { id: "reader", label: "Reader" },
  { id: "danger", label: "Duplicate or delete" },
];

function PublicationSettings() {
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
  const canEdit = hasEditRights(workspace.data?.role);

  return (
    <div className={styles.page}>
      <title>{`${p.name} · Settings`}</title>
      <PageHeader
        crumbs={
          <>
            <Link href={`/w/${ws}`}>Publications</Link> /
          </>
        }
        title={p.name}
        description="Everything about this flipbook: its name and address, how readers see it, and online orders."
        tabs={publicationTabs(base, "settings")}
      />
      <div className={styles.layout}>
        <nav className={styles.sectionNav} aria-label="Settings sections">
          {SECTIONS.filter((s) => s.id !== "catalog" || p.recipe).map((s) => (
            <a key={s.id} href={`#${s.id}`}>
              {s.label}
            </a>
          ))}
        </nav>
        <div className={styles.sections}>
          <GeneralCard key={`${p.name}|${p.slug}|${p.folderId}|${p.layout}`} ws={ws} pub={p} canEdit={canEdit} />
          {p.recipe && <CatalogCard ws={ws} pub={p} canEdit={canEdit} />}
          <ReaderSettings key={JSON.stringify(p.settings)} ws={ws} pub={p} wsSettings={wsSettings} canEdit={canEdit} />
          {canEdit && <DangerZone ws={ws} pub={p} />}
        </div>
      </div>
    </div>
  );
}

// ---- General ----------------------------------------------------------------------

function GeneralCard({ ws, pub, canEdit }: { ws: string; pub: PublicationDetail; canEdit: boolean }) {
  const update = useUpdatePublication(ws);
  const folders = useFolders(ws);
  const [name, setName] = useState(pub.name);
  const [slug, setSlug] = useState(pub.slug);
  const [folderId, setFolderId] = useState(pub.folderId ?? "");
  const [layout, setLayout] = useState<PublicationLayout>(pub.layout);
  const [saved, setSaved] = useState(false);
  const errors = fieldErrors(update.error);
  const slugValid = /^[a-z0-9-]{2,120}$/.test(slug);
  const changed = name.trim() !== pub.name || slug !== pub.slug || folderId !== (pub.folderId ?? "") || layout !== pub.layout;

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaved(false);
    await update.mutateAsync({
      id: pub.id,
      ...(name.trim() !== pub.name ? { name: name.trim() } : {}),
      ...(slug !== pub.slug ? { slug } : {}),
      ...(folderId !== (pub.folderId ?? "") ? { folderId: folderId || null } : {}),
      ...(layout !== pub.layout ? { layout } : {}),
    });
    setSaved(true);
  }

  return (
    <section id="general" className={styles.card} aria-labelledby="general-h">
      <header className={styles.cardHead}>
        <h2 id="general-h">General</h2>
        <p>The name your team sees, and the address readers open.</p>
      </header>
      <form className={styles.form} onSubmit={(e) => save(e).catch(() => {})}>
        <fieldset disabled={!canEdit} className={styles.fields}>
          <TextField label="Name" value={name} maxLength={200} required onChange={(e) => (setName(e.target.value), setSaved(false))} error={errors.name} />
          <TextField
            label="Address"
            value={slug}
            onChange={(e) => (setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 120)), setSaved(false))}
            error={!slugValid ? "Use 2–120 lowercase letters, numbers and dashes" : errors.slug}
            hint={
              <>
                Readers open <code>/v/{ws}/{slug || "…"}</code>. Changing it breaks links already shared (short links keep working).
              </>
            }
          />
          <div className={styles.twoCols}>
            <Select
              label="Folder"
              value={folderId}
              disabled={!canEdit}
              onChange={(v) => (setFolderId(v), setSaved(false))}
              options={folderOptions(folders.data ?? [])}
            />
            <Select
              label="Page layout"
              value={layout}
              disabled={!canEdit}
              onChange={(v) => (setLayout(v), setSaved(false))}
              options={[
                { value: "booklet", label: "Booklet", description: "Cover alone, then two-page spreads" },
                { value: "single", label: "Single pages", description: "One page at a time, also on desktop" },
              ]}
            />
          </div>
        </fieldset>
        <FormError error={update.error} />
        {canEdit && (
          <div className={styles.actions}>
            <Button variant="primary" type="submit" disabled={!changed || !slugValid || !name.trim() || update.isPending}>
              {update.isPending ? "Saving…" : "Save changes"}
            </Button>
            {saved && <span className={styles.ok}>Saved.</span>}
          </div>
        )}
      </form>
    </section>
  );
}

// ---- Reader -----------------------------------------------------------------------

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** Two sidebars are the same when readers would see the same items in the same order. */
const sameSidebar = (a: ViewerSettings["sidebar"], b: ViewerSettings["sidebar"]) =>
  same(resolveSidebar({ sidebar: a }), resolveSidebar({ sidebar: b }));

function ReaderSettings({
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
    <div id="reader" className={styles.readerSection}>
      <p className={styles.note}>
        {overrides > 0 ? (
          <>
            <span>
              <b>
                {overrides} reader setting{overrides === 1 ? "" : "s"}
              </b>{" "}
              differ from the workspace. Everything else follows{" "}
              <Link href={`/w/${ws}/settings?tab=viewer`}>Settings › Viewer</Link>.
            </span>
            {canEdit && (
              <Button size="sm" disabled={update.isPending} onClick={() => update.mutateAsync({ id: pub.id, settings: {} }).catch(() => {})}>
                Use workspace settings
              </Button>
            )}
          </>
        ) : (
          <span>
            Follows the workspace (<Link href={`/w/${ws}/settings?tab=viewer`}>Settings › Viewer</Link>). Change anything below to make
            this flipbook different.
          </span>
        )}
        <span className={styles.noteSmall}>Changes reach readers right away; no need to publish again.</span>
      </p>
      <ViewerSettingsForm
        settings={effective}
        canEdit={canEdit}
        pending={update.isPending}
        error={update.error}
        allowJson={false}
        title="Reader"
        description="Page turn effect, page numbers, sidebar, colours and online orders for this flipbook."
        onSave={(next) => save(next)}
      />
    </div>
  );
}

// ---- Duplicate / delete -------------------------------------------------------------

/** For catalogs built from the product feed: what is in it, and rebuilding with fresh products and prices. */
function CatalogCard({ ws, pub, canEdit }: { ws: string; pub: PublicationDetail; canEdit: boolean }) {
  const rebuild = useRebuildCatalog(ws, pub.id);
  const [confirm, setConfirm] = useState(false);
  const recipe = pub.recipe!;
  const busy = isConverting(pub) || rebuild.isPending;
  return (
    <section id="catalog" className={styles.card} aria-labelledby="catalog-h">
      <header className={styles.cardHead}>
        <h2 id="catalog-h">Catalog</h2>
        <p>Built from your product feed. Rebuild it to bring in new products, prices and pictures.</p>
      </header>
      <ol className={styles.recipeList}>
        {recipe.sections.map((s, i) => (
          <li key={s.id}>
            <span>{String(i + 1).padStart(2, "0")}</span>
            <b>{s.title}</b>
            <small>
              {s.products.mode === "skus"
                ? `${s.products.skus.length} picked SKUs`
                : [s.products.category && `Category “${s.products.category}”`, s.products.brand && `Brand “${s.products.brand}”`, s.products.q && `Matching “${s.products.q}”`].filter(Boolean).join(" · ") || "All products"}
              {" · "}
              {CATALOG_LAYOUT_LABELS[s.layout].label}
            </small>
          </li>
        ))}
      </ol>
      {canEdit && (
        <div className={styles.dangerRow}>
          <span>
            <b>Rebuild from the feed</b>
            <small>Makes the pages again with today&rsquo;s products and prices. Hotspots you changed by hand on these pages are replaced.</small>
          </span>
          <Button disabled={busy} onClick={() => setConfirm(true)}>
            <RefreshCw size={15} aria-hidden="true" /> {busy ? "Building…" : "Rebuild"}
          </Button>
        </div>
      )}
      <FormError error={rebuild.error} />
      <Modal
        open={confirm}
        title="Rebuild this catalog?"
        onClose={() => setConfirm(false)}
        footer={
          <>
            <Button onClick={() => setConfirm(false)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                setConfirm(false);
                rebuild.mutate(undefined);
              }}
            >
              Rebuild
            </Button>
          </>
        }
      >
        <p className={styles.modalText}>
          The pages are made again from the feed. Readers keep seeing the published version until you publish again.
        </p>
      </Modal>
    </section>
  );
}

function DangerZone({ ws, pub }: { ws: string; pub: PublicationDetail }) {
  const router = useRouter();
  const duplicate = useDuplicatePublication(ws);
  const remove = useDeletePublication(ws);
  const [confirm, setConfirm] = useState(false);
  const [typed, setTyped] = useState("");

  return (
    <section id="danger" className={styles.card} aria-labelledby="danger-h">
      <header className={styles.cardHead}>
        <h2 id="danger-h">Duplicate or delete</h2>
      </header>
      <div className={styles.dangerRow}>
        <span>
          <b>Duplicate</b>
          <small>A copy with the same pages, hotspots, contents and settings, as a draft.</small>
        </span>
        <Button
          disabled={duplicate.isPending}
          onClick={() =>
            duplicate
              .mutateAsync({ id: pub.id, name: `${pub.name} (copy)`, folderId: pub.folderId })
              .then((copy) => router.push(`/w/${ws}/p/${copy.id}`))
              .catch(() => {})
          }
        >
          <Copy size={15} aria-hidden="true" /> {duplicate.isPending ? "Copying…" : "Duplicate"}
        </Button>
      </div>
      <FormError error={duplicate.error} />
      <div className={`${styles.dangerRow} ${styles.dangerRed}`}>
        <span>
          <b>Delete this publication</b>
          <small>Removes its pages, hotspots, statistics and links for good. Orders already placed stay under Sales.</small>
        </span>
        <Button variant="danger" onClick={() => setConfirm(true)}>
          <Trash2 size={15} aria-hidden="true" /> Delete
        </Button>
      </div>
      <Modal
        open={confirm}
        title={`Delete “${pub.name}”?`}
        onClose={() => (setConfirm(false), setTyped(""))}
        footer={
          <>
            <Button onClick={() => (setConfirm(false), setTyped(""))}>Cancel</Button>
            <Button
              variant="danger"
              disabled={typed.trim() !== pub.name || remove.isPending}
              onClick={() =>
                remove
                  .mutateAsync(pub.id)
                  .then(() => router.replace(`/w/${ws}`))
                  .catch(() => {})
              }
            >
              {remove.isPending ? "Deleting…" : "Delete for good"}
            </Button>
          </>
        }
      >
        <p className={styles.modalText}>
          This cannot be undone. Readers with the link will see &ldquo;not available&rdquo;. Type the name to confirm.
        </p>
        <TextField label="Publication name" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={pub.name} autoFocus />
        <FormError error={remove.error} />
      </Modal>
    </section>
  );
}
