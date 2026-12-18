import { parentPort, workerData } from "node:worker_threads";
import type { DetectOptions } from "@/types/api";
import { build_product_index, type IndexedProduct } from "../hotspots/detect.ts";
import { open_pdf_file, process_page, type DocLike, type PageContext, type PageTask } from "./page.ts";

/**
 * Worker thread for PDF conversion: opens its own copy of the PDF and converts the pages the
 * job sends it, one at a time (see run_page_pool in convert_chunk.ts). Loaded by Node directly,
 * so only relative ".ts" imports and `import type` from "@/..." (see page.ts).
 */

export type WorkerInit = {
  /** The PDF on this computer's disk (read on demand, never loaded whole). */
  localPath: string;
  prefix: string;
  detect: DetectOptions;
  products: IndexedProduct[] | null;
  pageOffset: number;
};
export type WorkerMessage =
  | { type: "ready" }
  | { type: "result"; result: Awaited<ReturnType<typeof process_page>> }
  | { type: "error"; message: string };

const init = workerData as WorkerInit;
const port = parentPort!;

async function main() {
  const mupdf = await import("mupdf");
  const doc: DocLike = open_pdf_file(mupdf, init.localPath);
  const ctx: PageContext = {
    mupdf,
    doc,
    prefix: init.prefix,
    detect: init.detect,
    products: init.products ? build_product_index(init.products) : undefined,
    pageOffset: init.pageOffset,
  };
  port.on("message", (task: PageTask) => {
    process_page(ctx, task).then(
      (result) => port.postMessage({ type: "result", result } satisfies WorkerMessage),
      (err: unknown) => port.postMessage({ type: "error", message: err instanceof Error ? err.message : String(err) } satisfies WorkerMessage),
    );
  });
  port.postMessage({ type: "ready" } satisfies WorkerMessage);
}

main().catch((err: unknown) => port.postMessage({ type: "error", message: err instanceof Error ? err.message : String(err) } satisfies WorkerMessage));
