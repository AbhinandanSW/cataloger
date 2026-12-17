import { readFile } from "node:fs/promises";
import { parentPort, workerData } from "node:worker_threads";
import type { DetectOptions } from "@/types/api";
import { buildProductIndex, type IndexedProduct } from "../hotspots/detect.ts";
import { processPage, type DocLike, type PageContext, type PageTask } from "./page.ts";

/**
 * Worker thread for PDF conversion: opens its own copy of the PDF and converts the pages the
 * job sends it, one at a time (see runPagePool in pdf.ts). Loaded by Node directly, so only
 * relative ".ts" imports and `import type` from "@/..." (see pdfPage.ts).
 */

export type WorkerInit = {
  /** The PDF, downloaded to a temp file by the job. */
  localPath: string;
  prefix: string;
  detect: DetectOptions;
  products: IndexedProduct[] | null;
  pageOffset: number;
};
export type WorkerMessage =
  | { type: "ready" }
  | { type: "result"; result: Awaited<ReturnType<typeof processPage>> }
  | { type: "error"; message: string };

const init = workerData as WorkerInit;
const port = parentPort!;

async function main() {
  const mupdf = await import("mupdf");
  const doc: DocLike = mupdf.Document.openDocument(await readFile(init.localPath), "application/pdf");
  const ctx: PageContext = {
    mupdf,
    doc,
    prefix: init.prefix,
    detect: init.detect,
    products: init.products ? buildProductIndex(init.products) : undefined,
    pageOffset: init.pageOffset,
  };
  port.on("message", (task: PageTask) => {
    processPage(ctx, task).then(
      (result) => port.postMessage({ type: "result", result } satisfies WorkerMessage),
      (err: unknown) => port.postMessage({ type: "error", message: err instanceof Error ? err.message : String(err) } satisfies WorkerMessage),
    );
  });
  port.postMessage({ type: "ready" } satisfies WorkerMessage);
}

main().catch((err: unknown) => port.postMessage({ type: "error", message: err instanceof Error ? err.message : String(err) } satisfies WorkerMessage));
