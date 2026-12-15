"use client";

import { Select, FieldFeedback } from "@/shared/components/FormControls";
import { loadFormOptions } from "@/shared/forms/load-options";
import { toPersianDigits } from "@/shared/utils/digits";
import { useEffect, useState, type ComponentRef, type Ref } from "react";
import { getTrayTypes } from "../actions";
import { normalizeTraySearch } from "../domain/options";
import {
  isProductionTrayCapacity,
  selectedProductionTray,
} from "../domain/production-choice";
import type { TrayTypeRecord } from "../types/record";

export function useProductionTrayOptions(open: boolean) {
  const [records, setRecords] = useState<TrayTypeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [request, setRequest] = useState(0);
  useEffect(() => {
    if (!open) return;
    return loadFormOptions(
      async (isCurrent) => {
        setLoading(true);
        setError(false);
        const rows = await getTrayTypes();
        if (isCurrent()) setRecords(rows);
      },
      () => setError(true),
      () => setLoading(false),
    );
  }, [open, request]);
  return {
    records,
    loading,
    error,
    reload: () => setRequest((value) => value + 1),
  };
}

function localized(value: number | null | undefined) {
  return value == null ? "—" : toPersianDigits(value);
}

export default function ProductionTraySelect({
  catalog,
  editing,
  value,
  onChange,
  onBlur,
  id,
  ref,
  status,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
  "aria-required": required,
}: {
  catalog: ReturnType<typeof useProductionTrayOptions>;
  editing: boolean;
  value?: number | null;
  onChange?: (id: number | null) => void;
  onBlur?: () => void;
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean | "true" | "false";
  "aria-required"?: boolean | "true" | "false";
  ref?: Ref<ComponentRef<typeof Select>>;
  status?: "" | "error";
}) {
  const choices = catalog.records.map((tray) => {
    const issue = isProductionTrayCapacity(tray.TrayHoleNumber)
      ? null
      : "تعداد حفرهٔ معتبر ندارد.";
    const title = tray.TrayTypeName?.trim() || "سینی بدون نام";
    const details = [
      tray.TrayHoleNumber != null && localized(tray.TrayHoleNumber) + " حفره",
      tray.TrayMaterial,
      tray.TrayHoleVolume != null && localized(tray.TrayHoleVolume) + " cc",
      tray.producerName,
      "#" + localized(tray.ID),
    ]
      .filter(Boolean)
      .join(" · ");
    return {
      value: tray.ID,
      disabled: issue != null,
      label: [title, details, issue].filter(Boolean).join(" · "),
      title,
      details,
      issue,
    };
  });
  const selected = selectedProductionTray(catalog.records, value);
  const stale =
    !catalog.loading && !catalog.error && value != null && !selected;
  return (
    <div className="min-w-0">
      <Select<number, (typeof choices)[number]>
        id={id}
        ref={ref}
        onBlur={onBlur}
        aria-label="نوع سینی"
        aria-describedby={describedBy}
        aria-invalid={invalid ?? (stale || status === "error")}
        aria-required={required ?? true}
        value={selected?.ID}
        status={stale ? "error" : status}
        className="w-full"
        showSearch
        allowClear
        filterOption={(query, option) =>
          option != null &&
          normalizeTraySearch(option.label).includes(normalizeTraySearch(query))
        }
        disabled={catalog.loading || catalog.error}
        loading={catalog.loading}
        options={choices}
        optionLabelProp="title"
        optionRender={({ data }) => (
          <div className="min-w-0 whitespace-normal py-0.5">
            <span className="block text-sm font-semibold">{data.title}</span>
            <span className="block text-xs leading-5 text-(--ui-muted-text)">
              {data.details}
            </span>
            {data.issue && (
              <span className="block text-xs leading-5">{data.issue}</span>
            )}
          </div>
        )}
        placeholder={
          catalog.loading
            ? "در حال دریافت انواع سینی…"
            : editing
              ? "تعیین نشده؛ نوع سینی را انتخاب کنید"
              : "انتخاب نوع سینی"
        }
        notFoundContent="نوع سینی مطابق جست‌وجو پیدا نشد."
        onChange={(trayId) => onChange?.(trayId ?? null)}
      />
      {catalog.error ? (
        <FieldFeedback message="دریافت فهرست انواع سینی انجام نشد. فرم را دوباره باز کنید." />
      ) : stale ? (
        <FieldFeedback message="مشخصات تغییر کرده است؛ نوع سینی را دوباره انتخاب کنید." />
      ) : !catalog.loading && !choices.some((option) => !option.disabled) ? (
        <FieldFeedback message="نوع سینی قابل استفاده‌ای وجود ندارد. مشخصات آن را در اطلاعات پایه تکمیل کنید." />
      ) : null}
    </div>
  );
}

export function ProductionTraySummary({
  tray,
  count,
}: {
  tray?: TrayTypeRecord | null;
  count?: number | null;
}) {
  const material = tray?.TrayMaterial;
  const holes = tray?.TrayHoleNumber;
  const volume = tray?.TrayHoleVolume;
  return (
    <div className="record-form-wide grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <dl className="grid grid-cols-2 items-center gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 sm:grid-cols-3">
        <div className="min-w-0">
          <dt className="text-xs text-(--ui-muted-text)">جنس سینی</dt>
          <dd className="break-words">{material || "—"}</dd>
        </div>
        <div>
          <dt className="text-xs text-(--ui-muted-text)">تعداد حفره</dt>
          <dd>{localized(holes)}</dd>
        </div>
        <div>
          <dt className="text-xs text-(--ui-muted-text)">حجم حفره</dt>
          <dd>
            {localized(volume)}
            {volume == null ? "" : " cc"}
          </dd>
        </div>
      </dl>
      <div className="flex min-w-0 flex-col justify-center rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 dark:border-emerald-800 dark:bg-emerald-950/60">
        <span className="text-xs text-(--ui-muted-text)">تعداد سینی</span>
        <output
          aria-label="تعداد سینی محاسبه‌شده"
          className="text-sm font-semibold text-emerald-900 dark:text-emerald-100"
        >
          {count == null ? "—" : count.toLocaleString("fa-IR")}
        </output>
      </div>
    </div>
  );
}
