export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export {
  listOrDownloadDocuments as GET,
  startDocumentSubmission as PUT,
  saveWithDocuments as POST,
} from "@/features/orders/server/documents-http";
