"use client";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  ReloadOutlined,
  SortAscendingOutlined,
  SortDescendingOutlined,
} from "@ant-design/icons";
import { Input, Slider, Spin, Tag, Tooltip } from "antd";
import { Checkbox } from "@/shared/components/FormControls";
import GreenhouseButton from "@/shared/components/GreenhouseButton";
import FormFeedback from "@/shared/components/FormFeedback";
import DataLoadError from "@/shared/components/DataLoadError";
import { toPersianDigits } from "@/shared/utils/digits";
import { listHealingTrays, selectHealingTrays } from "../actions";
import {
  canSelectTray,
  mergeSelection,
  type Status,
} from "../domain/operation";
import { useHealingPage, initialQuery } from "./useHealingPage";
import HealingStatus from "./HealingStatus";

type Tray = {
  id: number;
  number: number | null;
  code: string | null;
  room: string | null;
  state: Status;
};

export function TrayCard({
  tray,
  choice,
}: {
  tray: Omit<Tray, "id">;
  choice?: {
    checked: boolean;
    disabled: boolean;
    onChange: (checked: boolean) => void;
  };
}) {
  const code = (
    <>
      <span className="record-detail-label me-2 text-xs">کد RFID</span>
      <bdi
        dir="ltr"
        className="font-mono text-sm font-bold [overflow-wrap:anywhere]"
      >
        {tray.code || "بدون کد"}
      </bdi>
    </>
  );
  return (
    <div
      className={
        "record-detail-section min-w-0 rounded-xl border p-3 " +
        (choice?.checked ? "ring-2 ring-emerald-500" : "")
      }
    >
      {choice ? (
        <Checkbox
          className="w-full"
          checked={choice.checked}
          disabled={choice.disabled}
          aria-label={`انتخاب سینی ${tray.number}، تگ ${tray.code ?? "بدون کد"}`}
          onChange={(e) => choice.onChange(e.target.checked)}
        >
          {code}
        </Checkbox>
      ) : (
        code
      )}
      <div className="mt-2 flex flex-wrap items-center gap-y-1">
        <Tag color="cyan" className="rounded-full! px-2.5! font-medium">
          سینی {toPersianDigits(tray.number ?? "—")}
        </Tag>
        <HealingStatus status={tray.state} />
      </div>
      {tray.room && (
        <p className="record-detail-label mt-1 break-words text-xs">
          {tray.room}
        </p>
      )}
    </div>
  );
}

