"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  LayoutGrid,
  LayoutList,
  Grid3x3,
  PanelTop,
  Plus,
  Sparkles,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/Button/Button";
import { FormError } from "@/components/FormError/FormError";
import { MediaPicker } from "@/components/MediaLibrary/MediaLibrary";
import { PageHeader } from "@/components/PageHeader/PageHeader";
import { Select } from "@/components/Select/Select";
import { Switch } from "@/components/Switch/Switch";
import { TextField } from "@/components/TextField/TextField";
import { useCatalogPreview, useCreateCatalog, useProductFacets } from "@/hooks/useCatalogs";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import {
  CATALOG_LAYOUT_LABELS,
  CATALOG_LAYOUTS,
  PAGE_SIZE_POINTS,
  catalogRecipeSchema,
  type CatalogLayout,
  type CatalogPageSize,
  type CatalogRecipe,
} from "@/types/catalog";
import type { PublicationLayout } from "@/types/enums";
import styles from "./page.module.css";

/**
 * Create catalog: build a flipbook from the product feed. Four steps (products, look, cover
 * and back page, review) with a live preview of the real pages on the right.
 */

type Source = "all" | "category" | "brand" | "search" | "skus";

type SectionDraft = {
  id: string;
  title: string;
  intro: string;
  layout: CatalogLayout;
  source: Source;
  value: string;
  skus: string;
  limit: number;
};

type Draft = {
  title: string;
  subtitle: string;
  coverAssetId: string | null;
  coverThumb: string | null;
  pageSize: CatalogPageSize;
  accentColor: string;
  show: { price: boolean; sku: boolean; brand: boolean; description: boolean };
  contentsPage: boolean;
  dividers: boolean;
  quickAdd: boolean;
  layout: PublicationLayout;
  backText: string;
  backUrl: string;
  sections: SectionDraft[];
};

const SWATCHES = ["#1d4d43", "#0f766e", "#1d4ed8", "#7c3aed", "#be123c", "#c2410c", "#811459", "#111827"];
const LAYOUT_ICONS: Record<CatalogLayout, LucideIcon> = { grid4: LayoutGrid, grid9: Grid3x3, hero: PanelTop, list: LayoutList };
const STEPS = ["Products", "Look", "Cover & back", "Review"] as const;

const newId = () => crypto.randomUUID().slice(0, 8);
const section = (over: Partial<SectionDraft> = {}): SectionDraft => ({
  id: newId(),
  title: "All products",
  intro: "",
  layout: "grid4",
  source: "all",
  value: "",
  skus: "",
  limit: 48,
  ...over,
});

const INITIAL: Draft = {
  title: "",
  subtitle: "",
  coverAssetId: null,
  coverThumb: null,
  pageSize: "a4",
  accentColor: "#1d4d43",
  show: { price: true, sku: true, brand: true, description: false },
  contentsPage: true,
  dividers: true,
  quickAdd: true,
  layout: "booklet",
  backText: "",
  backUrl: "",
  sections: [section()],
};

/** The recipe the server gets, or the first problem with the draft. */
function toRecipe(d: Draft): { recipe: CatalogRecipe } | { error: string } {
  const parsed = catalogRecipeSchema.safeParse({
    pageSize: d.pageSize,
    accentColor: d.accentColor,
    show: d.show,
    contentsPage: d.contentsPage,
    dividers: d.dividers,
    quickAdd: d.quickAdd,
    cover: { title: d.title.trim() || "Untitled catalog", subtitle: d.subtitle.trim() || undefined, imageAssetId: d.coverAssetId ?? undefined },
    sections: d.sections.map((s) => ({
      id: s.id,
      title: s.title,
      intro: s.intro.trim() || undefined,
      layout: s.layout,
      products:
        s.source === "skus"
          ? { mode: "skus", skus: s.skus.split(/[\s,;]+/).filter(Boolean) }
          : {
              mode: "filter",
              limit: s.limit,
              ...(s.source === "category" && s.value ? { category: s.value } : {}),
              ...(s.source === "brand" && s.value ? { brand: s.value } : {}),
              ...(s.source === "search" && s.value.trim() ? { q: s.value.trim() } : {}),
            },
    })),
    backPage: d.backText.trim() || d.backUrl.trim() ? { text: d.backText.trim() || undefined, url: d.backUrl.trim() || undefined } : undefined,
  });
  if (parsed.success) return { recipe: parsed.data };
  const issue = parsed.error.issues[0];
  const where = issue.path[0] === "sections" && typeof issue.path[1] === "number" ? `Section ${issue.path[1] + 1}: ` : "";
  return { error: `${where}${issue.message}` };
}

