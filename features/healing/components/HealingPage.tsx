"use client";
import { useCallback, useRef, useState } from "react";
import { Col, Row as GridRow, message } from "antd";
import { MedicineBoxOutlined } from "@ant-design/icons";
import DeleteModal from "@/shared/components/DeleteModal";
import { download, generateCsv, mkConfig } from "export-to-csv";

import DataLoadError from "@/shared/components/DataLoadError";
import DetailModal, { InfoCard } from "@/shared/components/DetailModal";
import InsertionRow from "@/shared/components/InsertionRow";
import Table, { detailsColumn, type Column } from "@/shared/components/Table";
import TableActions from "@/shared/components/TableActions";
import TablePanel from "@/shared/components/TablePanel";
import { formatPersianDate } from "@/shared/dates/calendar";
import useModalSelection from "@/shared/hooks/useModalSelection";
import { getProductionOrderOptions } from "@/features/orders/actions";
import type { ProductionOrderOption } from "@/features/orders/types/options";
import { deleteHealing, listHealing, listHealingRooms } from "../actions";
import { statusLabels, type History, type Status } from "../domain/operation";
import HealingFormModal from "./HealingFormModal";
import HealingStatus from "./HealingStatus";
import { initialQuery, useHealingPage } from "./useHealingPage";

type Row = History & {
  order: string | null;
  number: number | null;
  code: string | null;
  room: string | null;
  state: Status;
};
const fields = [
  ["order", "کد سفارش"],
  ["number", "شماره سینی"],
  ["code", "کد RFID"],
  ["room", "اتاق ریکاوری"],
  ["input", "تاریخ ورود"],
  ["output", "تاریخ خروج"],
  ["state", "وضعیت"],
] as const;

function display(key: (typeof fields)[number][0], row: Row) {
  if (key === "code" || key === "order")
    return (
      <bdi dir="ltr" className="font-mono">
        {row[key] ?? "—"}
      </bdi>
    );
  if (key === "input" || key === "output") return formatPersianDate(row[key]);
  if (key === "state") return <HealingStatus status={row.state} />;
  return row[key] ?? "—";
}

const columns: Column<Row>[] = fields.map(([key, title]) => ({
  key,
  title,
  dataIndex: key,
  sortable: key !== "state",
  render: (_, row) => display(key, row),
}));

