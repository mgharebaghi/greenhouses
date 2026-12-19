"use client";

import useModalSelection from "@/shared/hooks/useModalSelection";
import { useState, useRef, useEffect } from "react";
import { Row, Col } from "antd";
import { TagsOutlined } from "@ant-design/icons";
import TablePanel from "@/shared/components/TablePanel";
import TableActions from "@/shared/components/TableActions";
import DeleteModal from "@/shared/components/DeleteModal";
import { ActionFailure, runDeletion } from "@/shared/forms/delete-record";
import ActiveStatus from "@/shared/components/ActiveStatus";
import DetailModal, { InfoCard } from "@/shared/components/DetailModal";
import { formatPersianDate, formatTehranTime } from "@/shared/dates/calendar";
import type { TableQuery } from "@/shared/table/data";
import InsertionRow from "@/shared/components/InsertionRow";
import Table, { detailsColumn, type Column } from "@/shared/components/Table";

import { csvRows } from "@/shared/exports/csv";
import { download, generateCsv, mkConfig } from "export-to-csv";
import { registry, exportTags, deleteTag } from "../actions";
import type { TagRow } from "../domain/tag";
import AddTag from "./AddTag";
const fields = [
  ["code", "کد تگ"],
  ["kind", "نوع تگ"],
  ["status", "وضعیت"],
  ["added", "تاریخ ثبت"],
  ["last", "آخرین اسکن"],
];
const headers = fields.map(([key, displayLabel]) => ({ key, displayLabel }));
function display(key: string, row: TagRow) {
  if (key === "code")
    return (
      <bdi className="font-mono" dir="ltr">
        {row.code || "—"}
      </bdi>
    );
  if (key === "status")
    return row.status === "فعال" || row.status === "غیرفعال" ? (
      <ActiveStatus active={row.status === "فعال"} />
    ) : (
      row.status || "—"
    );
  if (key === "kind") return <bdi>{row.kind || "—"}</bdi>;
  const date = key === "added" ? row.added : row.last;
  return date
    ? formatPersianDate(date, { kind: "timestamp" }) +
        " " +
        formatTehranTime(Date.parse(date))
    : "—";
}
const columns: Column<TagRow>[] = fields.map(([key, title]) => ({
  key,
  title,
  dataIndex: key,
  render: (_, row) => display(key, row),
}));
type Data = Awaited<ReturnType<typeof registry>>;
export default function Registry(initial: Data) {
  const [data, setData] = useState(initial),
    [loading, setLoading] = useState(false),
    [error, setError] = useState(""),
    [exporting, setExporting] = useState(false);
  const form = useModalSelection<{ record?: TagRow }>();
  const deleting = useModalSelection<TagRow>();
  const detail = useModalSelection<TagRow>();
  const detailRecord = detail.value;
  const query = useRef<TableQuery>({
    page: initial.page,
    pageSize: initial.pageSize,
    search: "",
    sortField: null,
    sortOrder: null,
  });
  const generation = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  async function load(id: number, q: TableQuery) {
    try {
      const next = await registry(
        q.page,
        q.search,
        q.pageSize,
        q.sortField,
        q.sortOrder,
      );
      if (id === generation.current) {
        query.current = { ...q, page: next.page };
        setData(next);
      }
    } catch (e) {
      if (id === generation.current)
        setError("دریافت فهرست ناموفق بود. دوباره تلاش کنید.");
      throw e;
    } finally {
      if (id === generation.current) setLoading(false);
    }
  }
  function changeQuery(q: TableQuery) {
    const searchChanged = q.search !== query.current.search;
    query.current = q;
    clearTimeout(timer.current);
    const id = ++generation.current;
    setLoading(true);
    setError("");
    timer.current = setTimeout(
      () => void load(id, q).catch(() => {}),
      searchChanged && q.search.trim() ? 300 : 0,
    );
  }
  async function refresh() {
    clearTimeout(timer.current);
    setLoading(true);
    setError("");
    await load(++generation.current, query.current);
  }
  async function confirmDelete(id: number) {
    await runDeletion(
      async () => {
        const result = await deleteTag(id);
        if (result.status === "error") throw new ActionFailure(result.message);
        deleting.close();
        await refresh().catch(() => {});
      },
      () => {},
    );
  }
  const actions: Column<TagRow> = {
    key: "actions",
    title: "عملیات",
    render: (_, row) => (
      <TableActions
        onEdit={() => form.show({ record: row })}
        onDelete={() => deleting.show(row)}
      />
    ),
  };
  async function csv() {
    if (exporting) return;
    setExporting(true);
    setError("");
    try {
      const all: TagRow[] = [];
      for (;;) {
        const batch = await exportTags(all.at(-1)?.ID);
        all.push(...batch);
        if (batch.length < 1000) break;
      }
      const config = mkConfig({
        filename: "rfid-tags",
        columnHeaders: headers,
        useKeysAsHeaders: false,
      });
      download(config)(generateCsv(config)(csvRows(all, headers)));
    } catch {
      setError("دریافت خروجی ممکن نشد.");
    } finally {
      setExporting(false);
    }
  }
  return (
    <div className="dashboard-page">
      <Row gutter={[16, 16]}>
        <Col span={24}>
          <InsertionRow
            total={data.total}
            text="تگ RFID"
            insertOnclick={() => form.show({})}
            csvOnclick={() => void csv()}
            msg={exporting ? "در حال دریافت همه تگ‌ها…" : undefined}
          />
          {error && <p role="alert">{error}</p>}
          <TablePanel>
            <Table
              columns={[
                detailsColumn<TagRow>(detail.show),
                ...columns,
                actions,
              ]}
              dataSource={data.rows}
              rowKey="ID"
              loading={loading}
              pagination={{ current: data.page, pageSize: data.pageSize }}
              remote={{
                total: data.total,
                onChange: changeQuery,
                searchLabel: "جست‌وجوی کد، نوع یا وضعیت تگ",
                maxLength: 100,
              }}
            />
          </TablePanel>
        </Col>
      </Row>
      {detailRecord && (
        <DetailModal
          open={detail.open}
          afterClose={detail.afterClose}
          title="جزئیات تگ RFID"
          icon={<TagsOutlined />}
          onClose={detail.close}
        >
          <InfoCard
            title="مشخصات تگ"
            icon={<TagsOutlined />}
            items={fields.map(([key, label]) => ({
              label,
              value: display(key, detailRecord),
              span: key === "code",
            }))}
          />
        </DetailModal>
      )}
      {deleting.value && (
        <DeleteModal
          open={deleting.open}
          afterClose={deleting.afterClose}
          id={deleting.value.ID}
          name={deleting.value.code || "تگ RFID"}
          description="با تأیید، این تگ از فهرست حذف می‌شود."
          onClose={deleting.close}
          onDelete={confirmDelete}
        />
      )}
      {form.value && (
        <AddTag
          open={form.open}
          afterClose={form.afterClose}
          record={form.value.record}
          close={form.close}
          refresh={refresh}
        />
      )}
    </div>
  );
}
