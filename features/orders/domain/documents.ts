export const documentFormats = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
} as const;
export type DocumentExtension = keyof typeof documentFormats;
export type DocumentFields = {
  name: string;
  type: string;
  description: string;
};
export type OrderDocument = {
  id: number;
  name: string | null;
  type: string | null;
  extension: string | null;
  size: string | null;
  uploadedAt: string | null;
  description: string | null;
};
export function documentExtension(
  value: string,
): DocumentExtension | undefined {
  const ext = value.toLowerCase();
  return Object.hasOwn(documentFormats, ext)
    ? (ext as DocumentExtension)
    : undefined;
}
export function orderDocumentsUrl(orderId: number, documentId?: number) {
  return `/api/orders/documents?orderId=${orderId}${documentId === undefined ? "" : `&documentId=${documentId}`}`;
}
export function formatDocumentSize(value: string | number | null) {
  if (value === null) return "—";
  let bytes = Number(value);
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  const units = ["بایت", "کیلوبایت", "مگابایت", "گیگابایت", "ترابایت"];
  let unit = 0;
  while (bytes >= 1024 && unit < units.length - 1) {
    bytes /= 1024;
    unit++;
  }
  return `${bytes.toLocaleString("fa-IR", { maximumFractionDigits: 1 })} ${units[unit]}`;
}
