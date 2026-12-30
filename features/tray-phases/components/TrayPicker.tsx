"use client";
import {
  type ReactNode,
  type Dispatch,
  type SetStateAction,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  CheckSquareOutlined,
  FilterOutlined,
  MinusSquareOutlined,
  ReloadOutlined,
  SortAscendingOutlined,
  SortDescendingOutlined,
} from "@ant-design/icons";
import { Dropdown, Input, Slider, Spin, Tag, Tooltip } from "antd";
import { Checkbox, FormGrid } from "@/shared/components/FormControls";
import GreenhouseButton from "@/shared/components/GreenhouseButton";
import FormFeedback from "@/shared/components/FormFeedback";
import DataLoadError from "@/shared/components/DataLoadError";
import { toPersianDigits } from "@/shared/utils/digits";
import type { TrayPhaseActions } from "../types";
import {
  phaseDetails,
  type BlockedTray,
  type TrayPhase,
} from "../domain/phase";
import { mergeSelection, type Status } from "../domain/operation";
import { useTrayPhasePage, initialQuery } from "./useTrayPhasePage";
import { TrayCurrentStatus } from "./TrayPhaseStatus";
import {
  currentPhaseLabel,
  nextPhase,
  type CurrentPhase,
  type TrayFilter,
} from "../domain/timeline";

type Tray = {
  id: number;
  number: number | null;
  code: string | null;
  room: string | null;
  state?: Status;
  selectable?: boolean;
  blockedReason?: string | null;
  blockedBy?: TrayPhase[];
  current: CurrentPhase;
};

function TrayTool({
  label,
  hint = label,
  pressed,
  icon,
  disabled,
  onClick,
}: {
  label: string;
  hint?: string;
  pressed?: boolean;
  icon: ReactNode;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <Tooltip title={hint} trigger={["hover", "focus"]}>
      <GreenhouseButton
        aria-label={label}
        aria-pressed={pressed}
        icon={icon}
        variant={pressed ? "soft" : "ghost"}
        className={
          pressed ? "ring-1 ring-inset ring-(--button-focus)" : undefined
        }
        disabled={disabled}
        onClick={onClick}
      />
    </Tooltip>
  );
}

