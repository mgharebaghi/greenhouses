"use client";

import { LeftOutlined, RightOutlined } from "@ant-design/icons";
import React from "react";
import { toLatinDigits, toPersianDigits } from "@/shared/utils/digits";
import { paginationPages } from "@/shared/table/data";
import GreenhouseButton from "./GreenhouseButton";

interface PaginationProps {
  current: number;
  total: number;
  pageSize: number;
  onChange: (page: number, pageSize: number) => void;
  showSizeChanger?: boolean;
  showQuickJumper?: boolean;
  showTotal?: (total: number, range: [number, number]) => React.ReactNode;
}

export default function Pagination({
  current,
  total,
  pageSize,
  onChange,
  showSizeChanger = true,
  showQuickJumper = true,
  showTotal,
}: PaginationProps) {
  if (total === 0) return null;

  const totalPages = Math.ceil(total / pageSize);
  const pageSizes = [...new Set([5, 10, 20, 50, pageSize])].sort(
    (a, b) => a - b,
  );

  const handlePageChange = (newPage: number) => {
    if (Number.isInteger(newPage) && newPage >= 1 && newPage <= totalPages) {
      onChange(newPage, pageSize);
    }
  };

  const handlePageSizeChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const newSize = Number(e.target.value);
    onChange(1, newSize);
  };

  return (
    <nav
      aria-label="صفحه‌بندی جدول"
      className="border-t border-slate-200/60 bg-slate-50/70 px-3 py-2.5 dark:border-slate-700/60 dark:bg-slate-800/50 sm:px-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
          <span aria-live="polite">
            صفحهٔ {toPersianDigits(current)} از {toPersianDigits(totalPages)}
          </span>
          {showTotal ? (
            <span>
              {showTotal(total, [
                (current - 1) * pageSize + 1,
                Math.min(current * pageSize, total),
              ])}
            </span>
          ) : (
            <span dir="ltr">
              {toPersianDigits(
                `${(current - 1) * pageSize + 1}-${Math.min(current * pageSize, total)} / ${total}`,
              )}
            </span>
          )}
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {showSizeChanger && (
            <select
              aria-label="تعداد ردیف در هر صفحه"
              value={pageSize}
              onChange={handlePageSizeChange}
              className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            >
              {pageSizes.map((value) => (
                <option key={value} value={value}>
                  {toPersianDigits(value)}
                </option>
              ))}
            </select>
          )}

          <div
            dir="ltr"
            className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-xl bg-slate-100/80 p-1 dark:bg-slate-950/60"
          >
            <GreenhouseButton
              aria-label="صفحهٔ قبلی"
              disabled={current === 1}
              onClick={() => handlePageChange(current - 1)}
              variant="ghost"
              className="h-8 min-w-8"
              icon={<LeftOutlined />}
            />

            {paginationPages(current, totalPages).map((page) =>
              typeof page === "number" ? (
                <GreenhouseButton
                  key={page}
                  aria-label={`صفحهٔ ${toPersianDigits(page)}`}
                  aria-current={current === page ? "page" : undefined}
                  onClick={() => handlePageChange(page)}
                  variant={current === page ? "primary" : "ghost"}
                  className="h-8 min-w-8 px-1.5 tabular-nums aria-[current=page]:shadow-sm"
                >
                  {toPersianDigits(page)}
                </GreenhouseButton>
              ) : (
                <span key={page} aria-hidden="true" className="px-1">
                  …
                </span>
              ),
            )}

            <GreenhouseButton
              aria-label="صفحهٔ بعدی"
              disabled={current >= totalPages}
              onClick={() => handlePageChange(current + 1)}
              variant="ghost"
              className="h-8 min-w-8"
              icon={<RightOutlined />}
            />
          </div>
          {showQuickJumper && totalPages > 7 && (
            <form
              className="flex items-center gap-1"
              onSubmit={(event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const field = form.elements.namedItem(
                  "page",
                ) as HTMLInputElement;
                const value = toLatinDigits(field.value.trim());
                const page = Number(value);
                if (!/^\d+$/.test(value) || page < 1 || page > totalPages) {
                  field.setCustomValidity(
                    `شماره‌ای از ۱ تا ${toPersianDigits(totalPages)} وارد کنید.`,
                  );
                  field.reportValidity();
                  return;
                }
                handlePageChange(page);
                form.reset();
              }}
            >
              <input
                name="page"
                aria-label="شمارهٔ صفحه"
                dir="ltr"
                inputMode="numeric"
                placeholder="شمارهٔ صفحه"
                onChange={(event) => event.currentTarget.setCustomValidity("")}
                className="h-8 w-24 rounded-md border border-slate-200 bg-white px-2 text-center text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              />
              <GreenhouseButton
                type="submit"
                variant="secondary"
                className="h-8 px-2"
              >
                برو
              </GreenhouseButton>
            </form>
          )}
        </div>
      </div>
    </nav>
  );
}
