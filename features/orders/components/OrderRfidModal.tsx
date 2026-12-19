"use client";

import {
  ReloadOutlined,
  SearchOutlined,
  SortAscendingOutlined,
  SortDescendingOutlined,
} from "@ant-design/icons";
import { Input, Select, Tag, Checkbox, Spin, Tooltip } from "antd";
import { useEffect, useRef, useState } from "react";
import FormModal from "@/shared/components/FormModal";
import { Form, FormActions } from "@/shared/components/FormControls";
import useSavedForm from "@/shared/forms/useSavedForm";
import type { RefreshFormList } from "@/shared/forms/submit";
import GreenhouseButton from "@/shared/components/GreenhouseButton";

import {
  listOrderTags,
  saveOrderTags,
  selectMatchingOrderTags,
} from "../actions";
import { maxOrderTags } from "../domain/rfid-assignment";
import type { OrderDetails } from "../types/details";

type Snapshot = Extract<
  Awaited<ReturnType<typeof listOrderTags>>,
  { status: "ok" }
>;
const filterOptions = [
  { value: "available", label: "آزاد و متصل به این سفارش" },
  { value: "all", label: "همه تگ‌ها" },
  { value: "free", label: "آزاد" },
  { value: "current", label: "متصل به این سفارش" },
  { value: "other", label: "متصل به سایر سفارش‌ها" },
  { value: "inactive", label: "غیرفعال" },
] as const;
type Filter = (typeof filterOptions)[number]["value"];
const stateLabels = {
  free: "آزاد",
  current: "این سفارش",
  other: "سفارش دیگر",
  conflict: "سابقه ناسازگار",
};
const format = (n: number) => n.toLocaleString("fa-IR");

