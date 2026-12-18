"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { FeedMappingEditor } from "@/components/feed_mapping_editor";
import { PageHeader } from "@/components/page_header";
import { PlanNotice } from "@/components/plan_notice";
import { SectionCard } from "@/components/section_card";
import { StudioPage } from "@/components/studio_page";
import { can } from "@/common/roles";
import { upload_file } from "@/common/upload";
import { useCreateFeed, usePreviewFeed, type FeedSourceInput } from "@/hooks/queries/use_feeds";
import { useWorkspace } from "@/hooks/queries/use_workspace";
import type { FeedSourceType } from "@/types/enums";
import type { FeedFieldMapping } from "@/types/settings";
import { SampleRows } from "./sample_rows";
import { ScheduleStep } from "./schedule_step";
import { SourceStep, type SourceKind } from "./source_step";
import { StepList } from "./step_list";

/** Columns a feed must map before it can be connected. */
const REQUIRED: (keyof FeedFieldMapping)[] = ["sku", "title", "price", "url"];

/** Guesses the format from the file name; TSV unless it says otherwise. */
function format_of(file: File): FeedSourceType {
  if (/\.xml$/i.test(file.name)) return "xml";
  if (/\.csv$/i.test(file.name)) return "csv";
  return "tsv";
}

/** Connect a product feed: read the source, match its columns, then name and schedule it. */
export function NewFeedScreen() {
  const { workspace: ws } = useParams<{ workspace: string }>();
  const router = useRouter();
  const workspace = useWorkspace(ws);
  const preview = usePreviewFeed();
  const create = useCreateFeed(ws);

  const [kind, set_kind] = useState<SourceKind>("url");
  const [url, set_url] = useState("");
  const [format, set_format] = useState<FeedSourceType>("tsv");
  const [file, set_file] = useState<File | null>(null);
  const [upload_key, set_upload_key] = useState<string | null>(null);
  const [uploading, set_uploading] = useState(false);
  const [upload_error, set_upload_error] = useState<Error | null>(null);

  const [mapping, set_mapping] = useState<FeedFieldMapping>({});
  const [name, set_name] = useState("");
  const [currency, set_currency] = useState(workspace.data?.workspace.settings.currency ?? "EUR");
  const [schedule, set_schedule] = useState("60");

  const source = (key = upload_key): FeedSourceInput => (kind === "url" ? { sourceType: format, sourceUrl: url.trim() } : { sourceType: format, uploadKey: key! });

  /** Uploads the file first if needed, then reads the feed and suggests a mapping. */
  async function read_feed() {
    set_upload_error(null);
    let key = upload_key;
    if (kind === "file" && !key) {
      if (!file) return;
      set_uploading(true);
      try {
        key = await upload_file(file, "text/feed");
        set_upload_key(key);
      } catch (error) {
        set_upload_error(error as Error);
        return;
      } finally {
        set_uploading(false);
      }
    }

    const result = await preview.mutateAsync(source(key));
    set_mapping(result.suggested);
    set_format(result.type);
    if (!name) {
      const guess = kind === "file" ? file?.name.replace(/\.[^.]+$/, "") : new URL(url).hostname.replace(/^www\./, "");
      set_name(guess ? `${guess} feed` : "Product feed");
    }
  }

  async function connect() {
    const feed = await create.mutateAsync({ ...source(), name: name.trim(), fieldMapping: mapping, currency, syncIntervalMinutes: Number(schedule) });
    router.push(`/w/${ws}/products/feeds/${feed.id}`);
  }

  const data = preview.data;
  const missing = REQUIRED.filter((field) => !mapping[field]);
  const reached = !data ? 1 : missing.length > 0 ? 2 : 3;

  return (
    <StudioPage className="max-w-[1000px]">
      <title>Connect a feed · WizCatalog</title>
      <PageHeader
        crumbs={
          <>
            <Link href={`/w/${ws}/products/feeds`}>Feeds</Link> /
          </>
        }
        title="Connect a product feed"
        description="We read your feed, you check the column mapping, and we keep products in sync."
      />
      <PlanNotice ws={ws} feature="products" />
      {workspace.data && !can(workspace.data.role, "feeds.manage") && (
        <p role="note" className="text-sm text-muted">
          Only admins can connect product feeds. Your role is {workspace.data.role}.
        </p>
      )}

      <StepList reached={reached} />

      <SourceStep
        kind={kind}
        onKindChange={(next) => {
          set_kind(next);
          set_upload_key(null);
          preview.reset();
        }}
        url={url}
        onUrlChange={(next) => {
          set_url(next);
          preview.reset();
        }}
        file={file}
        onFileChange={(next) => {
          set_file(next);
          set_upload_key(null);
          set_format(format_of(next));
          preview.reset();
        }}
        format={format}
        onFormatChange={set_format}
        reading={preview.isPending || uploading}
        read={Boolean(data)}
        error={upload_error ?? preview.error}
        onRead={() => read_feed().catch(() => {})}
      />

      {data && (
        <>
          <SectionCard
            title="Match the columns"
            actions={
              <span className="text-sm text-muted">
                Found {data.totalRows.toLocaleString()} rows and {data.columns.length} columns ({data.type.toUpperCase()})
              </span>
            }
          >
            <FeedMappingEditor columns={data.columns} sample={data.sample[0]} mapping={mapping} onChange={set_mapping} />
            <SampleRows columns={data.columns} rows={data.sample} />
          </SectionCard>

          <ScheduleStep
            name={name}
            onNameChange={set_name}
            currency={currency}
            onCurrencyChange={set_currency}
            schedule={schedule}
            onScheduleChange={set_schedule}
            fromFile={kind === "file"}
            missing={missing}
            busy={create.isPending}
            error={create.error}
            onConnect={() => connect().catch(() => {})}
          />
        </>
      )}
    </StudioPage>
  );
}
