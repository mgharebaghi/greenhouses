"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  DownloadOutlined,
  FileExcelOutlined,
  FileImageOutlined,
  FilePdfOutlined,
  FileWordOutlined,
  InboxOutlined,
  PaperClipOutlined,
  PlusOutlined,
  DeleteOutlined,
  EditOutlined,
  UndoOutlined,
} from "@ant-design/icons";
import GreenhouseButton from "@/shared/components/GreenhouseButton";
import DeleteModal from "@/shared/components/DeleteModal";
import DataLoadError from "@/shared/components/DataLoadError";
import { Input, Select } from "@/shared/components/FormControls";
import FormModalHeader from "@/shared/components/FormModalHeader";
import ResponsiveModal from "@/shared/components/ResponsiveModal";
import { formatPersianDate } from "@/shared/dates/calendar";
import {
  documentExtension,
  documentFormats,
  formatDocumentSize,
  orderDocumentsUrl,
  type DocumentFields,
  type OrderDocument,
} from "../domain/documents";
import { defaultDocumentLimits, type DocumentLimits } from "./document-upload";

export type DocumentDraft = DocumentFields & { key: string; file: File };
export type DocumentEdits = {
  added: DocumentDraft[];
  removed: number[];
  edited: Array<DocumentFields & { id: number }>;
};
export const emptyDocumentEdits: DocumentEdits = {
  added: [],
  removed: [],
  edited: [],
};

type ListState =
  | { status: "loading" | "error" }
  | { status: "ok"; documents: OrderDocument[]; limits: DocumentLimits };

function useDocuments(orderId: number | null, orderRevision = 0) {
  const [state, setState] = useState<ListState>({ status: "loading" });
  const [revision, reload] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    setState({ status: "loading" });
    void fetch(
      orderId === null ? "/api/orders/documents" : orderDocumentsUrl(orderId),
      { signal: abort.signal, cache: "no-store" },
    )
      .then(async (response) => {
        if (!response.ok) throw new Error("Document list unavailable");
        const data = (await response.json()) as {
          documents: OrderDocument[];
          limits: DocumentLimits;
        };
        if (!abort.signal.aborted) setState({ status: "ok", ...data });
      })
      .catch(() => {
        if (!abort.signal.aborted) setState({ status: "error" });
      });
    return () => abort.abort();
  }, [orderId, orderRevision, revision]);
  return { state, retry: () => reload((n) => n + 1) };
}

function FileIcon({ extension }: { extension: string | null }) {
  switch (extension) {
    case "pdf":
      return <FilePdfOutlined />;
    case "docx":
      return <FileWordOutlined />;
    case "xlsx":
      return <FileExcelOutlined />;
    case "jpg":
    case "jpeg":
    case "png":
    case "webp":
      return <FileImageOutlined />;
    default:
      return <PaperClipOutlined />;
  }
}

function DownloadLink({
  orderId,
  document,
}: {
  orderId: number;
  document: OrderDocument;
}) {
  return (
    <a
      href={orderDocumentsUrl(orderId, document.id)}
      className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-emerald-200 px-3 py-1.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-emerald-600 dark:border-emerald-800 dark:text-emerald-300 dark:hover:bg-emerald-950"
      aria-label={`دانلود ${document.name || "سند"}`}
    >
      <DownloadOutlined /> دانلود
    </a>
  );
}

function DocumentCard({
  name,
  extension,
  type,
  size,
  uploadedAt,
  description,
  children,
}: Omit<OrderDocument, "id"> & { children?: React.ReactNode }) {
  const title = name || "سند بدون نام";
  return (
    <article className="grid min-w-0 gap-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
      <div className="flex min-w-0 items-start gap-2.5">
        <span
          aria-hidden="true"
          className="grid size-9 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
        >
          <FileIcon extension={extension} />
        </span>
        <div className="min-w-0">
          <p
            title={title}
            className="break-words text-sm font-bold [overflow-wrap:anywhere]"
          >
            {title}
          </p>
          <div className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
            {extension && <span dir="ltr">{extension.toUpperCase()}</span>}
            <span>{formatDocumentSize(size)}</span>
            {type && <span className="[overflow-wrap:anywhere]">{type}</span>}
            {uploadedAt && <span>{formatPersianDate(uploadedAt)}</span>}
          </div>
        </div>
      </div>
      {description && (
        <p className="text-xs leading-6 text-slate-600 [overflow-wrap:anywhere] dark:text-slate-300">
          {description}
        </p>
      )}
      {children}
    </article>
  );
}

function SectionHeading({ count }: { count: number }) {
  return (
    <div className="flex items-center gap-2 text-sm font-bold">
      <PaperClipOutlined className="text-emerald-700 dark:text-emerald-300" />
      <h3>اسناد سفارش</h3>
      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
        {count.toLocaleString("fa-IR")}
      </span>
    </div>
  );
}

