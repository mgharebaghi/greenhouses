"use client";

import { SearchOutlined } from "@ant-design/icons";
import { Input } from "antd";
import clsx from "clsx";
import type { ReactNode } from "react";
import type { WorkerCardData } from "../domain/worker-selection";

export function WorkerSearch({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Input
      aria-label="جست‌وجوی پیوندزن"
      placeholder="نام، کد پیوندزن یا کد ملی"
      prefix={<SearchOutlined aria-hidden="true" />}
      allowClear
      value={value}
      onChange={(event) => onChange(event.target.value)}
      onPressEnter={(event) => event.preventDefault()}
    />
  );
}

export function WorkerCardGrid({ children }: { children: ReactNode }) {
  return (
    <ul className="grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2 md:grid-cols-3">
      {children}
    </ul>
  );
}

export function WorkerCard({
  worker,
  position,
  control,
  children,
  selected,
}: {
  worker: WorkerCardData;
  position: number;
  control?: ReactNode;
  children?: ReactNode;
  selected?: boolean;
}) {
  return (
    <li
      className={clsx(
        "record-detail-section flex min-w-0 flex-col gap-3 rounded-xl border p-3",
        control &&
          "relative focus-within:ring-2 focus-within:ring-emerald-500/60",
        selected &&
          "border-emerald-500! bg-emerald-50! dark:bg-emerald-950/40!",
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <span
          aria-hidden="true"
          className="grid size-8 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600 dark:bg-slate-700 dark:text-slate-200"
        >
          {position.toLocaleString("fa-IR")}
        </span>
        <p
          className={clsx(
            "min-w-0 break-words text-sm font-semibold",
            control && "flex-1",
          )}
        >
          {worker.name || "نام ثبت نشده"}
        </p>
        {control}
      </div>
      <dl className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 px-2.5 py-2 dark:bg-slate-800/70">
        <div className="min-w-0">
          <dt className="record-detail-label text-xs">کد پیوندزن</dt>
          <dd className="mt-0.5 font-mono text-xs font-medium [overflow-wrap:anywhere]">
            <bdi dir="ltr">{worker.personCode || "—"}</bdi>
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="record-detail-label text-xs">کد ملی</dt>
          <dd className="mt-0.5 font-mono text-xs font-medium [overflow-wrap:anywhere]">
            <bdi dir="ltr">{worker.nationalCode || "—"}</bdi>
          </dd>
        </div>
      </dl>
      {children}
    </li>
  );
}