export default function HealingPage({
  roomResult,
  initial,
}: {
  initial: Awaited<ReturnType<typeof listHealing>>;
  roomResult: Awaited<ReturnType<typeof listHealingRooms>>;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [roomData, setRoomData] = useState(roomResult);
  const form = useModalSelection<{ row: Row | null }>();
  const [orders, setOrders] = useState<ProductionOrderOption[]>([]);
  const [formError, setFormError] = useState("");
  const deletion = useModalSelection<Row>();
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const detail = useModalSelection<Row>();
  const [optionsError, setOptionsError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const requestId = useRef(0);
  const load = useCallback(
    () => listHealing({ ...query, roomId: null, status: null }),
    [query],
  );
  const page = useHealingPage<Row>(load, query.search, initial);
  const [exporting, setExporting] = useState(false);
  const orderCache = useRef<{
    expires: number;
    rows: ProductionOrderOption[];
  } | null>(null);
  async function exportResults() {
    if (exporting || page.loading) return;
    if (page.error || !page.total) {
      setOptionsError("داده‌ای برای خروجی وجود ندارد.");
      return;
    }
    setExporting(true);
    setOptionsError(null);
    try {
      const rows: Row[] = [];
      if (query.page === 1 && page.rows.length === page.total)
        rows.push(...page.rows);
      else
        for (let i = 1; rows.length < page.total; i++) {
          const result = await listHealing({
            ...query,
            status: null,
            roomId: null,
            page: i,
            pageSize: 100,
          });
          if (
            result.status === "error" ||
            !result.rows.length ||
            result.total !== page.total
          )
            throw new Error();
          rows.push(...result.rows);
        }
      if (new Set(rows.map((row) => row.id)).size !== page.total)
        throw new Error();
      const config = mkConfig({
        filename: "healing",
        columnHeaders: fields.map(([key, displayLabel]) => ({
          key,
          displayLabel,
        })),
      });
      const safe = (v: string | null) =>
        v && /^\s*[=+@-]/.test(v) ? "'" + v : (v ?? "");
      download(config)(
        generateCsv(config)(
          rows.map((r) => ({
            order: safe(r.order),
            number: r.number ?? "",
            code: safe(r.code),
            room: safe(r.room),
            input: formatPersianDate(r.input, { fallback: "" }),
            output: formatPersianDate(r.output, { fallback: "" }),
            state: statusLabels[r.state],
          })),
        ),
      );
    } catch {
      setOptionsError(
        "دانلود انجام نشد. فهرست را تازه کنید و دوباره تلاش کنید.",
      );
    } finally {
      setExporting(false);
    }
  }
  async function loadOrders() {
    if (orderCache.current && orderCache.current.expires > Date.now())
      return orderCache.current.rows;
    const rows = await getProductionOrderOptions();
    orderCache.current = { expires: Date.now() + 60000, rows };
    return rows;
  }
  const roomOptions = roomData.status === "ok" ? roomData.rows : [];

  async function open(row: Row | null) {
    if (form.value) return;
    const request = ++requestId.current;
    setOptionsError(null);
    setFormError("");
    setOrders([]);
    form.show({ row });
    setOpening(true);
    try {
      const [rooms, choices] = await Promise.all([
        roomData.status === "ok" && roomData.rows.length
          ? roomData
          : listHealingRooms(),
        row ? [] : loadOrders(),
      ]);
      if (request !== requestId.current) return;
      setRoomData(rooms);
      if (rooms.status === "error") setFormError(rooms.message);
      setOrders(choices);
    } catch {
      if (request === requestId.current)
        setFormError(
          "دریافت اطلاعات فرم انجام نشد. فرم را ببندید و دوباره باز کنید.",
        );
    } finally {
      if (request === requestId.current) setOpening(false);
    }
  }

  async function remove(id: number) {
    const row = deletion.value;
    if (!row || row.id !== id || deleting) return;
    setDeleting(true);
    setDeleteError("");
    try {
      const result = await deleteHealing({
        id,
        expected: { roomId: row.roomId, input: row.input, output: row.output },
      });
      if (result.status === "error") {
        setDeleteError(result.message);
        return;
      }
      deletion.close();
      void message.success(result.message);
      if (query.page > 1 && page.rows.length === 1)
        setQuery((old) => ({ ...old, page: old.page - 1 }));
      else await page.refresh();
    } catch {
      setDeleteError("حذف سابقه انجام نشد. دوباره تلاش کنید.");
    } finally {
      setDeleting(false);
    }
  }

  const actions: Column<Row> = {
    title: "عملیات",
    key: "actions",
    render: (_, row) => (
      <TableActions
        onEdit={() => void open(row)}
        onDelete={() => deletion.show(row)}
      />
    ),
  };
  const detailRow = detail.value;
  return (
    <div className="dashboard-page">
      <GridRow gutter={[16, 16]}>
        <Col span={24}>
          <InsertionRow
            total={page.total}
            text={
              query.search.trim() ? "نتایج جست‌وجو" : "سوابق گیرایی و سازگاری"
            }
            csvOnclick={() => void exportResults()}
            insertLabel="ثبت ورود و خروج سینی"
            insertOnclick={() => void open(null)}
            msg={exporting ? "در حال آماده‌سازی خروجی…" : undefined}
          />
          <TablePanel>
            {roomData.status === "error" && (
              <DataLoadError
                message={roomData.message}
                onRetry={() => void listHealingRooms().then(setRoomData)}
              />
            )}
            {optionsError && (
              <p
                role="alert"
                className="mb-2 text-sm text-rose-700 dark:text-rose-300"
              >
                {optionsError}
              </p>
            )}
            {page.error && (
              <DataLoadError
                message={page.error}
                onRetry={() => void page.refresh()}
              />
            )}
            <Table<Row>
              columns={[detailsColumn<Row>(detail.show), ...columns, actions]}
              dataSource={page.error ? [] : page.rows}
              rowKey="id"
              loading={page.loading}
              pagination={{ current: query.page, pageSize: query.pageSize }}
              remote={{
                total: page.total,
                emptyMessage: "هنوز ورود سینی به اتاق ریکاوری ثبت نشده است.",
                onChange: setQuery,
                maxLength: 100,
              }}
            />
          </TablePanel>
        </Col>
      </GridRow>
      {deletion.value && (
        <DeleteModal
          open={deletion.open}
          id={deletion.value.id}
          name={`سابقهٔ سینی ${deletion.value.number ?? "—"} از سفارش ${deletion.value.order ?? "—"}`}
          description="فقط این سابقهٔ گیرایی و سازگاری حذف می‌شود. سفارش و تخصیص تگ RFID باقی می‌مانند."
          onClose={() => {
            if (!deleting) deletion.close();
          }}
          afterClose={deletion.afterClose}
          onDelete={remove}
          deleteLoading={deleting}
          msg={deleteError}
          setMsg={setDeleteError}
        />
      )}
      {detailRow && (
        <DetailModal
          open={detail.open}
          onClose={detail.close}
          afterClose={detail.afterClose}
          title="جزئیات گیرایی و سازگاری"
          icon={<MedicineBoxOutlined />}
        >
          <InfoCard
            title="مشخصات سابقهٔ سینی"
            icon={<MedicineBoxOutlined />}
            items={fields.map(([key, label]) => ({
              label,
              value: display(key, detailRow),
            }))}
          />
        </DetailModal>
      )}
      {form.value && (
        <HealingFormModal
          open={form.open}
          row={form.value.row}
          rooms={roomOptions}
          orders={orders}
          loadingOptions={opening}
          optionsError={formError}
          refresh={page.refresh}
          onClose={() => {
            requestId.current++;
            form.close();
          }}
          afterClose={form.afterClose}
        />
      )}
    </div>
  );
}
