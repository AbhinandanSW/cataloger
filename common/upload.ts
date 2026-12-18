import type { MultipartUploadResponse, PresignResponse } from "@/types/api";
import type { UploadContentType } from "@/types/enums";
import { api_fetch, ApiRequestError, INTERNAL_API_BASE } from "./api_client";

const MB = 1024 * 1024;
/** Files this big or larger go up in parts (when the server stores files itself). */
const PARTS_FROM = 32 * MB;
/** Parts sent at the same time. */
const PARALLEL = 4;
/** Waits between tries of one part: about 90 s in all, enough to ride out a server restart. */
const RETRY_WAITS_MS = [1_000, 2_000, 4_000, 8_000, 15_000, 30_000, 30_000];
const RESUME_STORAGE_KEY = "fb_uploads_in_progress";

/** PUT with upload progress (fetch has no upload progress events). */
function put_with_progress(url: string, body: Blob, content_type: string, on_progress: (loaded: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", content_type);
    xhr.upload.onprogress = (e) => e.lengthComputable && on_progress(e.loaded);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve();
      let message = `Upload failed (${xhr.status})`;
      let code = "upload_failed";
      try {
        const error = JSON.parse(xhr.responseText).error;
        message = error.message ?? message;
        code = error.code ?? code;
      } catch {}
      reject(new ApiRequestError(xhr.status, code, message));
    };
    xhr.onerror = () => reject(new ApiRequestError(0, "network_error", "Network error while uploading"));
    xhr.send(body);
  });
}

/** Worth trying again: no answer, the server failing or restarting, or "slow down". */
const retryable = (err: unknown) =>
  err instanceof TypeError || // fetch could not reach the server
  (err instanceof ApiRequestError && (err.status === 0 || err.status >= 500 || err.status === 408 || err.status === 429));

async function with_retries<T>(work: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await work();
    } catch (err) {
      if (!retryable(err) || attempt >= RETRY_WAITS_MS.length) throw err;
      await new Promise((r) => setTimeout(r, RETRY_WAITS_MS[attempt]));
    }
  }
}

/** presign -> PUT the file (or send it in parts when large) -> the upload key for a create/update call. */
export async function upload_file(
  file: File,
  contentType: UploadContentType,
  on_progress: (fraction: number) => void = () => {},
): Promise<string> {
  if (file.size >= PARTS_FROM) {
    try {
      return await upload_in_parts(file, contentType, on_progress);
    } catch (err) {
      // Remote storage: the browser uploads straight to the bucket instead.
      if (!(err instanceof ApiRequestError && err.code === "multipart_unavailable")) throw err;
    }
  }
  const presign = await api_fetch<PresignResponse>("/uploads/presign", {
    method: "POST",
    body: { fileName: file.name, contentType, size: file.size },
  });
  await put_with_progress(presign.uploadUrl, file, file.type || "application/octet-stream", (loaded) => on_progress(loaded / file.size));
  return presign.uploadKey;
}

// ---- uploads in parts --------------------------------------------------------------------

/** The same file picked again (name, size, date, type) resumes its unfinished upload. */
const fingerprint = (file: File, content_type: string) => `${content_type}:${file.name}:${file.size}:${file.lastModified}`;

function read_resume(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(RESUME_STORAGE_KEY) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}

function write_resume(fp: string, key: string | null) {
  try {
    const all = read_resume();
    if (key) all[fp] = key;
    else delete all[fp];
    localStorage.setItem(RESUME_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Private mode or storage full: the upload still works, it just can't resume after a reload.
  }
}

async function upload_in_parts(file: File, content_type: UploadContentType, on_progress: (fraction: number) => void): Promise<string> {
  const fp = fingerprint(file, content_type);
  const saved = read_resume()[fp];
  let plan: MultipartUploadResponse | null = null;
  if (saved) {
    // Gone (finished, cancelled or swept): start over. A server that is down is waited for.
    plan = await with_retries(() => api_fetch<MultipartUploadResponse>(`/uploads/${saved}/parts`)).catch(() => null);
  }
  if (!plan) {
    plan = await with_retries(() =>
      api_fetch<MultipartUploadResponse>("/uploads/multipart", {
        method: "POST",
        body: { fileName: file.name, contentType: content_type, size: file.size },
      }),
    );
    write_resume(fp, plan.uploadKey);
  }
  const { uploadKey: key, partSize: part_size, partCount: part_count } = plan;
  const part_bytes = (n: number) => Math.min(part_size, file.size - (n - 1) * part_size);

  // Progress: whole parts already here, plus what is in flight.
  const done = new Set(plan.doneParts);
  let done_bytes = [...done].reduce((sum, n) => sum + part_bytes(n), 0);
  const in_flight = new Map<number, number>();
  const report = () => on_progress(Math.min(1, (done_bytes + [...in_flight.values()].reduce((a, b) => a + b, 0)) / file.size));
  report();

  const todo = Array.from({ length: part_count }, (_, i) => i + 1).filter((n) => !done.has(n));
  const send = async () => {
    for (let n = todo.shift(); n !== undefined; n = todo.shift()) {
      const part = n;
      const start = (part - 1) * part_size;
      await with_retries(() => {
        in_flight.set(part, 0);
        return put_with_progress(`${INTERNAL_API_BASE}/uploads/${key}/parts/${part}`, file.slice(start, start + part_bytes(part)), "application/octet-stream", (loaded) => {
          in_flight.set(part, loaded);
          report();
        });
      });
      in_flight.delete(part);
      done_bytes += part_bytes(part);
      report();
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, todo.length) }, send));

  await with_retries(() => api_fetch(`/uploads/${key}/complete`, { method: "POST" }));
  write_resume(fp, null);
  return key;
}
