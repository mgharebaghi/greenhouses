import type { ActionResult } from "@/shared/contracts/action-result";
import { z } from "zod";

const resultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("ok"), message: z.string() }),
  z.object({
    status: z.literal("error"),
    message: z.string(),
    fieldErrors: z.record(z.string(), z.array(z.string())).optional(),
    retryBlocked: z.boolean().optional(),
    pending: z.boolean().optional(),
  }),
]);
export type DocumentLimits = {
  maxFiles: number;
  fileBytes: number;
  totalBytes: number;
};
export const defaultDocumentLimits: DocumentLimits = {
  maxFiles: 8,
  fileBytes: 10 * 1024 ** 2,
  totalBytes: 20 * 1024 ** 2,
};
export const submissionUrl = (orderId: number | null) =>
  orderId === null
    ? "/api/orders/documents"
    : `/api/orders/documents?orderId=${orderId}`;

export type UploadState = {
  phase: "uploading" | "processing";
  loaded: number;
  total: number;
  speed: number;
};

export async function openDocumentSubmission(url: string) {
  const response = await fetch(url, { method: "PUT", cache: "no-store" });
  const result: unknown = await response.json().catch(() => null);
  const token = z
    .object({ status: z.literal("ok"), token: z.uuid() })
    .safeParse(result);
  if (response.ok && token.success) return { token: token.data.token } as const;
  const parsed = resultSchema.safeParse(result);
  return {
    message: parsed.success ? parsed.data.message : "آماده‌سازی ثبت انجام نشد.",
  } as const;
}

export function sendDocumentSubmission(
  url: string,
  token: string,
  body: FormData,
  signal: AbortSignal,
  onProgress: (value: UploadState) => void,
): Promise<ActionResult & { retryBlocked?: boolean; pending?: boolean }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.responseType = "json";
    xhr.timeout = 300_000;
    xhr.setRequestHeader("X-Order-Submission", token);
    const abort = () => xhr.abort();
    const transportError = () =>
      reject(new Error("Order submission response unknown"));
    signal.addEventListener("abort", abort, { once: true });
    xhr.onloadend = () => signal.removeEventListener("abort", abort);
    xhr.onerror = xhr.ontimeout = xhr.onabort = transportError;
    xhr.onload = () => {
      const parsed = resultSchema.safeParse(xhr.response);
      if (parsed.success) resolve(parsed.data);
      else if (xhr.status === 413)
        resolve({
          status: "error",
          message: "حجم درخواست از سقف سرور بیشتر است.",
        });
      else transportError();
    };
    const start = performance.now();
    let last: UploadState = {
      phase: "uploading",
      loaded: 0,
      total: 0,
      speed: 0,
    };
    xhr.upload.onprogress = (event) => {
      last = {
        phase: "uploading",
        loaded: event.loaded,
        total: event.lengthComputable ? event.total : 0,
        speed:
          event.loaded / Math.max(0.001, (performance.now() - start) / 1000),
      };
      onProgress(last);
    };
    xhr.upload.onload = () => onProgress({ ...last, phase: "processing" });
    if (signal.aborted) {
      signal.removeEventListener("abort", abort);
      transportError();
      return;
    }
    onProgress(last);
    xhr.send(body);
  });
}
