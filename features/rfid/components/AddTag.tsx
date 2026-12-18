"use client";
import { useEffect, useState } from "react";
import { Badge, Button, Input, Select } from "antd";
import { ScanOutlined, StopOutlined } from "@ant-design/icons";
import FormModal from "@/shared/components/FormModal";
import { FormActions } from "@/shared/components/FormControls";
import useSavedForm from "@/shared/forms/useSavedForm";
import { tagExists, registerTag } from "../actions";
import { statuses, types } from "../domain/tag";
import { useReader } from "./useReader";
const options = (values: readonly string[]) =>
  values.map((value) => ({ value, label: value }));
export default function AddTag({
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
  const [duplicate, setDuplicate] = useState("");
  useEffect(() => {
    let current = true;
    const epc = code.trim().toUpperCase();
    if (!/^(?:[A-F0-9]{2}){1,50}$/.test(epc)) return;
    const timer = setTimeout(
      () => {
        void tagExists(epc)
          .then((found) => {
            if (current) setDuplicate(found ? epc : "");
          })
          .catch(() => {
            if (current) setDuplicate("");
          });
      },
      receipt ? 0 : 350,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [code, receipt]);
  const repeated = !!duplicate && duplicate === code.trim().toUpperCase();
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
    if (locked || repeated || !code.trim()) return;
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
        {repeated && (
          <p role="alert">این تگ قبلاً ثبت شده است. تگ دیگری بخوانید.</p>
        )}
        {error && !repeated && (
          <p role="alert" className="text-red-600">
            {error}
          </p>
        )}
        <FormActions
          loading={busy}
          onCancel={close}
          submitDisabled={repeated || scanning || !code.trim()}
        />
      </form>
    </FormModal>
  );
}
