"use client";
import { useEffect, useState } from "react";
import { Badge } from "antd";
import GreenhouseButton from "@/shared/components/GreenhouseButton";
import { ScanOutlined, StopOutlined } from "@ant-design/icons";
import FormModal from "@/shared/components/FormModal";
import {
  Form,
  FormActions,
  FormGrid,
  FormItem,
  Input,
  Select,
  FieldFeedback,
} from "@/shared/components/FormControls";
import useSavedForm from "@/shared/forms/useSavedForm";
import { tagExists, registerTag, updateTag } from "../actions";
import { statuses, types, type TagRow } from "../domain/tag";
import { useReader } from "./useReader";
const options = (values: readonly string[]) =>
  values.map((value) => ({ value, label: value }));
export default function AddTag({
  stations,
  record,
  close,
  refresh,
}: {
  stations: string[];
  record?: TagRow;
  close: () => void;
  refresh: () => Promise<void>;
}) {
  const [station, choose] = useState(stations[0] || "");
  const [kind, setKind] = useState<string>(record?.kind ?? types[0]),
    [status, setStatus] = useState<string>(record?.status ?? statuses[0]);
  const [code, setCode] = useState(record?.code ?? ""),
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
        void tagExists(epc, record?.ID)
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
  }, [code, receipt, record?.ID]);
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
      const input = { code, kind, status, receipt };
      const result = record
        ? await updateTag(record.ID, input)
        : await registerTag(input);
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
      description="کد تگ را دستی وارد کنید یا با دستگاه بخوانید."
      heading={record ? "ویرایش تگ RFID" : "افزودن تگ RFID"}
      savedForm={saved}
      onClose={close}
      busy={busy}
    >
      <Form
        layout="vertical"
        requiredMark={false}
        onFinish={save}
        actions={
          <FormActions
            editing={!!record}
            loading={busy}
            onCancel={close}
            submitDisabled={repeated || scanning || !code.trim()}
            message={
              error && !repeated ? { status: "error", message: error } : null
            }
          />
        }
      >
        <FormGrid title="دستگاه خوانشگر">
          <div className="record-form-wide space-y-3">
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
            <GreenhouseButton
              fullWidth
              variant={scanning ? "danger" : "primary"}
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
            </GreenhouseButton>
            <FieldFeedback message={issue} />
          </div>
        </FormGrid>
        <FormGrid title="مشخصات تگ">
          <FormItem
            className="record-form-wide"
            label="کد تگ"
            htmlFor="rfid-code"
            validateStatus={repeated ? "error" : undefined}
            help={
              repeated ? (
                <FieldFeedback message="این تگ قبلاً ثبت شده است. تگ دیگری بخوانید." />
              ) : undefined
            }
          >
            <Input
              dir="ltr"
              id="rfid-code"
              className="font-mono"
              placeholder="EPC"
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
          </FormItem>
          <FormItem label="نوع تگ" htmlFor="rfid-kind">
            <Select
              id="rfid-kind"
              className="w-full"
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
          </FormItem>
          <FormItem label="وضعیت" htmlFor="rfid-status">
            <Select
              id="rfid-status"
              className="w-full"
              disabled={locked}
              options={options(statuses)}
              value={status}
              onChange={setStatus}
            />
          </FormItem>
          {kind !== types[0] && (
            <p className="record-form-wide">
              برای این نوع، کد را دستی وارد کنید.
            </p>
          )}
        </FormGrid>
      </Form>
    </FormModal>
  );
}