const empty = (
  <p className="text-sm text-slate-600 dark:text-slate-300">
    هنوز سندی برای این سفارش ثبت نشده است.
  </p>
);

export function OrderDocumentList({
  orderId,
  revision,
}: {
  orderId: number;
  revision: number;
}) {
  const { state, retry } = useDocuments(orderId, revision);
  const docs = state.status === "ok" ? state.documents : [];
  const scrollable = docs.length > 2;
  return (
    <section className="record-detail-section grid min-w-0 content-center gap-2 rounded-xl border px-3 py-2.5">
      <SectionHeading count={docs.length} />
      {state.status === "loading" ? (
        <p className="record-detail-label text-xs" role="status">
          در حال دریافت فایل‌ها…
        </p>
      ) : state.status === "error" ? (
        <DataLoadError onRetry={retry} />
      ) : docs.length ? (
        <ul
          className={
            scrollable
              ? "grid max-h-[7.375rem] gap-1.5 overflow-y-auto overscroll-contain pe-1 sm:max-h-14 sm:grid-cols-2"
              : docs.length === 2
                ? "grid gap-1.5 sm:grid-cols-2"
                : "grid gap-1.5"
          }
          aria-label="فایل‌های قابل دانلود سفارش"
          tabIndex={scrollable ? 0 : undefined}
        >
          {docs.map((doc) => {
            const name = doc.name || "فایل بدون نام";
            const facts = [
              doc.extension?.toUpperCase(),
              formatDocumentSize(doc.size),
              doc.type,
              doc.uploadedAt && formatPersianDate(doc.uploadedAt),
              doc.description,
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <li
                key={doc.id}
                className="flex h-14 min-w-0 shrink-0 items-center gap-2 rounded-lg border border-(--ui-border) px-2"
              >
                <span
                  aria-hidden="true"
                  className="grid size-7 shrink-0 place-items-center rounded-md bg-(--button-tint) text-(--button-accent)"
                >
                  <FileIcon extension={doc.extension} />
                </span>
                <div className="min-w-0 flex-1">
                  <p title={name} className="truncate text-sm font-semibold">
                    <bdi>{name}</bdi>
                  </p>
                  <p
                    title={facts}
                    className="record-detail-label truncate text-xs"
                  >
                    {facts}
                  </p>
                </div>
                <DownloadLink orderId={orderId} document={doc} />
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="record-detail-label text-xs">
          فایلی برای دانلود ثبت نشده است.
        </p>
      )}
    </section>
  );
}

const fileTypeOptions = [
  "فرم سفارش",
  "پیش‌فاکتور",
  "فاکتور",
  "قرارداد",
  "رسید پرداخت",
  "حواله",
  "گواهی یا مجوز",
  "گزارش",
  "تصویر مستند",
  "سایر",
];

function DocumentInputs({
  value,
  onChange,
  disabled,
}: {
  value: DocumentFields;
  onChange: (value: DocumentFields) => void;
  disabled: boolean;
}) {
  const typeId = useId();
  const types =
    value.type && !fileTypeOptions.includes(value.type)
      ? [value.type, ...fileTypeOptions]
      : fileTypeOptions;
  return (
    <div className="grid min-w-0 gap-2 sm:grid-cols-2">
      <label className="grid gap-1 text-xs">
        نام فایل
        <Input
          maxLength={200}
          value={value.name}
          disabled={disabled}
          onChange={(event) => onChange({ ...value, name: event.target.value })}
        />
      </label>
      <div className="grid min-w-0 gap-1 text-xs">
        <label htmlFor={typeId}>
          نوع فایل <span className="text-slate-500">(اختیاری)</span>
        </label>
        <Select<string>
          id={typeId}
          allowClear
          showSearch
          optionFilterProp="label"
          placeholder="انتخاب دستهٔ فایل"
          value={value.type || undefined}
          disabled={disabled}
          options={types.map((type) => ({ value: type, label: type }))}
          onChange={(type) => onChange({ ...value, type: type ?? "" })}
        />
      </div>
      <label className="grid gap-1 text-xs sm:col-span-2">
        توضیحات (اختیاری)
        <Input
          maxLength={500}
          value={value.description}
          disabled={disabled}
          onChange={(event) =>
            onChange({ ...value, description: event.target.value })
          }
        />
      </label>
    </div>
  );
}

export function OrderDocumentEditor({
  orderId,
  edits,
  onChange,
  disabled,
}: {
  orderId: number | null;
  edits: DocumentEdits;
  onChange: (value: DocumentEdits) => void;
  disabled: boolean;
}) {
  const { state, retry } = useDocuments(orderId);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [target, setTarget] = useState<OrderDocument | null>(null);
  const [editing, setEditing] = useState<number | string | null>(null);
  const docs = state.status === "ok" ? state.documents : [];
  const limits = state.status === "ok" ? state.limits : defaultDocumentLimits;
  const total =
    docs.filter((doc) => !edits.removed.includes(doc.id)).length +
    edits.added.length;
  const canAdd = !disabled && state.status === "ok";

  function addFiles(incoming: FileList | null) {
    if (!incoming || !canAdd) return;
    const batch = Array.from(incoming);
    const valid = batch.filter(
      (file) =>
        documentExtension(file.name.split(".").at(-1) ?? "") &&
        file.name.includes(".") &&
        file.size > 0 &&
        file.size <= limits.fileBytes,
    );
    const next = [...edits.added];
    const seen = new Set(
      next.map(
        ({ file }) => `${file.name}\0${file.size}\0${file.lastModified}`,
      ),
    );
    let bytes = next.reduce((n, item) => n + item.file.size, 0);
    let skipped = batch.length - valid.length;
    let pendingCount = total;
    for (const file of valid) {
      const key = `${file.name}\0${file.size}\0${file.lastModified}`;
      if (
        seen.has(key) ||
        pendingCount >= limits.maxFiles ||
        bytes + file.size > limits.totalBytes
      ) {
        skipped++;
        continue;
      }
      seen.add(key);
      bytes += file.size;
      pendingCount++;
      next.push({
        key: crypto.randomUUID(),
        file,
        name: file.name.replace(/\.[^.]+$/, "").slice(0, 200),
        type: "",
        description: "",
      });
    }
    setNotice(
      skipped
        ? "بعضی فایل‌ها تکراری، غیرمجاز یا خارج از محدودیت حجم و تعداد بودند."
        : null,
    );
    if (next.length === edits.added.length + 1)
      setEditing(next.at(-1)?.key ?? null);
    onChange({ ...edits, added: next });
  }

  const close = () => {
    setOpen(false);
    setDragging(false);
    setNotice(null);
    setTarget(null);
    setEditing(null);
  };

  return (
    <>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <GreenhouseButton
          type="button"
          variant="soft"
          icon={total > 0 ? <PaperClipOutlined /> : <PlusOutlined />}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
          disabled={disabled}
        >
          {total > 0 ? "مدیریت فایل‌ها" : "اضافه کردن فایل"}
        </GreenhouseButton>
        {total > 0 && (
          <span
            className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
            aria-live="polite"
          >
            {total.toLocaleString("fa-IR")} فایل
          </span>
        )}
      </div>
      <ResponsiveModal
        open={open}
        onCancel={close}
        centered
        width={680}
        closable={false}
        maskClosable={false}
        title={
          <FormModalHeader
            heading="فایل‌های سفارش"
            description="تغییرات فایل‌ها با ثبت یا ذخیرهٔ سفارش اعمال می‌شوند."
            onClose={close}
          />
        }
        styles={{
          content: { padding: 0 },
          header: { margin: 0 },
          footer: { margin: 0 },
        }}
        footer={
          <div className="flex justify-end border-t border-slate-200 px-4 py-2.5 dark:border-slate-700">
            <GreenhouseButton type="button" onClick={close}>
              بازگشت به سفارش
            </GreenhouseButton>
          </div>
        }
      >
        <section className="grid min-w-0 gap-3 p-3 sm:p-4" dir="rtl">
          <div
            className={`flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed px-3 py-2 ${dragging ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950" : "border-slate-300 dark:border-slate-600"}`}
            onDragOver={(event) => {
              if (event.dataTransfer.types.includes("Files")) {
                event.preventDefault();
                if (canAdd) setDragging(true);
              }
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              addFiles(event.dataTransfer.files);
            }}
          >
            <div className="flex min-w-0 items-start gap-2">
              <InboxOutlined className="mt-0.5 text-lg text-emerald-700 dark:text-emerald-300" />
              <div className="text-xs leading-5">
                <p className="font-semibold">
                  فایل‌ها را انتخاب کنید یا اینجا بکشید
                </p>
                <p className="text-slate-600 dark:text-slate-300">
                  حداکثر {formatDocumentSize(limits.fileBytes)} برای هر فایل
                </p>
                <p className="text-slate-500 dark:text-slate-400" dir="ltr">
                  PDF · DOCX · XLSX · JPG · PNG · WEBP
                </p>
              </div>
            </div>
            <input
              ref={input}
              type="file"
              hidden
              style={{ display: "none" }}
              multiple
              accept={Object.keys(documentFormats)
                .map((extension) => "." + extension)
                .join(",")}
              onChange={(event) => {
                addFiles(event.currentTarget.files);
                event.currentTarget.value = "";
              }}
            />
            <GreenhouseButton
              type="button"
              variant="secondary"
              icon={<PlusOutlined />}
              disabled={!canAdd}
              onClick={() => input.current?.click()}
            >
              انتخاب فایل
            </GreenhouseButton>
          </div>
          {notice && (
            <p
              role="alert"
              className="text-sm text-amber-800 dark:text-amber-300"
            >
              {notice}
            </p>
          )}
          {state.status === "loading" && (
            <p role="status">در حال دریافت اسناد…</p>
          )}
          {state.status === "error" && <DataLoadError onRetry={retry} />}
          {total === 0 && (orderId === null || state.status === "ok") && empty}
          <div className="grid min-w-0 gap-2">
            {docs.map((doc) => {
              const removed = edits.removed.includes(doc.id);
              const changed = edits.edited.find((item) => item.id === doc.id);
              const fields = changed ?? {
                name: doc.name ?? "",
                type: doc.type ?? "",
                description: doc.description ?? "",
              };
              return (
                <DocumentCard key={doc.id} {...doc} {...(changed ?? {})}>
                  {removed ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-rose-50 px-2 py-1 text-xs text-rose-800 dark:bg-rose-950 dark:text-rose-200">
                        این فایل پس از ذخیرهٔ تغییرات حذف می‌شود.
                      </span>
                      <GreenhouseButton
                        type="button"
                        variant="secondary"
                        icon={<UndoOutlined />}
                        disabled={disabled}
                        onClick={() =>
                          onChange({
                            ...edits,
                            removed: edits.removed.filter(
                              (id) => id !== doc.id,
                            ),
                          })
                        }
                      >
                        بازگردانی
                      </GreenhouseButton>
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center gap-2">
                        {orderId !== null && (
                          <DownloadLink orderId={orderId} document={doc} />
                        )}
                        <GreenhouseButton
                          type="button"
                          variant="secondary"
                          icon={<EditOutlined />}
                          disabled={disabled}
                          onClick={() =>
                            setEditing((id) => (id === doc.id ? null : doc.id))
                          }
                        >
                          مشخصات
                        </GreenhouseButton>
                        <GreenhouseButton
                          type="button"
                          variant="danger-soft"
                          icon={<DeleteOutlined />}
                          disabled={disabled}
                          onClick={() => setTarget(doc)}
                        >
                          حذف فایل
                        </GreenhouseButton>
                      </div>
                      {editing === doc.id && (
                        <DocumentInputs
                          value={fields}
                          disabled={disabled}
                          onChange={(value) =>
                            onChange({
                              ...edits,
                              edited: [
                                ...edits.edited.filter(
                                  (item) => item.id !== doc.id,
                                ),
                                { ...value, id: doc.id },
                              ],
                            })
                          }
                        />
                      )}
                    </>
                  )}
                </DocumentCard>
              );
            })}
            {edits.added.map((draft) => (
              <DocumentCard
                key={draft.key}
                name={draft.name || draft.file.name}
                extension={
                  documentExtension(draft.file.name.split(".").at(-1) ?? "") ??
                  null
                }
                type={draft.type || "فایل جدید؛ ذخیره نشده"}
                description={null}
                size={String(draft.file.size)}
                uploadedAt={null}
              >
                {editing === draft.key && (
                  <DocumentInputs
                    value={draft}
                    disabled={disabled}
                    onChange={(value) =>
                      onChange({
                        ...edits,
                        added: edits.added.map((item) =>
                          item.key === draft.key ? { ...item, ...value } : item,
                        ),
                      })
                    }
                  />
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="me-auto rounded-md bg-emerald-50 px-2 py-1 text-xs text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                    این فایل پس از ذخیرهٔ سفارش اضافه می‌شود.
                  </span>
                  <GreenhouseButton
                    type="button"
                    variant="secondary"
                    icon={<EditOutlined />}
                    disabled={disabled}
                    onClick={() =>
                      setEditing((key) =>
                        key === draft.key ? null : draft.key,
                      )
                    }
                  >
                    مشخصات
                  </GreenhouseButton>
                  <GreenhouseButton
                    type="button"
                    variant="danger-soft"
                    icon={<DeleteOutlined />}
                    disabled={disabled}
                    onClick={() =>
                      onChange({
                        ...edits,
                        added: edits.added.filter(
                          (item) => item.key !== draft.key,
                        ),
                      })
                    }
                  >
                    حذف فایل
                  </GreenhouseButton>
                </div>
              </DocumentCard>
            ))}
          </div>
          <DeleteModal
            open={target !== null}
            id={target?.id}
            name={target?.name ?? "سند"}
            onClose={() => setTarget(null)}
            onDelete={(id) => {
              onChange({ ...edits, removed: [...edits.removed, id] });
              setTarget(null);
            }}
            description="فایل فقط پس از ذخیرهٔ تغییرات سفارش حذف می‌شود."
          />
        </section>
      </ResponsiveModal>
    </>
  );
}
