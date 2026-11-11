"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/Button/Button";
import { FeedMappingEditor } from "@/components/FeedMappingEditor/FeedMappingEditor";
import { FormError } from "@/components/FormError/FormError";
import { PageHeader } from "@/components/PageHeader/PageHeader";
import { PlanNotice } from "@/components/PlanNotice/PlanNotice";
import { RadioCards } from "@/components/RadioCards/RadioCards";
import { Select } from "@/components/Select/Select";
import { TextField } from "@/components/TextField/TextField";
import { useCreateFeed, usePreviewFeed, type FeedSourceInput } from "@/hooks/useFeeds";
import { useWorkspace } from "@/hooks/useWorkspace";
import type { FeedSourceType } from "@/types/enums";
import type { FeedFieldMapping } from "@/types/settings";
import { SCHEDULE_OPTIONS } from "@/utils/feeds";
import { can } from "@/utils/roles";
import { formatBytes } from "@/utils/format";
import { uploadFile } from "@/utils/upload";
import styles from "./page.module.css";

const REQUIRED: (keyof FeedFieldMapping)[] = ["sku", "title", "price", "url"];

export default function NewFeedPage() {
  return (
    <Suspense fallback={<div className={styles.page} />}>
      <NewFeed />
    </Suspense>
  );
}