export function TrayCard({
  tray,
  phase,
  choice,
}: {
  tray: Omit<Tray, "id">;
  phase: TrayPhase;
  choice?: {
    checked: boolean;
    disabled: boolean;
    onChange: (checked: boolean) => void;
  };
}) {
  const blocked = choice ? tray.selectable !== true : false;
  const trayNumber = `سینی ${toPersianDigits(tray.number ?? "—")}`;
  const code = (
    <span className="flex w-full min-w-0 items-center gap-1 whitespace-nowrap">
      <span className="record-detail-label shrink-0 text-xs">کد RFID</span>
      <bdi dir="ltr" className="min-w-0 truncate font-mono text-sm font-bold">
        {tray.code || "بدون کد"}
      </bdi>
    </span>
  );
  return (
    <div
      className={
        "record-detail-section grid h-19 min-w-0 grid-rows-[1.25rem_1.5rem] gap-1 overflow-hidden rounded-xl border p-3 " +
        (choice?.checked && !blocked ? "ring-2 ring-emerald-500" : "")
      }
    >
      <div className="flex min-w-0 items-center overflow-hidden">
        {choice ? (
          <Checkbox
            className="flex! w-full min-w-0 items-center [&>span:last-child]:min-w-0 [&>span:last-child]:flex-1 [&>span:last-child]:overflow-hidden"
            checked={choice.checked && !blocked}
            disabled={choice.disabled || blocked}
            aria-label={`انتخاب سینی ${tray.number}، تگ ${tray.code ?? "بدون کد"}، ${currentPhaseLabel(tray.current)}${blocked && tray.blockedReason ? "، " + tray.blockedReason : ""}`}
            onChange={(e) => choice.onChange(e.target.checked)}
          >
            {code}
          </Checkbox>
        ) : (
          code
        )}
      </div>
      <div className="flex min-w-0 items-center justify-start gap-1">
        <Tag
          color="cyan"
          style={{ marginInlineEnd: 0 }}
          className="m-0! inline-flex! h-6! max-w-[36cqi] min-w-0 shrink-0 items-center overflow-hidden rounded-full! px-1.5! text-xs! font-medium leading-none!"
        >
          <span className="min-w-0 truncate">{trayNumber}</span>
        </Tag>
        <div className="@container flex h-6 min-w-0 flex-1 items-center justify-start gap-1 overflow-hidden">
          <TrayCurrentStatus
            current={tray.current}
            status={tray.state}
            phase={phase}
            compact
            compactWidth={tray.room ? 64 : 100}
          />
          {tray.room && (
            <span
              className="record-detail-label min-w-0 max-w-[38cqi] shrink truncate whitespace-nowrap leading-none"
              style={{
                fontSize: `clamp(0.5rem, calc(${(38 / Math.max(6, tray.room.length * 0.64)).toFixed(2)}cqi - 1px), 0.75rem)`,
              }}
            >
              {tray.room}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

export default function TrayPicker({
  children,
  phase,
  listTrays,
  selectTrays,
  orderId,
  kind,
  selected,
  rejectedTrays,
  setSelected,
  disabled,
  onBusyChange,
}: {
  children: ReactNode;
  phase: TrayPhase;
  listTrays: TrayPhaseActions["trays"];
  selectTrays: TrayPhaseActions["select"];
  orderId: number;
  kind: "entry" | "exit";
  selected: readonly number[];
  rejectedTrays: readonly BlockedTray[];
  setSelected: Dispatch<SetStateAction<number[]>>;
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
  const [filter, setFilter] = useState<TrayFilter>("default");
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
      listTrays({
        ...query,
        orderId,
        kind,
        filter,
        range: range ? { from: range.from, to: range.to } : undefined,
      }),
    [listTrays, query, orderId, kind, filter, range],
  );
  const page = useTrayPhasePage<Tray>(
    load,
    range ? `${range.from}-${range.to}` : query.search,
  );
  const { rows, loading, error, refresh } = page;
  const lastRejection = useRef(rejectedTrays);
  useEffect(() => {
    if (lastRejection.current === rejectedTrays) return;
    lastRejection.current = rejectedTrays;
    if (rejectedTrays.length) void refresh();
  }, [rejectedTrays, refresh]);
  useEffect(() => {
    if (loading || error) return;
    const blocked = new Set(
      rows.filter((tray) => !tray.selectable).map(({ id }) => id),
    );
    if (blocked.size)
      setSelected((ids) =>
        ids.some((id) => blocked.has(id))
          ? ids.filter((id) => !blocked.has(id))
          : ids,
      );
  }, [rows, loading, error, setSelected]);
  const selectedSet = new Set(selected);
  const locked = disabled || busy;
  const bounds = range?.bounds ?? page.bounds;
  const searching = !!query.search.trim();
  const allowed = (t: Tray) => t.selectable === true;
  const cannotSelect =
    locked ||
    loading ||
    !!error ||
    (rows.length === page.total ? !rows.some(allowed) : !page.selectableTotal);
  function add(ids: number[], blockedIds: readonly number[] = []) {
    const blocked = new Set(blockedIds);
    setSelected((current) =>
      mergeSelection(
        current.filter((id) => !blocked.has(id)),
        ids,
      ),
    );
    setMessage("");
  }
  async function select() {
    if (cannotSelect) return;
    if (page.rows.length === page.total) {
      const matches = page.rows;
      const ids = matches.filter(allowed).map((t) => t.id);
      add(
        ids,
        matches.filter((tray) => !tray.selectable).map(({ id }) => id),
      );
      return;
    }
    setBusy(true);
    onBusyChange(true);
    try {
      const result = await selectTrays({
        orderId,
        kind,
        filter,
        search: query.search,
        range: range ? { from: range.from, to: range.to } : undefined,
      });
      if (!alive.current) return;
      if (result.status === "error") setMessage(result.message);
      else {
        add(result.ids, result.blockedIds);
        const blocked = new Set(result.blockedIds);
        if (rows.some((tray) => blocked.has(tray.id) === !!tray.selectable))
          await refresh();
      }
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
  const pages = Math.ceil(page.total / query.pageSize);
  const ascending = query.sortOrder === "asc";
  const sortLabel = ascending
    ? "مرتب‌سازی نزولی سینی‌ها"
    : "مرتب‌سازی صعودی سینی‌ها";
  const selectLabel = range
    ? "انتخاب همهٔ سینی‌های مجاز در بازه"
    : searching
      ? "انتخاب همهٔ سینی‌های مجاز در نتایج جست‌وجو"
      : "انتخاب همهٔ سینی‌های مجاز";
  const following = nextPhase(phase);
  const eligibleLabel =
    kind === "entry"
      ? `در انتظار ${phaseDetails(phase).title}`
      : phaseDetails(phase).inside;
  const observedLabel =
    kind === "entry"
      ? phaseDetails(phase).inside
      : following
        ? `در انتظار ${phaseDetails(following).title}`
        : "تکمیل مراحل";
  const filterLabels = {
    default:
      kind === "entry" ? eligibleLabel : `${eligibleLabel} و ${observedLabel}`,
    eligible: eligibleLabel,
    observed: observedLabel,
    all: "همهٔ سینی‌ها",
  };
  const changeFilter = (value: TrayFilter) => {
    setFilter(value);
    setQuery((old) => ({ ...old, page: 1 }));
    setRange(null);
    setMessage("");
  };
  return (
    <section aria-label="سینی‌های سفارش" className="grid min-w-0 gap-2">
      <FormGrid columns={phase === "healing" && kind === "entry" ? 3 : 2}>
        {children}
      </FormGrid>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Input
          allowClear
          className="min-w-0 flex-[1_1_15rem]"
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
        <div
          role="group"
          aria-label="ابزارهای انتخاب سینی"
          className="flex max-w-full flex-wrap gap-1"
        >
          <Dropdown
            trigger={["click"]}
            disabled={locked}
            menu={{
              selectable: true,
              selectedKeys: [
                kind === "entry" && filter === "default" ? "eligible" : filter,
              ],
              items: [
                ...(kind === "exit"
                  ? [{ key: "default", label: filterLabels.default }]
                  : []),
                { key: "eligible", label: eligibleLabel },
                { key: "observed", label: observedLabel },
                { key: "all", label: filterLabels.all },
              ],
              onClick: ({ key }) => {
                if (
                  key === "default" ||
                  key === "eligible" ||
                  key === "observed" ||
                  key === "all"
                )
                  changeFilter(key);
              },
            }}
          >
            <span>
              <TrayTool
                label="فیلتر وضعیت سینی‌ها"
                hint={filterLabels[filter]}
                pressed={filter !== "all"}
                icon={<FilterOutlined />}
                disabled={locked}
                onClick={() => {}}
              />
            </span>
          </Dropdown>
          <TrayTool
            label={sortLabel}
            icon={
              ascending ? <SortAscendingOutlined /> : <SortDescendingOutlined />
            }
            disabled={locked || loading || page.total < 2}
            onClick={() =>
              setQuery((current) => ({
                ...current,
                page: 1,
                sortOrder: current.sortOrder === "asc" ? "desc" : "asc",
              }))
            }
          />
          <TrayTool
            label={range ? "پاک کردن بازهٔ سینی‌ها" : "تازه‌سازی فهرست سینی‌ها"}
            icon={<ReloadOutlined />}
            disabled={locked || loading}
            onClick={() => {
              setMessage("");
              if (range) {
                setRange(null);
                setQuery((old) => ({ ...old, page: 1 }));
              } else void refresh();
            }}
          />
          <TrayTool
            label={selectLabel}
            icon={<CheckSquareOutlined />}
            disabled={cannotSelect}
            onClick={() => void select()}
          />
          <TrayTool
            label="لغو همهٔ انتخاب‌های سینی"
            icon={<MinusSquareOutlined />}
            disabled={locked || !selected.length}
            onClick={() => {
              setSelected([]);
              setMessage("");
            }}
          />
        </div>
      </div>
      {bounds && bounds.from !== bounds.to && span && !searching && !error && (
        <div className="record-detail-section grid min-w-0 items-center gap-2 rounded-xl border px-3 py-2 sm:grid-cols-[auto_minmax(0,1fr)]">
          <span className="text-xs">
            سینی {toPersianDigits(span[0])} تا {toPersianDigits(span[1])}
          </span>
          <Slider
            range
            min={bounds.from}
            max={bounds.to}
            value={span}
            disabled={locked}
            ariaLabelForHandle={["ابتدای بازهٔ سینی", "انتهای بازهٔ سینی"]}
            tooltip={{ open: false }}
            onChange={([from, to]) => {
              setRange({ bounds, from, to });
              setQuery((old) => ({ ...old, page: 1 }));
              setMessage("");
            }}
          />
        </div>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2 text-xs text-(--ui-muted-text)">
        <span aria-live="polite">
          {toPersianDigits(selected.length)} انتخاب‌شده
        </span>
        {!loading && !error && <span>{toPersianDigits(page.total)} سینی</span>}
      </div>
      {kind === "exit" && (
        <p className="record-detail-label text-xs">
          {phase === "healing"
            ? "سینی‌های فعال و تکمیل‌شده قابل انتخاب‌اند؛ تاریخ خروج قبلی قابل اصلاح است."
            : "سینی‌های فعال و سینی‌های منتظر مرحلهٔ بعد قابل انتخاب‌اند. تا قبل از ورود به مرحلهٔ بعد، تاریخ خروج قبلی قابل اصلاح است."}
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
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {page.rows.map((tray) => (
              <li key={tray.id} className="min-w-0">
                <TrayCard
                  tray={tray}
                  phase={phase}
                  choice={{
                    checked: selectedSet.has(tray.id),
                    disabled: locked || !allowed(tray),
                    onChange: (checked) => {
                      if (checked) add([tray.id]);
                      else {
                        setSelected((current) =>
                          current.filter((id) => id !== tray.id),
                        );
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
                  : filter !== "all"
                    ? "سینی مطابق این وضعیت پیدا نشد. از فیلتر وضعیت برای مشاهدهٔ سایر سینی‌ها استفاده کنید."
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
