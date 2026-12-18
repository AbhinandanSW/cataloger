"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { FormError } from "@/components/form_error";
import { PageHeader } from "@/components/page_header";
import { StudioPage } from "@/components/studio_page";
import { useCatalogPreview, useCreateCatalog, useProductFacets } from "@/hooks/queries/use_catalogs";
import { useDebouncedValue } from "@/hooks/use_debounced_value";
import type { CatalogRecipe } from "@/types/catalog";
import { Alert, Button, button_class } from "@/ui";
import { CoverStep } from "./cover_step";
import { INITIAL_DRAFT, STEPS, to_recipe, type Draft } from "./draft";
import { LookStep } from "./look_step";
import { PagePreview } from "./page_preview";
import { ProductsStep } from "./products_step";
import { ReviewStep } from "./review_step";
import { StepList } from "./step_list";

/**
 * Builds a flipbook from the product feed in four steps (products, look, cover and back page,
 * review), with a live preview of the real pages beside the form.
 */
export function NewCatalogScreen() {
  const { workspace: ws } = useParams<{ workspace: string }>();
  const folder_id = useSearchParams().get("folder");
  const router = useRouter();
  const [draft, set_draft] = useState<Draft>(INITIAL_DRAFT);
  const [step, set_step] = useState(0);
  const [page, set_page] = useState(0);
  const facets = useProductFacets(ws);
  const create = useCreateCatalog(ws);

  const change = (fields: Partial<Draft>) => set_draft((current) => ({ ...current, ...fields }));

  const built = useMemo(() => to_recipe(draft), [draft]);
  // Preview a moment after typing stops.
  const settled = useDebouncedValue(JSON.stringify("recipe" in built ? built.recipe : null), 500);
  const preview_recipe = useMemo(() => JSON.parse(settled) as CatalogRecipe | null, [settled]);
  const preview = useCatalogPreview(ws, preview_recipe, page);
  const shown = preview.data;

  async function submit() {
    if (!("recipe" in built)) return;
    const publication = await create.mutateAsync({ name: draft.title.trim() || "Untitled catalog", folderId: folder_id, layout: draft.layout, recipe: built.recipe });
    router.push(`/w/${ws}/p/${publication.id}`);
  }

  const header = (
    <PageHeader
      crumbs={
        <>
          <Link href={`/w/${ws}`}>Publications</Link> /
        </>
      }
      title="Create catalog"
    />
  );

  if (facets.data?.total === 0) {
    return (
      <StudioPage className="max-w-[1280px]">
        <title>Create catalog</title>
        {header}
        <div className="flex items-center gap-3.5 rounded-lg border border-line bg-accent-soft px-5 py-[18px] text-accent">
          <Sparkles size={20} aria-hidden="true" />
          <div className="flex-1 text-ink">
            <b>Add a product feed first</b>
            <p className="text-[13.5px] text-muted">Catalogs are built from your products. Connect a feed on the Products page, then come back.</p>
          </div>
          <Link href={`/w/${ws}/products`} className={button_class({ variant: "primary" })}>
            Go to Products
          </Link>
        </div>
      </StudioPage>
    );
  }

  return (
    <StudioPage className="max-w-[1280px] min-[761px]:pb-16">
      <title>Create catalog</title>
      {header}

      <div className="grid items-start gap-7 min-[1101px]:grid-cols-[minmax(0,1fr)_400px]">
        <div className="flex min-w-0 flex-col gap-4">
          <StepList step={step} onStep={set_step} />

          {step === 0 && (
            <ProductsStep
              draft={draft}
              facets={facets.data}
              countOf={(id) => shown?.counts.find((count) => count.sectionId === id)?.products}
              onTitle={(title) => change({ title })}
              onSections={(sections) => change({ sections })}
            />
          )}
          {step === 1 && <LookStep draft={draft} onChange={change} />}
          {step === 2 && <CoverStep ws={ws} draft={draft} onChange={change} />}
          {step === 3 && <ReviewStep preview={shown} onPage={set_page} />}

          {"error" in built && <Alert tone="warn">{built.error}</Alert>}
          <FormError error={create.error} />

          <div className="flex justify-between">
            <Button onClick={() => set_step(step - 1)} disabled={step === 0}>
              <ChevronLeft size={16} aria-hidden="true" /> Back
            </Button>
            {step < STEPS.length - 1 ? (
              <Button variant="primary" onClick={() => set_step(step + 1)}>
                Next <ChevronRight size={16} aria-hidden="true" />
              </Button>
            ) : (
              <Button variant="primary" onClick={() => submit().catch(() => {})} disabled={!("recipe" in built) || create.isPending || (shown?.pageCount ?? 0) <= 2}>
                {create.isPending ? "Creating…" : "Create catalog"}
              </Button>
            )}
          </div>
        </div>

        <PagePreview preview={shown} busy={preview.isFetching} error={preview.error} onPage={set_page} />
      </div>
    </StudioPage>
  );
}
