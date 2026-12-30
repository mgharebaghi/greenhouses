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
import { safeCsvText } from "@/shared/exports/csv";
import { formatPersianDate } from "@/shared/dates/calendar";
import useModalSelection from "@/shared/hooks/useModalSelection";
import { getProductionOrderOptions } from "@/features/orders/actions";
import type { ProductionOrderOption } from "@/features/orders/types/options";
import { listRecoveryRooms, listTechnicians } from "../actions";
import type { PersonChoice } from "@/features/people/types/options";
import { phaseDetails, type TrayPhase } from "../domain/phase";
import type { PhaseListing, PhaseRow as Row, TrayPhaseActions } from "../types";
import { currentPhaseLabel } from "../domain/timeline";
import TrayPhaseFormModal from "./TrayPhaseFormModal";
import TrayPhaseStatus, { TrayCurrentStatus } from "./TrayPhaseStatus";
import { initialQuery, useTrayPhasePage } from "./useTrayPhasePage";

const allFields = [
  ["order", "کد سفارش"],
  ["number", "شماره سینی"],
  ["code", "کد RFID"],
  ["room", "اتاق ریکاوری"],
  ["technician", "تکنسین"],
  ["input", "تاریخ ورود"],
  ["output", "تاریخ خروج"],
  ["state", "وضعیت"],
] as const;

function display(
  key: (typeof allFields)[number][0],
  row: Row,
  phase: TrayPhase,
) {
  if (key === "code" || key === "order")
    return (
      <bdi dir="ltr" className="font-mono">
        {row[key] ?? "—"}
      </bdi>
    );
  if (key === "input" || key === "output") return formatPersianDate(row[key]);
  if (key === "state")
    return (
      <TrayCurrentStatus
        current={row.current}
        status={row.state}
        phase={phase}
      />
    );
  return row[key] ?? "—";
}

export default function TrayPhasePage({
  phase,
  actions: phaseActions,
  roomResult,
  initial,
}: {
  phase: TrayPhase;
  actions: TrayPhaseActions;
  initial: PhaseListing;
  roomResult?: Awaited<ReturnType<typeof listRecoveryRooms>>;
}) {
  const { title, location } = phaseDetails(phase);
  const fields = allFields.filter(
    ([key]) => key !== "room" || phase === "healing",
  );
  const columns: Column<Row>[] = fields.map(([key, title]) => ({
    key,
    title,
    dataIndex: key,
    sortable: key !== "state",
    render: (_, row) => display(key, row, phase),
  }));
  const { list, remove: deleteRecord } = phaseActions;
  const [technicians, setTechnicians] = useState<PersonChoice[]>([]);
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
    () => list({ ...query, roomId: null, status: null }),
    [query, list],
  );
  const page = useTrayPhasePage<Row>(load, query.search, initial);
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
          const result = await list({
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
        filename: phase,
        columnHeaders: fields.map(([key, displayLabel]) => ({
          key,
          displayLabel,
        })),
      });
      download(config)(
        generateCsv(config)(
          rows.map((r) => ({
            order: safeCsvText(r.order),
            number: r.number ?? "",
            code: safeCsvText(r.code),
            ...(phase === "healing" && { room: safeCsvText(r.room) }),
            technician: safeCsvText(r.technician),
            input: formatPersianDate(r.input, { fallback: "" }),
            output: formatPersianDate(r.output, { fallback: "" }),
            state:
              r.state === "invalid"
                ? "سوابق ناسازگار"
                : currentPhaseLabel(r.current),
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
  const roomOptions = roomData?.status === "ok" ? roomData.rows : [];

  async function open(row: Row | null) {
    if (form.value || row?.blockedBy.length) return;
    const request = ++requestId.current;
    setOptionsError(null);
    setFormError("");
    setOrders([]);
    form.show({ row });
    setOpening(true);
    try {
      const [rooms, choices, people] = await Promise.all([
        phase !== "healing" ||
        (roomData?.status === "ok" && roomData.rows.length)
          ? roomData
          : listRecoveryRooms(),
        row ? [] : loadOrders(),
        listTechnicians(),
      ]);
      if (request !== requestId.current) return;
      setRoomData(rooms);
      if (rooms?.status === "error") setFormError(rooms.message);
      else if (people.status === "error") setFormError(people.message);
      else setTechnicians(people.rows);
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
      const result = await deleteRecord({
        id,
        expected: {
          roomId: row.roomId,
          technicianId: row.technicianId,
          input: row.input,
          output: row.output,
        },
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
        disabledEdit={!!row.blockedBy.length}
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
            text={query.search.trim() ? "نتایج جست‌وجو" : `سوابق ${title}`}
            csvOnclick={() => void exportResults()}
            insertLabel="ثبت ورود و خروج سینی"
            insertOnclick={() => void open(null)}
            msg={exporting ? "در حال آماده‌سازی خروجی…" : undefined}
          />
          <TablePanel>
            {roomData?.status === "error" && (
              <DataLoadError
                message={roomData.message}
                onRetry={() => void listRecoveryRooms().then(setRoomData)}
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
                emptyMessage: `هنوز ورود سینی به ${location} ثبت نشده است.`,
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
          description={`سابقهٔ انتخاب‌شدهٔ ${title} حذف می‌شود. سفارش و تخصیص تگ RFID باقی می‌مانند.`}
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
          title={`جزئیات ${title}`}
          icon={<MedicineBoxOutlined />}
        >
          <InfoCard
            title="مشخصات سابقهٔ سینی"
            icon={<MedicineBoxOutlined />}
            items={[
              ...fields.map(([key, label]) => ({
                label: key === "state" ? "وضعیت فعلی سینی" : label,
                value: display(key, detailRow, phase),
              })),
              {
                label: "وضعیت این سابقه",
                value: (
                  <TrayPhaseStatus status={detailRow.state} phase={phase} />
                ),
              },
            ]}
          />
        </DetailModal>
      )}
      {form.value && (
        <TrayPhaseFormModal
          open={form.open}
          row={form.value.row}
          phase={phase}
          actions={phaseActions}
          technicians={technicians}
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
