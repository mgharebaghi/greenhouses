"use client";
import { useState } from "react";
import { Badge, Button, Input, Select, Tag } from "antd";
import { ScanOutlined, StopOutlined } from "@ant-design/icons";
import InsertionRow from "@/shared/components/InsertionRow";
import Table, { type Column } from "@/shared/components/Table";
import FormModal from "@/shared/components/FormModal";
import { FormActions } from "@/shared/components/FormControls";
import useSavedForm from "@/shared/forms/useSavedForm";
import { csvRows } from "@/shared/exports/csv";
import { download, generateCsv, mkConfig } from "export-to-csv";
import { registry, registerTag } from "../actions";
import { statuses, types, type TagRow } from "../domain/tag";
import { useReader } from "./useReader";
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
const options = (values: readonly string[]) =>
  values.map((value) => ({ value, label: value }));
function AddTag({
  stations,
  close,
  refresh,
}: {
  stations: string[];
  close: () => void;
  refresh: () => Promise<void>;
}) {
  const [station, choose] = useState(stations[0] || "");
  const [kind, setKind] = useState<string>(types[0]),
    [status, setStatus] = useState<string>(statuses[0]);
  const [code, setCode] = useState(""),
    [receipt, setReceipt] = useState<string>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const saved = useSavedForm();
  const { state, issue, scanning, toggle } = useReader(
    station,
    (epc, proof) => {
      setCode(epc);
      setReceipt(proof);
      setError("");
    },
  );
  const locked = scanning || busy || !!saved.saved;
  async function save() {
    if (locked || !code.trim()) return;
    setBusy(true);
    setError("");
    try {
      const result = await registerTag({ code, kind, status, receipt });
      if (result.status === "error") setError(result.message);
      else await saved.complete(result.message, refresh, close);
    } catch {
      setError("ثبت تأیید نشد. فهرست تگ‌ها را بررسی کنید.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <FormModal
      open
      width={580}
      heading="افزودن تگ RFID"
      savedForm={saved}
      onClose={close}
      busy={busy}
    >
      <form
        className="p-5 space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <section className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:bg-slate-900 dark:border-slate-700 space-y-3">
          <div
            className="flex flex-wrap items-center justify-between gap-2"
            role="status"
          >
            <Badge
              status={
                scanning
                  ? "processing"
                  : state.ready
                    ? "success"
                    : state.online
                      ? "warning"
                      : "default"
              }
              text={
                !station
                  ? "ایستگاه مجاز تعریف نشده"
                  : scanning
                    ? "در حال خواندن…"
                    : state.busy
                      ? "ایستگاه مشغول است"
                      : state.ready
                        ? "دستگاه آماده است"
                        : state.online
                          ? "سرویس متصل است، دستگاه پیدا نشد"
                          : "سرویس آفلاین است"
              }
            />
            {stations.length > 0 && (
              <Select
                aria-label="ایستگاه"
                disabled={locked}
                value={station}
                options={options(stations)}
                onChange={choose}
              />
            )}
          </div>
          {state.detail && (
            <div dir="ltr" className="text-xs text-slate-500">
              {state.detail}
            </div>
          )}
          <Button
            block
            type={scanning ? "default" : "primary"}
            danger={scanning}
            disabled={
              !scanning &&
              (!state.ready ||
                state.busy ||
                busy ||
                !!saved.saved ||
                kind !== types[0])
            }
            icon={scanning ? <StopOutlined /> : <ScanOutlined />}
            onClick={() => {
              setError("");
              toggle();
            }}
          >
            {scanning ? "توقف خواندن" : code ? "خواندن مجدد" : "خواندن تگ"}
          </Button>
          {issue && (
            <div role="alert" className="text-amber-700 dark:text-amber-300">
              {issue}
            </div>
          )}
        </section>
        <label className="block">
          کد تگ
          <Input
            dir="ltr"
            className="mt-2 font-mono"
            maxLength={100}
            autoComplete="off"
            value={code}
            disabled={locked}
            onChange={(e) => {
              setCode(e.target.value.toUpperCase());
              setReceipt(undefined);
              setError("");
            }}
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
          <label>
            نوع تگ
            <Select
              className="w-full mt-2"
              disabled={locked}
              options={options(types)}
              value={kind}
              onChange={(v) => {
                setKind(v);
                if (receipt) {
                  setReceipt(undefined);
                  setCode("");
                }
              }}
            />
          </label>
          <label>
            وضعیت
            <Select
              className="w-full mt-2"
              disabled={locked}
              options={options(statuses)}
              value={status}
              onChange={setStatus}
            />
          </label>
        </div>
        {kind !== types[0] && <p>برای این نوع، کد را دستی وارد کنید.</p>}
        {error && (
          <p role="alert" className="text-red-600">
            {error}
          </p>
        )}
        <FormActions
          loading={busy}
          onCancel={close}
          submitDisabled={scanning || !code.trim()}
        />
      </form>
    </FormModal>
  );
}
export default function Registry({
  rows,
  stations,
}: {
  rows: TagRow[];
  stations: string[];
}) {
  const [data, setData] = useState(rows),
    [open, setOpen] = useState(false);
  return (
    <div className="dashboard-page">
      <div className="w-full">
        <InsertionRow
          data={data}
          text="تگ RFID"
          insertOnclick={() => setOpen(true)}
          csvOnclick={() => {
            const config = mkConfig({
              filename: "rfid-tags",
              columnHeaders: headers,
              useKeysAsHeaders: false,
            });
            download(config)(generateCsv(config)(csvRows(data, headers)));
          }}
        />
        <Table dataSource={data} columns={columns} rowKey="ID" />
      </div>
      {open && (
        <AddTag
          stations={stations}
          close={() => setOpen(false)}
          refresh={async () => setData((await registry()).rows)}
        />
      )}
    </div>
  );
}
