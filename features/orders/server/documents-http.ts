import "server-only";
import { actionError } from "@/server/actions/errors";
import {
  AuthenticationError,
  requireSession,
} from "@/server/auth/require-session";
import { prisma } from "@/server/db/prisma";
import { recordIdSchema } from "@/shared/validation/input";
import { documentExtension, documentFormats } from "../domain/documents";
import { createOrder } from "./create";
import { attachmentDisposition } from "./document-policy";
import { getReceipt, issueReceipt } from "./document-receipts";
import {
  documentFormJson,
  documentLimits,
  mapOrderDocument,
  metadataSelection,
} from "./documents";
import { updateOrder } from "./update";

const privateHeaders = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};
function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: privateHeaders });
}
function failure(message: string, status: number) {
  return json({ status: "error", message }, status);
}
function httpError(error: unknown) {
  if (error instanceof AuthenticationError) return failure(error.message, 401);
  const result = actionError(error);
  return json(result, result.fieldErrors ? 400 : 500);
}

function paramId(value: string | null) {
  if (!value || !/^[1-9]\d{0,9}$/.test(value)) return undefined;
  const result = recordIdSchema.safeParse(Number(value));
  return result.success ? result.data : undefined;
}

function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  if (!origin || (site && site !== "same-origin")) return false;
  try {
    const parsed = new URL(origin);
    const host = request.headers.get("host") ?? new URL(request.url).host;
    return (
      parsed.host.toLowerCase() === host.toLowerCase() &&
      (parsed.protocol === "https:" ||
        (parsed.protocol === "http:" &&
          ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname)))
    );
  } catch {
    return false;
  }
}

export async function listOrDownloadDocuments(request: Request) {
  try {
    await requireSession();
    const params = new URL(request.url).searchParams;
    if (!params.has("orderId") && !params.has("documentId"))
      return json({ status: "ok", documents: [], limits: documentLimits });
    const orderId = paramId(params.get("orderId"));
    if (!orderId) return failure("شناسهٔ سفارش معتبر نیست.", 400);

    if (!params.has("documentId")) {
      const order = await prisma.tbl_Orders.findUnique({
        where: { ID: orderId },
        select: { ID: true },
      });
      if (!order) return failure("سفارش یافت نشد.", 404);
      const documents = await prisma.tbl_OrderDocuments.findMany({
        where: { OrderID: orderId },
        select: metadataSelection,
        orderBy: [{ UploadedAt: "desc" }, { ID: "desc" }],
      });
      return json({
        status: "ok",
        documents: documents.map(mapOrderDocument),
        limits: documentLimits,
      });
    }

    const documentId = paramId(params.get("documentId"));
    if (!documentId) return failure("شناسهٔ سند معتبر نیست.", 400);
    const file = await prisma.tbl_OrderDocuments.findFirst({
      where: { ID: documentId, OrderID: orderId },
      select: { DocumentName: true, FileContent: true, FileExtension: true },
    });
    const ext = documentExtension(file?.FileExtension ?? "");
    if (!file?.FileContent?.length || !ext)
      return failure("فایل در این سفارش یافت نشد.", 404);
    return new Response(new Uint8Array(file.FileContent), {
      headers: {
        ...privateHeaders,
        "Content-Type": documentFormats[ext],
        "Content-Disposition": attachmentDisposition(file.DocumentName, ext),
        "Content-Length": String(file.FileContent.length),
      },
    });
  } catch (error) {
    return httpError(error);
  }
}

function writeOrderId(request: Request) {
  const params = new URL(request.url).searchParams;
  return params.has("orderId") ? paramId(params.get("orderId")) : null;
}

export async function startDocumentSubmission(request: Request) {
  try {
    if (!sameOrigin(request)) return failure("مبدأ درخواست معتبر نیست.", 403);
    const { id } = await requireSession();
    const orderId = writeOrderId(request);
    if (orderId === undefined) return failure("شناسهٔ سفارش معتبر نیست.", 400);
    const token = issueReceipt(id, orderId);
    return token
      ? json({ status: "ok", token, limits: documentLimits })
      : failure(
          "درخواست‌های زیادی در انتظارند. کمی بعد دوباره تلاش کنید.",
          429,
        );
  } catch (error) {
    return httpError(error);
  }
}

const maxRequest = documentLimits.totalBytes + 512 * 1024;
let activeRequests = 0;

async function boundedForm(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxRequest) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return new Response(Buffer.concat(chunks, size), {
    headers: { "Content-Type": request.headers.get("content-type") ?? "" },
  }).formData();
}

export async function saveWithDocuments(request: Request) {
  try {
    if (!sameOrigin(request)) return failure("مبدأ درخواست معتبر نیست.", 403);
    const { id } = await requireSession();
    const orderId = writeOrderId(request);
    if (orderId === undefined) return failure("شناسهٔ سفارش معتبر نیست.", 400);
    const receipt = getReceipt(
      request.headers.get("x-order-submission") ?? "",
      id,
      orderId,
    );
    if (!receipt)
      return json(
        {
          status: "error",
          retryBlocked: true,
          message:
            "نتیجهٔ ارسال قبلی قابل‌تأیید نیست. پیش از ثبت دوباره، فهرست سفارش‌ها را بررسی کنید.",
        },
        409,
      );
    if (receipt.completed) return json(receipt.completed);
    if (receipt.pending)
      return json(
        {
          status: "error",
          pending: true,
          message:
            "درخواست قبلی هنوز در حال پردازش است. کمی بعد دوباره تلاش کنید.",
        },
        409,
      );
    if (
      !/^multipart\/form-data;/i.test(request.headers.get("content-type") ?? "")
    )
      return failure("فرمت درخواست معتبر نیست.", 415);
    if (Number(request.headers.get("content-length")) > maxRequest)
      return failure("حجم مجموع فایل‌ها بیش از حد مجاز است.", 413);
    if (activeRequests >= 3)
      return failure("چند آپلود در جریان است؛ کمی بعد دوباره تلاش کنید.", 429);

    activeRequests++;
    receipt.pending = true;
    try {
      const form = await boundedForm(request).catch(() => undefined);
      if (form === null)
        return failure("حجم یا بدنهٔ درخواست معتبر نیست.", 413);
      if (!form)
        return failure("فایل‌ها کامل دریافت نشدند. دوباره تلاش کنید.", 400);
      const order = documentFormJson(form, "order");
      const result =
        orderId === null
          ? await createOrder(order, form)
          : await updateOrder(orderId, order, form);
      if (result.status === "ok") {
        receipt.completed = result;
        return json(receipt.completed);
      }
      if ("fieldErrors" in result && result.fieldErrors)
        return json(result, 400);
      receipt.completed = { ...result, retryBlocked: true };
      return json(receipt.completed, 409);
    } finally {
      receipt.pending = false;
      activeRequests--;
    }
  } catch (error) {
    return httpError(error);
  }
}