function NewFeed() {
  const { workspace: ws } = useParams<{ workspace: string }>();
  const router = useRouter();
  const workspace = useWorkspace(ws);
  const preview = usePreviewFeed();
  const create = useCreateFeed(ws);
  const fileRef = useRef<HTMLInputElement>(null);

  const [sourceKind, setSourceKind] = useState<"url" | "file">("url");
  const [url, setUrl] = useState("");
  const [format, setFormat] = useState<FeedSourceType>("tsv");
  const [file, setFile] = useState<File | null>(null);
  const [uploadKey, setUploadKey] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<Error | null>(null);

  const [mapping, setMapping] = useState<FeedFieldMapping>({});
  const [name, setName] = useState("");
  const [currency, setCurrency] = useState(workspace.data?.workspace.settings.currency ?? "EUR");
  const [schedule, setSchedule] = useState("60");

  const source = (): FeedSourceInput =>
    sourceKind === "url" ? { sourceType: format, sourceUrl: url.trim() } : { sourceType: format, uploadKey: uploadKey! };

  async function readFeed(e?: FormEvent) {
    e?.preventDefault();
    setUploadError(null);
    if (sourceKind === "file" && !uploadKey) {
      if (!file) return;
      setUploading(true);
      try {
        const key = await uploadFile(file, "text/feed");
        setUploadKey(key);
        const res = await preview.mutateAsync({ sourceType: format, uploadKey: key });
        onPreview(res.suggested, res.type);
      } catch (err) {
        setUploadError(err as Error);
      } finally {
        setUploading(false);
      }
      return;
    }
    const res = await preview.mutateAsync(source());
    onPreview(res.suggested, res.type);
  }

  function onPreview(suggested: FeedFieldMapping, type: FeedSourceType) {
    setMapping(suggested);
    setFormat(type);
    if (!name) {
      const guess = sourceKind === "file" ? file?.name.replace(/\.[^.]+$/, "") : new URL(url).hostname.replace(/^www\./, "");
      setName(guess ? `${guess} feed` : "Product feed");
    }
  }

  async function onCreate() {
    const feed = await create.mutateAsync({
      ...source(),
      name: name.trim(),
      fieldMapping: mapping,
      currency,
      syncIntervalMinutes: Number(schedule),
    });
    router.push(`/w/${ws}/products/feeds/${feed.id}`);
  }

  const data = preview.data;
  const missing = REQUIRED.filter((k) => !mapping[k]);
  const canRead = sourceKind === "url" ? /^https?:\/\/\S+$/i.test(url.trim()) : !!file;
  const reading = preview.isPending || uploading;

  return (
    <div className={styles.page}>
      <title>Connect a feed · Flipbook Studio</title>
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
        <p className={styles.muted} role="note">
          Only admins can connect product feeds. Your role is {workspace.data.role}.
        </p>
      )}

      <ol className={styles.steps}>
        <li className={styles.stepOn}>1. Source</li>
        <li className={data ? styles.stepOn : undefined}>2. Columns</li>
        <li className={data && missing.length === 0 ? styles.stepOn : undefined}>3. Name and schedule</li>
      </ol>

      {/* Step 1 */}
      <section className={styles.card}>
        <h2>Where is your feed?</h2>
        <RadioCards
          legend="Feed source"
          value={sourceKind}
          disabled={reading}
          onChange={(v) => {
            setSourceKind(v);
            preview.reset();
            setUploadKey(null);
          }}
          options={[
            { value: "url", label: "Feed URL", description: "We fetch it on a schedule. Works with Google Shopping, Channable, Google Sheets (CSV export link)." },
            { value: "file", label: "Upload a file", description: "CSV, TSV or XML. Upload a new file whenever products change." },
          ]}
        />
        <form className={styles.sourceRow} onSubmit={(e) => readFeed(e).catch(() => {})}>
          {sourceKind === "url" ? (
            <TextField
              className={styles.grow}
              label="Feed URL"
              placeholder="https://shop.example.com/feeds/google.xml"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                preview.reset();
              }}
            />
          ) : (
            <div className={styles.grow}>
              <span className={styles.label}>Feed file</span>
              <button type="button" className={styles.fileBtn} onClick={() => fileRef.current?.click()} disabled={reading}>
                {file ? (
                  <>
                    <b>{file.name}</b> <small>{formatBytes(file.size)} · change</small>
                  </>
                ) : (
                  "Choose a CSV, TSV or XML file…"
                )}
              </button>
              <input
                ref={fileRef}
                type="file"
                hidden
                accept=".csv,.tsv,.txt,.xml,text/csv,text/tab-separated-values,application/xml,text/xml"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    setFile(f);
                    setUploadKey(null);
                    preview.reset();
                    setFormat(/\.xml$/i.test(f.name) ? "xml" : /\.csv$/i.test(f.name) ? "csv" : "tsv");
                  }
                  e.target.value = "";
                }}
              />
            </div>
          )}
          <Select
            className={styles.format}
            label="Format"
            value={format}
            onChange={setFormat}
            options={[
              { value: "tsv", label: "TSV (tab separated)" },
              { value: "csv", label: "CSV (comma separated)" },
              { value: "xml", label: "XML (Google Shopping)" },
            ]}
          />
          <Button type="submit" variant="primary" disabled={!canRead || reading}>
            {reading ? "Reading…" : data ? "Read again" : "Read feed"}
          </Button>
        </form>
        <FormError error={uploadError ?? preview.error} />
      </section>

      {/* Step 2 */}
      {data && (
        <section className={styles.card}>
          <div className={styles.cardHead}>
            <h2>Match the columns</h2>
            <span className={styles.muted}>
              Found {data.totalRows.toLocaleString()} rows and {data.columns.length} columns ({data.type.toUpperCase()})
            </span>
          </div>
          <FeedMappingEditor columns={data.columns} sample={data.sample[0]} mapping={mapping} onChange={setMapping} />

          <details className={styles.sample}>
            <summary>First rows of your feed</summary>
            <div className={styles.sampleWrap}>
              <table>
                <thead>
                  <tr>
                    {data.columns.slice(0, 8).map((c) => (
                      <th key={c}>{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.sample.slice(0, 5).map((row, i) => (
                    <tr key={i}>
                      {data.columns.slice(0, 8).map((c) => (
                        <td key={c} title={row[c]}>
                          {row[c]}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </section>
      )}

      {/* Step 3 */}
      {data && (
        <section className={styles.card}>
          <h2>Name and schedule</h2>
          <div className={styles.grid3}>
            <TextField label="Feed name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} />
            <Select
              label="Currency"
              value={currency}
              onChange={setCurrency}
              options={[
                { value: "EUR", label: "EUR · Euro" },
                { value: "USD", label: "USD · US dollar" },
                { value: "GBP", label: "GBP · Pound" },
                { value: "INR", label: "INR · Rupee" },
              ]}
            />
            {sourceKind === "url" ? (
              <Select label="Refresh" value={schedule} onChange={setSchedule} options={SCHEDULE_OPTIONS} />
            ) : (
              <TextField label="Refresh" value="When you upload a new file" readOnly disabled />
            )}
          </div>
          <FormError error={create.error} />
          <div className={styles.actions}>
            <Button variant="primary" disabled={create.isPending || missing.length > 0 || !name.trim()} onClick={() => onCreate().catch(() => {})}>
              {create.isPending ? "Connecting…" : "Connect and sync"}
            </Button>
            {missing.length > 0 && <span className={styles.warn}>Choose columns for: {missing.join(", ")}</span>}
          </div>
        </section>
      )}
    </div>
  );
}
