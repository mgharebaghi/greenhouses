"use client";

import { CloseOutlined, DeleteOutlined } from "@ant-design/icons";
import GreenhouseButton from "@/shared/components/GreenhouseButton";
import { formatDocumentSize } from "../domain/documents";
import type { UploadState } from "./document-upload";

type Props =
  | { mode: "delete" }
  | { mode: "pending"; added: number; removed: number }
  | {
      mode: "upload";
      state: UploadState;
      cancel: () => void;
      alsoDeleting: boolean;
    };

const frame =
  "flex h-10 min-w-0 items-center gap-2 rounded-[10px] border px-2.5 text-xs";

export default function DocumentUploadFeedback(props: Props) {
  if (props.mode === "pending") {
    const { added, removed } = props;
    const tint =
      added && removed
        ? "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        : added
          ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
          : "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-200";
    const changes = [
      added ? added.toLocaleString("fa-IR") + " فایل اضافه" : "",
      removed ? removed.toLocaleString("fa-IR") + " فایل حذف" : "",
    ]
      .filter(Boolean)
      .join(" و ");
    const message = "پس از ذخیره، " + changes + " می‌شود.";
    return (
      <div role="status" title={message} className={frame + " " + tint}>
        <span className="min-w-0 truncate font-medium">{message}</span>
      </div>
    );
  }
  if (props.mode === "delete") {
    return (
      <div
        role="status"
        className={`${frame} border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-200`}
      >
        <DeleteOutlined className="shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate font-semibold">
          در حال حذف فایل‌ها…
        </span>
        <span
          aria-hidden="true"
          className="size-3 shrink-0 rounded-full border-2 border-current/30 border-e-current motion-safe:animate-spin"
        />
      </div>
    );
  }

  const { state, cancel, alsoDeleting } = props;
  const processing = state.phase === "processing";
  const percent = processing
    ? 100
    : state.total
      ? Math.min(100, Math.floor((state.loaded / state.total) * 100))
      : null;
  const detail = processing
    ? alsoDeleting
      ? "در حال ذخیره و اعمال حذف…"
      : "در حال بررسی و ذخیره…"
    : state.total
      ? `${formatDocumentSize(state.loaded)} از ${formatDocumentSize(state.total)}${state.speed > 0 ? ` · ${formatDocumentSize(state.speed)}/ثانیه` : ""}`
      : "در حال ارسال فایل‌ها…";

  return (
    <div
      className={`${frame} border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200`}
    >
      <div className="grid min-w-0 flex-1 gap-1">
        <div className="flex min-w-0 items-center justify-between gap-2 leading-4">
          <span title={detail} className="min-w-0 truncate font-semibold">
            {detail}
          </span>
          {percent !== null && (
            <span className="shrink-0 tabular-nums">
              {percent.toLocaleString("fa-IR")}٪
            </span>
          )}
        </div>
        {percent !== null && (
          <div
            role="progressbar"
            aria-label="پیشرفت ارسال فایل‌ها"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            aria-valuetext={detail}
            className="h-1 overflow-hidden rounded-full bg-emerald-200 dark:bg-emerald-900"
          >
            <div
              className="h-full rounded-full bg-emerald-600 motion-safe:transition-[width] dark:bg-emerald-400"
              style={{ width: `${percent}%` }}
            />
          </div>
        )}
      </div>
      {!processing && (
        <GreenhouseButton
          type="button"
          variant="ghost"
          icon={<CloseOutlined />}
          className="!size-7"
          aria-label="توقف ارسال"
          title="توقف ارسال"
          onClick={cancel}
        />
      )}
    </div>
  );
}