export default function NewCatalogPage() {
  return (
    <Suspense fallback={<div className={styles.page} />}>
      <NewCatalog />
    </Suspense>
  );
}

function NewCatalog() {
  const { workspace: ws } = useParams<{ workspace: string }>();
  const folderId = useSearchParams().get("folder");
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(INITIAL);
  const [step, setStep] = useState(0);
  const [page, setPage] = useState(0);
  const facets = useProductFacets(ws);
  const create = useCreateCatalog(ws);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const setSection = (id: string, patch: Partial<SectionDraft>) =>
    setDraft((d) => ({ ...d, sections: d.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));

  const built = useMemo(() => toRecipe(draft), [draft]);
  // Preview a moment after typing stops.
  const settled = useDebouncedValue(JSON.stringify("recipe" in built ? built.recipe : null), 500);
  const previewRecipe = useMemo(() => JSON.parse(settled) as CatalogRecipe | null, [settled]);
  const preview = useCatalogPreview(ws, previewRecipe, page);
  const pv = preview.data;
  const countOf = (id: string) => pv?.counts.find((c) => c.sectionId === id)?.products;

  const onePerCategory = () => {
    const cats = (facets.data?.categories ?? []).slice(0, 8);
    if (!cats.length) return;
    set(
      "sections",
      cats.map((c) => section({ title: c.name.split(/[>/]/).pop()!.trim().slice(0, 80), source: "category", value: c.name })),
    );
  };

  const submit = async () => {
    if (!("recipe" in built)) return;
    const pub = await create.mutateAsync({ name: draft.title.trim() || "Untitled catalog", folderId, layout: draft.layout, recipe: built.recipe });
    router.push(`/w/${ws}/p/${pub.id}`);
  };

  const noProducts = facets.data && facets.data.total === 0;

  return (
    <div className={styles.page}>
      <title>Create catalog</title>
      <PageHeader
        crumbs={
          <>
            <Link href={`/w/${ws}`}>Publications</Link> /
          </>
        }
        title="Create catalog"
      />

      {noProducts ? (
        <div className={styles.emptyNote}>
          <Sparkles size={20} aria-hidden="true" />
          <div>
            <b>Add a product feed first</b>
            <p>Catalogs are built from your products. Connect a feed on the Products page, then come back.</p>
          </div>
          <Link className={styles.linkBtn} href={`/w/${ws}/products`}>
            Go to Products
          </Link>
        </div>
      ) : (
        <div className={styles.layout}>
          <div className={styles.formCol}>
            <ol className={styles.steps}>
              {STEPS.map((label, i) => (
                <li key={label}>
                  <button type="button" className={i === step ? styles.stepOn : i < step ? styles.stepDone : ""} onClick={() => setStep(i)}>
                    <span className={styles.stepNum}>{i < step ? <Check size={13} strokeWidth={3} /> : i + 1}</span>
                    {label}
                  </button>
                </li>
              ))}
            </ol>

            <div className={styles.card}>
              {step === 0 && (
                <>
                  <div className={styles.cardHead}>
                    <h2>What goes in</h2>
                    <p>Give the catalog a title, then add sections. Each section becomes a chapter in the contents.</p>
                  </div>
                  <TextField label="Catalog title" value={draft.title} maxLength={120} placeholder="Spring collection 2027" onChange={(e) => set("title", e.target.value)} />

                  <div className={styles.sectionsHead}>
                    <h3>Sections</h3>
                    {(facets.data?.categories.length ?? 0) > 1 && (
                      <Button size="sm" variant="ghost" onClick={onePerCategory} title="Replace the sections with one per product category">
                        <Sparkles size={14} aria-hidden="true" /> One per category
                      </Button>
                    )}
                  </div>
                  <ol className={styles.sections}>
                    {draft.sections.map((s, i) => (
                      <SectionCard
                        key={s.id}
                        s={s}
                        index={i}
                        total={draft.sections.length}
                        count={countOf(s.id)}
                        categories={facets.data?.categories ?? []}
                        brands={facets.data?.brands ?? []}
                        onChange={(patch) => setSection(s.id, patch)}
                        onMove={(dir) =>
                          setDraft((d) => {
                            const list = [...d.sections];
                            [list[i], list[i + dir]] = [list[i + dir], list[i]];
                            return { ...d, sections: list };
                          })
                        }
                        onRemove={() => set("sections", draft.sections.filter((x) => x.id !== s.id))}
                      />
                    ))}
                  </ol>
                  <Button onClick={() => set("sections", [...draft.sections, section({ title: `Section ${draft.sections.length + 1}` })])} disabled={draft.sections.length >= 30}>
                    <Plus size={15} aria-hidden="true" /> Add section
                  </Button>
                </>
              )}

              {step === 1 && (
                <>
                  <div className={styles.cardHead}>
                    <h2>Look</h2>
                    <p>Page size, colour and what each product shows.</p>
                  </div>
                  <fieldset className={styles.group}>
                    <legend>Page size</legend>
                    <div className={styles.chips}>
                      {(Object.keys(PAGE_SIZE_POINTS) as CatalogPageSize[]).map((k) => (
                        <button key={k} type="button" aria-pressed={draft.pageSize === k} className={styles.chip} onClick={() => set("pageSize", k)}>
                          <span className={styles.pageIcon} style={{ aspectRatio: `${PAGE_SIZE_POINTS[k].w} / ${PAGE_SIZE_POINTS[k].h}` }} />
                          {PAGE_SIZE_POINTS[k].label}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                  <fieldset className={styles.group}>
                    <legend>Colour</legend>
                    <div className={styles.swatches}>
                      {SWATCHES.map((c) => (
                        <button
                          key={c}
                          type="button"
                          className={styles.swatch}
                          style={{ background: c }}
                          aria-label={`Colour ${c}`}
                          aria-pressed={draft.accentColor.toLowerCase() === c}
                          onClick={() => set("accentColor", c)}
                        />
                      ))}
                      <input
                        className={styles.hex}
                        value={draft.accentColor}
                        maxLength={7}
                        aria-label="Colour code"
                        onChange={(e) => set("accentColor", e.target.value.startsWith("#") ? e.target.value : `#${e.target.value}`)}
                      />
                    </div>
                  </fieldset>
                  <fieldset className={styles.group}>
                    <legend>On each product</legend>
                    {(
                      [
                        ["price", "Price", "Sale prices show with the old price struck through"],
                        ["brand", "Brand", ""],
                        ["sku", "SKU", ""],
                        ["description", "Description", "A few lines, on larger layouts"],
                      ] as const
                    ).map(([key, label, help]) => (
                      <ToggleRow key={key} label={label} help={help} checked={draft.show[key]} onChange={(v) => set("show", { ...draft.show, [key]: v })} />
                    ))}
                  </fieldset>
                  <fieldset className={styles.group}>
                    <legend>Pages</legend>
                    <ToggleRow label="Contents page" help="After the cover, with links to each section (two or more sections)" checked={draft.contentsPage} onChange={(v) => set("contentsPage", v)} />
                    <ToggleRow label="Section dividers" help="A full colour page with the section's title and intro" checked={draft.dividers} onChange={(v) => set("dividers", v)} />
                    <ToggleRow label="Add to cart on products" help="Readers can add a product without opening it" checked={draft.quickAdd} onChange={(v) => set("quickAdd", v)} />
                  </fieldset>
                  <Select
                    label="Reader layout"
                    value={draft.layout}
                    onChange={(v) => set("layout", v)}
                    options={[
                      { value: "booklet", label: "Booklet", description: "Two pages side by side, like a printed catalog" },
                      { value: "single", label: "Single pages", description: "One page at a time" },
                    ]}
                  />
                </>
              )}

              {step === 2 && (
                <>
                  <div className={styles.cardHead}>
                    <h2>Cover & back page</h2>
                    <p>Without a cover picture, the cover shows your first products.</p>
                  </div>
                  <TextField label="Title" value={draft.title} maxLength={120} placeholder="Spring collection 2027" onChange={(e) => set("title", e.target.value)} />
                  <TextField label="Subtitle" value={draft.subtitle} maxLength={200} placeholder="New pieces for kitchen and living" onChange={(e) => set("subtitle", e.target.value)} />
                  <CoverPicker ws={ws} thumb={draft.coverThumb} onPick={(id, thumb) => setDraft((d) => ({ ...d, coverAssetId: id, coverThumb: thumb }))} />
                  <TextField label="Back page text" value={draft.backText} maxLength={300} placeholder="Discover the full collection online" onChange={(e) => set("backText", e.target.value)} />
                  <TextField
                    label="Shop link"
                    hint="Shown on the back page as a button readers can click"
                    value={draft.backUrl}
                    placeholder="https://shop.example.com"
                    onChange={(e) => set("backUrl", e.target.value)}
                  />
                </>
              )}

              {step === 3 && (
                <>
                  <div className={styles.cardHead}>
                    <h2>Review</h2>
                    <p>Click a page to preview it. After creating, you can edit hotspots, publish and share it like any flipbook.</p>
                  </div>
                  {pv ? (
                    <>
                      <dl className={styles.summary}>
                        <div>
                          <dt>Pages</dt>
                          <dd>{pv.pageCount}</dd>
                        </div>
                        <div>
                          <dt>Products</dt>
                          <dd>{pv.counts.reduce((n, c) => n + c.products, 0)}</dd>
                        </div>
                        <div>
                          <dt>Sections</dt>
                          <dd>{pv.counts.filter((c) => c.products > 0).length}</dd>
                        </div>
                      </dl>
                      {pv.warnings.map((w) => (
                        <p key={w} className={styles.warning}>
                          {w}
                        </p>
                      ))}
                      <ol className={styles.pageList}>
                        {pv.pages.map((p, i) => (
                          <li key={i}>
                            <button type="button" aria-current={i === pv.page} onClick={() => setPage(i)}>
                              <span>{i + 1}</span>
                              {p.label}
                            </button>
                          </li>
                        ))}
                      </ol>
                    </>
                  ) : (
                    <p className={styles.muted}>Preparing the preview…</p>
                  )}
                </>
              )}
            </div>

            {"error" in built && <p className={styles.warning}>{built.error}</p>}
            <FormError error={create.error} />
            <div className={styles.nav}>
              <Button onClick={() => setStep(step - 1)} disabled={step === 0}>
                <ChevronLeft size={16} aria-hidden="true" /> Back
              </Button>
              {step < STEPS.length - 1 ? (
                <Button variant="primary" onClick={() => setStep(step + 1)}>
                  Next <ChevronRight size={16} aria-hidden="true" />
                </Button>
              ) : (
                <Button variant="primary" onClick={() => submit().catch(() => {})} disabled={!("recipe" in built) || create.isPending || (pv?.pageCount ?? 0) <= 2}>
                  {create.isPending ? "Creating…" : "Create catalog"}
                </Button>
              )}
            </div>
          </div>

          <aside className={styles.previewCol} aria-label="Preview">
            <div className={styles.previewCard}>
              <div className={styles.previewTop}>
                <b>{pv?.pages[pv.page]?.label ?? "Preview"}</b>
                <span>{pv ? `Page ${pv.page + 1} of ${pv.pageCount}` : ""}</span>
              </div>
              <div className={styles.previewStage} data-busy={preview.isFetching || undefined}>
                {pv ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={pv.image} alt={`Page ${pv.page + 1}: ${pv.pages[pv.page]?.label ?? ""}`} />
                ) : preview.error ? (
                  <FormError error={preview.error} />
                ) : (
                  <span className={styles.previewEmpty} />
                )}
              </div>
              <div className={styles.previewNav}>
                <Button size="sm" onClick={() => setPage(Math.max(0, (pv?.page ?? 0) - 1))} disabled={!pv || pv.page === 0} aria-label="Previous page">
                  <ChevronLeft size={16} />
                </Button>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, (pv?.pageCount ?? 1) - 1)}
                  value={pv?.page ?? 0}
                  onChange={(e) => setPage(Number(e.target.value))}
                  aria-label="Page"
                />
                <Button size="sm" onClick={() => setPage(Math.min((pv?.pageCount ?? 1) - 1, (pv?.page ?? 0) + 1))} disabled={!pv || pv.page >= pv.pageCount - 1} aria-label="Next page">
                  <ChevronRight size={16} />
                </Button>
              </div>
            </div>
            <p className={styles.previewNote}>Products, prices and pictures come from your feed. Rebuild the catalog later to refresh them.</p>
          </aside>
        </div>
      )}
    </div>
  );
}

function ToggleRow({ label, help, checked, onChange }: { label: string; help?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className={styles.toggleRow}>
      <span>
        <b>{label}</b>
        {help && <small>{help}</small>}
      </span>
      <Switch label={label} checked={checked} onChange={onChange} />
    </div>
  );
}

function SectionCard({
  s,
  index,
  total,
  count,
  categories,
  brands,
  onChange,
  onMove,
  onRemove,
}: {
  s: SectionDraft;
  index: number;
  total: number;
  count: number | undefined;
  categories: { name: string; count: number }[];
  brands: { name: string; count: number }[];
  onChange: (patch: Partial<SectionDraft>) => void;
  onMove: (dir: 1 | -1) => void;
  onRemove: () => void;
}) {
  const options = s.source === "category" ? categories : brands;
  return (
    <li className={styles.section}>
      <div className={styles.sectionTop}>
        <span className={styles.sectionNum}>{String(index + 1).padStart(2, "0")}</span>
        <input className={styles.sectionTitle} value={s.title} maxLength={80} aria-label={`Section ${index + 1} title`} onChange={(e) => onChange({ title: e.target.value })} />
        {count !== undefined && <span className={count ? styles.count : styles.countZero}>{count} product{count === 1 ? "" : "s"}</span>}
        <span className={styles.sectionTools}>
          <button type="button" onClick={() => onMove(-1)} disabled={index === 0} aria-label="Move up">
            <ArrowUp size={15} />
          </button>
          <button type="button" onClick={() => onMove(1)} disabled={index === total - 1} aria-label="Move down">
            <ArrowDown size={15} />
          </button>
          <button type="button" onClick={onRemove} disabled={total === 1} aria-label="Remove section">
            <Trash2 size={15} />
          </button>
        </span>
      </div>

      <div className={styles.sourceRow}>
        <Select
          label="Products"
          value={s.source}
          onChange={(v) => onChange({ source: v, value: "" })}
          options={[
            { value: "all", label: "All products" },
            { value: "category", label: "From a category" },
            { value: "brand", label: "From a brand" },
            { value: "search", label: "Matching words" },
            { value: "skus", label: "Pick by SKU" },
          ]}
        />
        {(s.source === "category" || s.source === "brand") &&
          (options.length ? (
            <Select
              label={s.source === "category" ? "Category" : "Brand"}
              value={s.value}
              placeholder="Choose…"
              onChange={(v) => onChange({ value: v, ...(s.title.startsWith("Section ") || s.title === "All products" ? { title: v.split(/[>/]/).pop()!.trim().slice(0, 80) } : {}) })}
              options={options.map((o) => ({ value: o.name, label: `${o.name} (${o.count})` }))}
            />
          ) : (
            <TextField label={s.source === "category" ? "Category" : "Brand"} value={s.value} onChange={(e) => onChange({ value: e.target.value })} />
          ))}
        {s.source === "search" && <TextField label="Words in the name or SKU" value={s.value} placeholder="mug" onChange={(e) => onChange({ value: e.target.value })} />}
        {s.source !== "skus" && (
          <TextField
            label="At most"
            type="number"
            min={1}
            max={300}
            value={s.limit}
            className={styles.limit}
            onChange={(e) => onChange({ limit: Math.max(1, Math.min(300, Number(e.target.value) || 1)) })}
          />
        )}
      </div>
      {s.source === "skus" && (
        <label className={styles.textareaField}>
          <span>SKUs, in the order you want them</span>
          <textarea rows={3} value={s.skus} placeholder="KT-2041, MG-1100, LP-0912" onChange={(e) => onChange({ skus: e.target.value })} />
        </label>
      )}

      <div className={styles.layoutPick} role="radiogroup" aria-label="Layout">
        {CATALOG_LAYOUTS.map((l) => {
          const Icon = LAYOUT_ICONS[l];
          return (
            <button key={l} type="button" role="radio" aria-checked={s.layout === l} className={styles.layoutOpt} onClick={() => onChange({ layout: l })} title={CATALOG_LAYOUT_LABELS[l].help}>
              <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
              {CATALOG_LAYOUT_LABELS[l].label}
            </button>
          );
        })}
      </div>

      <label className={styles.textareaField}>
        <span>Intro (optional, on the divider page)</span>
        <textarea rows={2} maxLength={600} value={s.intro} onChange={(e) => onChange({ intro: e.target.value })} />
      </label>
    </li>
  );
}

function CoverPicker({ ws, thumb, onPick }: { ws: string; thumb: string | null; onPick: (id: string | null, thumb: string | null) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.coverPick}>
      <span className={styles.coverLabel}>Cover picture</span>
      <div className={styles.coverRow}>
        <span className={styles.coverThumb}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {thumb ? <img src={thumb} alt="" /> : <ImageIcon size={22} aria-hidden="true" />}
        </span>
        <Button size="sm" onClick={() => setOpen(true)}>
          {thumb ? "Change" : "Choose from Media"}
        </Button>
        {thumb && (
          <Button size="sm" variant="ghost" onClick={() => onPick(null, null)}>
            Remove
          </Button>
        )}
      </div>
      <MediaPicker ws={ws} open={open} kind="image" onClose={() => setOpen(false)} onPick={(ids, items) => onPick(ids[0] ?? null, items[0]?.thumbUrl ?? items[0]?.url ?? null)} />
    </div>
  );
}
