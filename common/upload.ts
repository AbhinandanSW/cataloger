import type { PresignResponse } from "@/types/api";
import type { UploadContentType } from "@/types/enums";
import { apiFetch, ApiRequestError } from "./api_client";

/** PUT with upload progress (fetch has no upload progress events). */
function putWithProgress(url: string, file: File, onProgress: (fraction: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve();
      let message = `Upload failed (${xhr.status})`;
      try {
        message = JSON.parse(xhr.responseText).error.message ?? message;
      } catch {}
      reject(new ApiRequestError(xhr.status, "upload_failed", message));
    };
    xhr.onerror = () => reject(new ApiRequestError(0, "network_error", "Network error while uploading"));
    xhr.send(file);
  });
}

/** presign -> PUT the file -> returns the upload key to pass to a create/update call. */
export async function uploadFile(
  file: File,
  contentType: UploadContentType,
  onProgress: (fraction: number) => void = () => {},
): Promise<string> {
  const presign = await apiFetch<PresignResponse>("/uploads/presign", {
    method: "POST",
    body: { fileName: file.name, contentType, size: file.size },
  });
  await putWithProgress(presign.uploadUrl, file, onProgress);
  return presign.uploadKey;
}