export default function OrderRfidModal({
  order,
  open,
  onClose,
  afterClose,
  onSaved,
}: {
  order: OrderDetails;
  open: boolean;
  afterClose: () => void;
  onClose: () => void;
  onSaved: RefreshFormList;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("available");
  const [descending, setDescending] = useState(false);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [initial, setInitial] = useState<Snapshot["current"] | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  const savedForm = useSavedForm();
  const [resultKey, setResultKey] = useState("");
  const lock = useRef(false);
  const selectedRef = useRef<number[]>([]);
  const initialRef = useRef<Snapshot["current"] | null>(null);

  const base = new Set(
    initial?.flatMap(({ RFID_Id }) => (RFID_Id === null ? [] : [RFID_Id])),
  );
  const picked = new Set(selected);
  const added = selected.filter((id) => !base.has(id));
  const removed = [...base].filter((id) => !picked.has(id));
  const dirty = added.length + removed.length > 0;
  const fresh = JSON.stringify([query, filter, descending, page]) === resultKey;
  const changed =
    !!initial &&
    !!snapshot &&
    (initial.length !== snapshot.current.length ||
      initial.some(({ ID }, index) => ID !== snapshot.current[index]?.ID));
  const conflicts =
    snapshot?.conflicts.filter((id) => added.includes(id)) ?? [];
  const sortLabel = descending
    ? "ترتیب فعلی نزولی؛ مرتب‌سازی صعودی"
    : "ترتیب فعلی صعودی؛ مرتب‌سازی نزولی";

  function updateSelection(ids: number[]) {
    selectedRef.current = ids;
    setSelected(ids);
  }

  useEffect(() => {
    if (!open) return;
    function focus() {
      if (!document.hidden && !lock.current) setRevision((n) => n + 1);
    }
    window.addEventListener("focus", focus);
    return () => window.removeEventListener("focus", focus);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let current = true;
    const timer = window.setTimeout(
      async () => {
        setLoading(true);
        try {
          const check = selectedRef.current.filter(
            (id) => !initialRef.current?.some(({ RFID_Id }) => RFID_Id === id),
          );
          const result = await listOrderTags({
            orderId: order.ID,
            query,
            filter,
            descending,
            page,
            check,
          });
          if (!current) return;
          if (result.status === "error") {
            setError(result.message);
            return;
          }
          setSnapshot(result);
          setResultKey(JSON.stringify([query, filter, descending, page]));
          setError("");
          if (!initialRef.current) {
            initialRef.current = result.current;
            setInitial(result.current);
            updateSelection([
              ...new Set(
                result.current.flatMap(({ RFID_Id }) =>
                  RFID_Id === null ? [] : [RFID_Id],
                ),
              ),
            ]);
          }
        } catch {
          if (current) setError("دریافت تگ‌ها انجام نشد. دوباره تلاش کنید.");
        } finally {
          if (current) setLoading(false);
        }
      },
      query ? 280 : 0,
    );
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [open, order.ID, query, filter, descending, page, revision]);

  function close() {
    if (lock.current) return;
    onClose();
  }

  function reset() {
    initialRef.current = null;
    setInitial(null);
    updateSelection([]);
    setConfirmReset(false);
    setSaveError("");
    setLoading(true);
    setRevision((n) => n + 1);
  }

  async function selectAll() {
    if (lock.current || !fresh || loading) return;
    lock.current = true;
    setBusy(true);
    try {
      const result = await selectMatchingOrderTags({
        orderId: order.ID,
        query,
        filter,
        descending,
        page,
      });
      if (result.status === "error") return setError(result.message);
      const ids = [...new Set([...selectedRef.current, ...result.ids])];
      if (ids.length > maxOrderTags)
        return setError("حداکثر ۵۰۰ تگ می‌توانید انتخاب کنید.");
      updateSelection(ids);
      setError("");
    } catch {
      setError("انتخاب گروهی انجام نشد.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function save() {
    if (
      !initial ||
      lock.current ||
      loading ||
      confirmReset ||
      savedForm.saved ||
      !dirty ||
      changed ||
      conflicts.length
    )
      return;
    lock.current = true;
    setBusy(true);
    setSaveError("");
    try {
      const result = await saveOrderTags({
        orderId: order.ID,
        expected: initial.map(({ ID }) => ID),
        selected,
      });
      if (result.status === "error") {
        setSaveError(result.message);
        return;
      }
      await savedForm.complete(result.message, onSaved, onClose);
    } catch {
      setSaveError("ذخیره انجام نشد. دوباره تلاش کنید.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <FormModal
      open={open}
      afterClose={afterClose}
      onClose={close}
      heading="تخصیص تگ‌های RFID"
      editing
      busy={busy}
      savedForm={savedForm}
      width={900}
    >
      <Form
        layout="vertical"
        onFinish={save}
        fieldsClassName="grid gap-3"
        actions={
          <FormActions
            editing
            onCancel={close}
            loading={busy}
            message={
              saveError || error
                ? { status: "error", message: saveError || error }
                : null
            }
            submitDisabled={
              !dirty || changed || !!conflicts.length || loading || confirmReset
            }
          />
        }
      >
        <dl className="record-detail-section grid grid-cols-2 gap-3 rounded-xl border p-3 sm:grid-cols-4">
          {[
            ["شماره سفارش", order.OrderCode || "—"],
            [
              "نام مشتری",
              [order.customer?.FirstName, order.customer?.LastName]
                .filter(Boolean)
                .join(" ") || "—",
            ],
            [
              "تعداد بذر سفارش",
              order.OrderCount == null ? "—" : format(order.OrderCount),
            ],
            [
              "تگ‌های تخصیص‌یافته",
              snapshot ? format(snapshot.current.length) : "—",
            ],
          ].map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="record-detail-label text-xs">{label}</dt>
              <dd className="text-sm font-bold break-words">
                <bdi>{value}</bdi>
              </dd>
            </div>
          ))}
        </dl>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_13rem_auto]">
          <Input
            className="col-span-2 sm:col-span-1"
            value={query}
            onPressEnter={(event) => event.preventDefault()}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
            disabled={busy}
            aria-label="جست‌وجوی EPC"
            placeholder="جست‌وجوی کد تگ"
            maxLength={100}
            allowClear
            prefix={<SearchOutlined />}
          />
          <Select
            value={filter}
            options={[...filterOptions]}
            aria-label="وضعیت تخصیص"
            disabled={busy}
            onChange={(value: Filter) => {
              setFilter(value);
              setPage(1);
            }}
          />
          <div className="flex items-center gap-2">
            <Tooltip title={sortLabel} trigger={["hover", "focus"]}>
              <GreenhouseButton
                variant="secondary"
                aria-label={sortLabel}
                icon={
                  descending ? (
                    <SortDescendingOutlined />
                  ) : (
                    <SortAscendingOutlined />
                  )
                }
                disabled={busy}
                onClick={() => {
                  setDescending((value) => !value);
                  setPage(1);
                }}
              />
            </Tooltip>
            <Tooltip title="تازه‌سازی فهرست" trigger={["hover", "focus"]}>
              <GreenhouseButton
                variant="secondary"
                aria-label="تازه‌سازی فهرست"
                icon={<ReloadOutlined />}
                disabled={loading || busy}
                onClick={() => {
                  if (changed && dirty) setConfirmReset(true);
                  else if (changed) reset();
                  else setRevision((n) => n + 1);
                }}
              />
            </Tooltip>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <GreenhouseButton
            text="انتخاب همه"
            aria-label="انتخاب همهٔ نتایج فیلتر و جست‌وجوی فعلی"
            variant="soft"
            disabled={
              !initial || !fresh || loading || busy || !snapshot?.rows.length
            }
            onClick={() => void selectAll()}
          />
          <GreenhouseButton
            text="حذف همه"
            aria-label="حذف همهٔ انتخاب‌ها"
            variant="secondary"
            disabled={!selected.length || busy}
            onClick={() => updateSelection([])}
          />

          <p
            className="ms-auto inline-flex items-center whitespace-nowrap rounded-lg border border-emerald-200/70 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800 tabular-nums dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-200"
            aria-live="polite"
          >
            {format(selected.length)} انتخاب‌شده
          </p>
        </div>
        {changed && (
          <p
            role="alert"
            className="text-sm text-amber-700 dark:text-amber-300"
          >
            تخصیص‌های سفارش تغییر کرده‌اند. قبل از ثبت، فهرست را تازه کنید.
          </p>
        )}
        {conflicts.length > 0 && (
          <p
            role="alert"
            className="text-sm text-amber-700 dark:text-amber-300"
          >
            {format(conflicts.length)} تگ انتخاب‌شده دیگر قابل تخصیص نیست.
            <GreenhouseButton
              text="برداشتن تگ‌های متعارض"
              variant="secondary"
              disabled={busy}
              onClick={() =>
                updateSelection(
                  selected.filter((id) => !conflicts.includes(id)),
                )
              }
            />
          </p>
        )}
        <div className="min-h-16 p-1" aria-busy={loading || !fresh}>
          {loading || (!fresh && !error) ? (
            <div className="py-4 text-center">
              <Spin aria-label="در حال دریافت تگ‌ها" />
            </div>
          ) : snapshot?.rows.length ? (
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {snapshot.rows.map((row) => (
                <li
                  key={row.id}
                  className="record-detail-section min-w-0 rounded-xl border p-3"
                >
                  <Checkbox
                    checked={picked.has(row.id)}
                    disabled={busy || (!row.selectable && !picked.has(row.id))}
                    onChange={(event) => {
                      if (!event.target.checked)
                        updateSelection(selected.filter((id) => id !== row.id));
                      else if (selected.length < maxOrderTags)
                        updateSelection([...selected, row.id]);
                      else setError("حداکثر ۵۰۰ تگ می‌توانید انتخاب کنید.");
                    }}
                  >
                    <bdi
                      dir="ltr"
                      className="font-mono text-sm font-bold [overflow-wrap:anywhere]"
                    >
                      {row.code || "بدون کد"}
                    </bdi>
                  </Checkbox>
                  <p className="record-detail-label mt-1 text-xs break-words">
                    {row.kind || "نوع ثبت نشده"}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-y-1">
                    <Tag
                      className="rounded-full! px-2.5! font-medium"
                      color={
                        row.status === "فعال"
                          ? "success"
                          : row.status === "غیرفعال"
                            ? "error"
                            : "default"
                      }
                    >
                      {row.status || "وضعیت ثبت نشده"}
                    </Tag>
                    <Tag
                      className="rounded-full! px-2.5! font-medium"
                      color={
                        row.state === "conflict"
                          ? "warning"
                          : row.state === "free"
                            ? "success"
                            : "error"
                      }
                    >
                      {stateLabels[row.state]}
                      {row.orderCode && <bdi> ({row.orderCode})</bdi>}
                    </Tag>
                    {row.number === null && (
                      <Tag color="warning">EPC نامعتبر برای تخصیص</Tag>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            !error && (
              <p className="py-4 text-center text-sm">
                تگی در این فیلتر پیدا نشد.
              </p>
            )
          )}
        </div>
        {(page > 1 || snapshot?.hasMore) && (
          <nav
            aria-label="صفحه‌بندی تگ‌ها"
            className="flex items-center justify-center gap-2"
          >
            <GreenhouseButton
              text="قبلی"
              variant="secondary"
              disabled={loading || busy || page === 1}
              onClick={() => setPage(page - 1)}
            />
            <span className="text-sm">صفحهٔ {format(page)}</span>
            <GreenhouseButton
              text="بعدی"
              variant="secondary"
              disabled={loading || busy || !fresh || !snapshot?.hasMore}
              onClick={() => setPage(page + 1)}
            />
          </nav>
        )}
        {confirmReset && (
          <div
            role="alert"
            className="record-detail-section flex flex-wrap items-center gap-2 rounded-xl border p-3"
          >
            <span className="flex-1 text-sm">
              تغییرات ذخیره‌نشده کنار گذاشته شوند؟
            </span>
            <GreenhouseButton
              text="ادامهٔ ویرایش"
              variant="secondary"
              onClick={() => setConfirmReset(false)}
            />
            <GreenhouseButton
              text="کنار گذاشتن"
              variant="danger"
              onClick={reset}
            />
          </div>
        )}
      </Form>
    </FormModal>
  );
}