export default function HealingTrayPicker({
  children,
  orderId,
  kind,
  selected,
  setSelected,
  disabled,
  onBusyChange,
}: {
  children: ReactNode;
  orderId: number;
  kind: "entry" | "exit";
  selected: readonly number[];
  setSelected: (ids: number[]) => void;
  disabled: boolean;
  onBusyChange: (busy: boolean) => void;
}) {
  const [query, setQuery] = useState({
    ...initialQuery,
    pageSize: 12,
    sortField: "number",
    sortOrder: "asc" as "asc" | "desc",
  });
  const [range, setRange] = useState<{
    bounds: { from: number; to: number };
    from: number;
    to: number;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const load = useCallback(
    () =>
      listHealingTrays({
        ...query,
        orderId,
        range: range ? { from: range.from, to: range.to } : undefined,
      }),
    [query, orderId, range],
  );
  const page = useHealingPage<Tray>(
    load,
    range ? `${range.from}-${range.to}` : query.search,
  );
  const selectedSet = new Set(selected);
  const locked = disabled || busy;
  const bounds = range?.bounds ?? page.bounds;
  const searching = !!query.search.trim();
  const cannotSelect = locked || page.loading || !!page.error || !page.total;
  const allowed = (t: Tray) => canSelectTray(kind, t.state);
  function add(ids: number[], skipped = 0) {
    setSelected(mergeSelection(selected, ids));
    setMessage(
      skipped
        ? `${toPersianDigits(skipped)} سینی برای این عملیات قابل انتخاب نبود.`
        : ids.length
          ? ""
          : "سینی قابل انتخابی پیدا نشد.",
    );
  }
  async function select() {
    if (cannotSelect) return;
    if (page.rows.length === page.total) {
      const matches = page.rows;
      const ids = matches.filter(allowed).map((t) => t.id);
      add(ids, matches.length - ids.length);
      return;
    }
    setBusy(true);
    onBusyChange(true);
    try {
      const result = await selectHealingTrays({
        orderId,
        kind,
        search: query.search,
        range: range ? { from: range.from, to: range.to } : undefined,
      });
      if (!alive.current) return;
      if (result.status === "error") setMessage(result.message);
      else add(result.ids, result.skipped);
    } catch {
      if (alive.current)
        setMessage("انتخاب گروهی انجام نشد. دوباره تلاش کنید.");
    } finally {
      if (alive.current) {
        setBusy(false);
        onBusyChange(false);
      }
    }
  }
  const span = range
    ? [range.from, range.to]
    : bounds
      ? [bounds.from, bounds.to]
      : null;
  const showTools =
    !!range ||
    !!query.search ||
    page.total > 1 ||
    query.page > 1 ||
    selected.length > page.total;
  const pages = Math.ceil(page.total / query.pageSize);
  const ascending = query.sortOrder === "asc";
  const sortLabel = ascending
    ? "مرتب‌سازی نزولی سینی‌ها"
    : "مرتب‌سازی صعودی سینی‌ها";
  return (
    <section aria-label="سینی‌های سفارش" className="grid min-w-0 gap-2">
      <div
        className={
          kind === "entry"
            ? "grid min-w-0 grid-cols-1 items-start gap-2 sm:grid-cols-2 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
            : "grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-2 sm:grid-cols-[minmax(0,18rem)_auto] sm:justify-between"
        }
      >
        {children}
        <div
          className={
            kind === "entry"
              ? "flex items-center justify-end gap-2 sm:pt-6"
              : "flex items-center gap-2 pt-6"
          }
        >
          {showTools && (
            <Tooltip title={sortLabel} trigger={["hover", "focus"]}>
              <GreenhouseButton
                aria-label={sortLabel}
                icon={
                  ascending ? (
                    <SortAscendingOutlined />
                  ) : (
                    <SortDescendingOutlined />
                  )
                }
                variant="secondary"
                disabled={locked || page.loading || page.total < 2}
                onClick={() =>
                  setQuery((current) => ({
                    ...current,
                    page: 1,
                    sortOrder: current.sortOrder === "asc" ? "desc" : "asc",
                  }))
                }
              />
            </Tooltip>
          )}
          <Tooltip title="تازه‌سازی فهرست">
            <GreenhouseButton
              aria-label="تازه‌سازی فهرست"
              icon={<ReloadOutlined />}
              variant="secondary"
              disabled={locked || page.loading}
              onClick={() => {
                setMessage("");
                if (range) {
                  setRange(null);
                  setQuery((old) => ({ ...old, page: 1 }));
                } else void page.refresh();
              }}
            />
          </Tooltip>
        </div>
      </div>
      {showTools && (
        <>
          <Input
            allowClear
            className="w-full"
            placeholder="جست‌وجوی شماره سینی یا کد تگ"
            aria-label="جست‌وجوی سینی"
            maxLength={100}
            disabled={locked}
            value={query.search}
            onPressEnter={(e) => e.preventDefault()}
            onChange={(e) => {
              setQuery({ ...query, page: 1, search: e.target.value });
              setRange(null);
              setMessage("");
            }}
          />
          {bounds &&
            bounds.from !== bounds.to &&
            span &&
            !searching &&
            !page.error && (
              <div className="record-detail-section grid items-center gap-2 rounded-xl border px-3 py-2 sm:grid-cols-[auto_minmax(0,1fr)]">
                <span className="text-xs">
                  سینی {toPersianDigits(span[0])} تا {toPersianDigits(span[1])}
                </span>
                <Slider
                  range
                  min={bounds.from}
                  max={bounds.to}
                  value={span}
                  disabled={locked}
                  ariaLabelForHandle={[
                    "ابتدای بازهٔ سینی",
                    "انتهای بازهٔ سینی",
                  ]}
                  onChange={([from, to]) => {
                    setRange({ bounds, from, to });
                    setQuery((old) => ({ ...old, page: 1 }));
                    setMessage("");
                  }}
                />
              </div>
            )}
          <div className="flex flex-wrap items-center gap-2">
            <GreenhouseButton
              text={
                range
                  ? "انتخاب همه در بازه"
                  : searching
                    ? "انتخاب همه نتایج"
                    : "انتخاب همه"
              }
              variant="soft"
              disabled={cannotSelect}
              onClick={() => void select()}
            />
            <GreenhouseButton
              text="لغو همه انتخاب‌ها"
              variant="secondary"
              disabled={locked || !selected.length}
              onClick={() => {
                setSelected([]);
                setMessage("");
              }}
            />
            <span
              aria-live="polite"
              className="ms-auto rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
            >
              {toPersianDigits(selected.length)} انتخاب‌شده
            </span>
            {!page.loading && (
              <span className="record-detail-label text-xs">
                {toPersianDigits(page.total)} سینی
              </span>
            )}
          </div>
        </>
      )}
      {kind === "exit" && (
        <p className="record-detail-label text-xs">
          فقط سینی‌های دارای ورود معتبر قابل انتخاب‌اند. ثبت مجدد خروج نیاز به
          تأیید دارد.
        </p>
      )}
      {message && <FormFeedback message={{ status: "error", message }} />}
      <div aria-busy={page.loading} className="min-h-16 p-1">
        {page.loading ? (
          <div className="py-4 text-center">
            <Spin aria-label="دریافت سینی‌ها" />
          </div>
        ) : page.error ? (
          <DataLoadError
            message={page.error}
            onRetry={() => void page.refresh()}
          />
        ) : page.rows.length ? (
          <ul
            className={
              page.rows.length === 1
                ? "grid grid-cols-1"
                : "grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3"
            }
          >
            {page.rows.map((tray) => (
              <li key={tray.id} className="min-w-0">
                <TrayCard
                  tray={tray}
                  choice={{
                    checked: selectedSet.has(tray.id),
                    disabled: locked || !allowed(tray),
                    onChange: (checked) => {
                      if (checked) add([tray.id]);
                      else {
                        setSelected(selected.filter((id) => id !== tray.id));
                        setMessage("");
                      }
                    },
                  }}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p
            role="status"
            className="record-detail-section rounded-xl border p-4 text-center text-sm"
          >
            {range
              ? "در این بازه سینی فعالی وجود ندارد. بازه را تغییر دهید."
              : searching
                ? "نتیجه‌ای پیدا نشد. شماره سینی یا کد تگ را بررسی کنید."
                : query.page > 1
                  ? "این صفحه خالی است. به صفحه قبل برگردید."
                  : "سینی فعالی برای این سفارش پیدا نشد. تخصیص تگ RFID را در صفحه ثبت سفارش بررسی کنید."}
          </p>
        )}
      </div>
      {(pages > 1 || query.page > 1) && (
        <div className="flex flex-wrap items-center justify-center gap-2">
          <GreenhouseButton
            text="قبلی"
            variant="secondary"
            disabled={locked || page.loading || query.page === 1}
            onClick={() => setQuery({ ...query, page: query.page - 1 })}
          />
          <span className="text-sm">
            صفحه {toPersianDigits(query.page)} از{" "}
            {toPersianDigits(Math.max(1, pages))}
          </span>
          <GreenhouseButton
            text="بعدی"
            variant="secondary"
            disabled={locked || page.loading || query.page >= pages}
            onClick={() => setQuery({ ...query, page: query.page + 1 })}
          />
        </div>
      )}
    </section>
  );
}
