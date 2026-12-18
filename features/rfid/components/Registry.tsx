"use client";
import { useState, useRef } from "react";
import { Input, Tag } from "antd";
import InsertionRow from "@/shared/components/InsertionRow";
import Table, { type Column } from "@/shared/components/Table";
import Pagination from "@/shared/components/Pagination";
import { csvRows } from "@/shared/exports/csv";
import { download, generateCsv, mkConfig } from "export-to-csv";
import { registry, exportTags } from "../actions";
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
const date = new Intl.DateTimeFormat("fa-IR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Tehran",
});
const columns: Column<TagRow>[] = fields.map(([key, title]) => ({
  sortable: false,
  key,
  title,
  dataIndex: key,
  render: (_, row) => {
    if (key === "code")
      return (
        <bdi className="font-mono" dir="ltr">
          {row.code}
        </bdi>
      );
    if (key === "status")
      return (
        <Tag color={row.status === "فعال" ? "green" : "default"}>
          {row.status || "—"}
        </Tag>
      );
    if (key === "kind") return <bdi>{row.kind || "—"}</bdi>;
    const value = key === "last" ? row.last : row.added;
    return value ? date.format(new Date(value)) : "—";
  },
}));
type Data = Awaited<ReturnType<typeof registry>>;
export default function Registry(initial: Data) {
  const [data, setData] = useState(initial),
    [open, setOpen] = useState(false),
    [loading, setLoading] = useState(false),
    [query, setQuery] = useState(""),
    [error, setError] = useState(""),
    [exporting, setExporting] = useState(false);
  const generation = useRef(0),
    filter = useRef("");
  async function load(page: number, text: string) {
    const id = ++generation.current;
    setLoading(true);
    setError("");
    try {
      const next = await registry(page, text);
      if (generation.current === id) {
        filter.current = text;
        setData(next);
      }
    } catch (e) {
      if (generation.current === id)
        setError("دریافت فهرست ناموفق بود. دوباره تلاش کنید.");
      throw e;
    } finally {
      if (generation.current === id) setLoading(false);
    }
  }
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
      <div className="w-full">
        <InsertionRow
          total={data.total}
          text="تگ RFID"
          insertOnclick={() => setOpen(true)}
          csvOnclick={() => void csv()}
          msg={exporting ? "در حال دریافت همه تگ‌ها…" : undefined}
        />
        <div className="p-3">
          <Input.Search
            value={query}
            maxLength={100}
            allowClear
            onChange={(e) => setQuery(e.target.value)}
            placeholder="جست‌وجوی کد، نوع یا وضعیت تگ"
            onSearch={(q) => void load(1, q).catch(() => {})}
            enterButton="جست‌وجو"
          />
        </div>
        {error && <p role="alert">{error}</p>}
        <Table
          hideToolbar
          loading={loading}
          dataSource={data.rows}
          columns={columns}
          rowKey="ID"
          pagination={false}
        />
        <Pagination
          total={data.total}
          pageSize={data.pageSize}
          current={data.page}
          showSizeChanger={false}
          onChange={(page) => void load(page, filter.current).catch(() => {})}
        />
      </div>
      {open && (
        <AddTag
          stations={data.stations}
          close={() => setOpen(false)}
          refresh={async () => {
            setQuery("");
            await load(1, "");
          }}
        />
      )}
    </div>
  );
}
