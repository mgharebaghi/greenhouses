import "server-only";
import type { Prisma } from "@/app/generated/prisma";
import {
  InputValidationError,
  parseInput,
  recordIdSchema,
} from "@/shared/validation/input";
import { z } from "zod";
import { documentExtension, type OrderDocument } from "../domain/documents";
import {
  documentMimeMatches,
  safeDocumentName,
  validDocumentContent,
} from "./document-policy";

const MiB = 1024 * 1024;
function limit(value: string | undefined, fallback: number, max: number) {
  const int = Number(value);
  return Number.isSafeInteger(int) && int > 0 && int <= max ? int : fallback;
}
export const documentLimits = {
  maxFiles: limit(process.env.ORDER_DOCUMENT_MAX_FILES, 8, 30),
  fileBytes: limit(process.env.ORDER_DOCUMENT_MAX_FILE_MIB, 10, 25) * MiB,
  totalBytes: limit(process.env.ORDER_DOCUMENT_MAX_UPLOAD_MIB, 20, 50) * MiB,
};

const fields = z
  .object({
    name: z.string().trim().min(1).max(200),
    type: z
      .string()
      .trim()
      .max(50)
      .transform((s) => s || null),
    description: z
      .string()
      .trim()
      .max(500)
      .transform((s) => s || null),
  })
  .strict();
const manifest = z
  .object({
    add: z.array(fields).max(documentLimits.maxFiles),
    remove: z.array(recordIdSchema).max(100),
    edit: z.array(fields.extend({ id: recordIdSchema })).max(100),
  })
  .strict();

function invalid(message: string): never {
  throw new InputValidationError({ documents: [message] });
}
export function documentFormJson(data: FormData, field: string): unknown {
  const value = data.get(field);
  if (typeof value !== "string" || value.length > 128 * 1024)
    invalid("اطلاعات فرم معتبر نیست.");
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return invalid("اطلاعات فرم معتبر نیست.");
  }
}

type NewDocument = {
  DocumentName: string;
  DocumentType: string | null;
  Description: string | null;
  FileExtension: string;
  FileSizeBytes: bigint;
  FileContent: Buffer<ArrayBuffer>;
};
type DocumentChanges = {
  add: NewDocument[];
  remove: number[];
  edit: Array<z.output<typeof fields> & { id: number }>;
};

export async function prepareDocumentChanges(
  data: FormData | undefined,
  creating: boolean,
): Promise<DocumentChanges | undefined> {
  if (data === undefined) return;
  if (!(data instanceof FormData)) invalid("اطلاعات اسناد معتبر نیست.");
  const changes = parseInput(manifest, documentFormJson(data, "documents"));
  const files = data.getAll("file");
  if (
    files.length !== changes.add.length ||
    (creating && (changes.remove.length || changes.edit.length))
  )
    invalid("فهرست اسناد معتبر نیست.");
  const ids = [...changes.remove, ...changes.edit.map((item) => item.id)];
  if (new Set(ids).size !== ids.length)
    invalid("عملیات تکراری برای یک سند مجاز نیست.");
  const add: NewDocument[] = [];
  let total = 0;
  for (const [index, file] of files.entries()) {
    const item = changes.add[index];
    if (!item || !(file instanceof File))
      invalid("فایل انتخاب‌شده معتبر نیست.");
    if (file.size <= 0 || file.size > documentLimits.fileBytes)
      invalid("حجم یکی از فایل‌ها خارج از محدودهٔ مجاز است.");
    total += file.size;
    if (total > documentLimits.totalBytes)
      invalid("حجم مجموع فایل‌ها بیش از حد مجاز است.");
    const extension = documentExtension(
      file.name.includes(".") ? (file.name.split(".").at(-1) ?? "") : "",
    );
    if (!extension || !documentMimeMatches(extension, file.type))
      invalid("نوع یکی از فایل‌ها مجاز نیست.");
    const bytes = Buffer.from(await file.arrayBuffer());
    if (!validDocumentContent(extension, bytes))
      invalid("محتوای فایل با قالب مجاز آن هم‌خوانی ندارد.");
    add.push({
      DocumentName: safeDocumentName(item.name, extension),
      DocumentType: item.type,
      Description: item.description,
      FileExtension: extension,
      FileSizeBytes: BigInt(bytes.length),
      FileContent: bytes,
    });
  }
  return { add, edit: changes.edit, remove: changes.remove };
}

export async function saveDocumentChanges(
  tx: Prisma.TransactionClient,
  orderId: number,
  changes?: DocumentChanges,
) {
  if (!changes) return;

  if (changes.remove.length) {
    const result = await tx.tbl_OrderDocuments.deleteMany({
      where: { OrderID: orderId, ID: { in: changes.remove } },
    });
    if (result.count !== changes.remove.length)
      invalid("یک یا چند سند دیگر در این سفارش موجود نیستند.");
  }
  if (changes.edit.length) {
    const saved = await tx.tbl_OrderDocuments.findMany({
      where: {
        OrderID: orderId,
        ID: { in: changes.edit.map((item) => item.id) },
      },
      select: { ID: true, FileExtension: true },
    });
    if (saved.length !== changes.edit.length)
      invalid("یک یا چند سند دیگر در این سفارش موجود نیستند.");
    const extensions = new Map(
      saved.map(({ ID, FileExtension }) => [ID, FileExtension]),
    );
    for (const item of changes.edit) {
      const extension = documentExtension(extensions.get(item.id) ?? "");
      await tx.tbl_OrderDocuments.update({
        where: { ID: item.id, OrderID: orderId },
        data: {
          DocumentName: extension
            ? safeDocumentName(item.name, extension)
            : item.name,
          DocumentType: item.type,
          Description: item.description,
        },
        select: { ID: true },
      });
    }
  }
  if (changes.add.length) {
    const count = await tx.tbl_OrderDocuments.count({
      where: { OrderID: orderId },
    });
    if (count + changes.add.length > documentLimits.maxFiles)
      invalid("تعداد اسناد سفارش از حد مجاز بیشتر است.");
    for (const file of changes.add) {
      await tx.tbl_OrderDocuments.create({
        data: { ...file, OrderID: orderId, UploadedAt: new Date() },
        select: { ID: true },
      });
    }
  }
}

export const metadataSelection = {
  ID: true,
  DocumentName: true,
  DocumentType: true,
  FileExtension: true,
  FileSizeBytes: true,
  UploadedAt: true,
  Description: true,
} satisfies Prisma.Tbl_OrderDocumentsSelect;

export function mapOrderDocument(
  row: Prisma.Tbl_OrderDocumentsGetPayload<{
    select: typeof metadataSelection;
  }>,
): OrderDocument {
  return {
    id: row.ID,
    name: row.DocumentName,
    type: row.DocumentType,
    extension: row.FileExtension,
    size: row.FileSizeBytes?.toString() ?? null,
    uploadedAt: row.UploadedAt?.toISOString() ?? null,
    description: row.Description,
  };
}
