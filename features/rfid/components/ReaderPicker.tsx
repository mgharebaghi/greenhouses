"use client";

import { useState } from "react";
import { Badge } from "antd";
import { AimOutlined, SafetyCertificateOutlined } from "@ant-design/icons";
import { z } from "zod";
import ResponsiveModal from "@/shared/components/ResponsiveModal";
import FormModalHeader from "@/shared/components/FormModalHeader";
import GreenhouseButton from "@/shared/components/GreenhouseButton";
import { FieldFeedback } from "@/shared/components/FormControls";
import { stationDirectoryTicket } from "../actions";
import { useGateway } from "./useGateway";
import {
  readerLabels,
  readerReady,
  type ReaderSelection,
} from "../domain/reader";

const deviceSchema = z.object({
  station: z.string().regex(/^[A-Za-z0-9_-]{1,48}$/),
  name: z.string().min(1).max(80),
  ready: z.boolean(),
  hidReady: z.boolean().default(false),
  busy: z.boolean(),
  paired: z.boolean(),
});
const directoryMessage = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("directory-state"),
    devices: z.array(deviceSchema).max(256),
  }),
  z.object({
    type: z.literal("pair-result"),
    station: z.string(),
    ok: z.boolean(),
  }),
]);
type Reader = z.infer<typeof deviceSchema>;

export default function ReaderPicker({
  close,
  select,
}: {
  close: () => void;
  select: (device: ReaderSelection) => void;
}) {
  const [devices, setDevices] = useState<Reader[]>([]);
  const [pairing, setPairing] = useState<string | null>(null);
  const [issue, setIssue] = useState("");
  const { connected, offline, send } = useGateway(
    stationDirectoryTicket,
    "directory",
    (raw) => {
      const parsed = directoryMessage.safeParse(raw);
      if (!parsed.success) return;
      const message = parsed.data;
      if (message.type === "directory-state") setDevices(message.devices);
      else if (message.station === pairing) {
        setPairing(null);
        if (!message.ok)
          setIssue("تأیید انجام نشد یا مهلت آن تمام شد. دوباره تلاش کنید.");
        else setIssue("");
      }
    },
    () => {
      setDevices([]);
      setPairing(null);
    },
  );

  return (
    <ResponsiveModal
      open
      centered
      width={640}
      footer={null}
      closable={false}
      onCancel={close}
      title={null}
      aria-label="انتخاب دستگاه RFID"
      styles={{ content: { padding: 0, borderRadius: 16, overflow: "hidden" } }}
    >
      <FormModalHeader
        heading="انتخاب دستگاه RFID"
        description="دستگاه متصل را برای شروع خواندن انتخاب کنید."
        onClose={close}
      />
      <div className="space-y-3 p-4 sm:p-5">
        <p className="text-sm text-slate-600 dark:text-slate-300" role="status">
          {pairing
            ? "منتظر تأیید روی همان کامپیوتر ویندوزی…"
            : offline
              ? "ارتباط با درگاه برقرار نیست. در حال تلاش مجدد…"
              : !connected
                ? "در حال دریافت دستگاه‌ها…"
                : !devices.length
                  ? "دستگاه متصلی پیدا نشد. وضعیت سرویس ویندوز را بررسی کنید."
                  : "دستگاه تازه فقط یک‌بار روی ویندوز تأیید می‌شود."}
        </p>
        <FieldFeedback message={issue} />
        <ul className="grid max-h-[50dvh] gap-2 overflow-y-auto sm:grid-cols-2">
          {devices.map((device) => (
            <li
              key={device.station}
              className="flex min-w-0 flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800"
            >
              <bdi className="break-words font-semibold">{device.name}</bdi>
              <bdi
                dir="ltr"
                className="break-all font-mono text-xs text-slate-500 dark:text-slate-400"
              >
                {device.station}
              </bdi>
              <Badge
                status={
                  device.busy
                    ? "processing"
                    : device.ready || device.hidReady
                      ? "success"
                      : "default"
                }
                text={
                  device.busy
                    ? "مشغول"
                    : device.ready || device.hidReady
                      ? "آماده"
                      : "خوانشگر پیدا نشد"
                }
              />
              {device.paired ? (
                <div className="flex flex-wrap gap-2">
                  {(["sdk", "hid"] as const)
                    .filter((mode) => readerReady(device, mode))
                    .map((mode) => (
                      <GreenhouseButton
                        key={mode}
                        variant="primary"
                        icon={<AimOutlined />}
                        disabled={!connected || !!pairing || device.busy}
                        onClick={() =>
                          select({
                            station: device.station,
                            name: device.name,
                            mode,
                          })
                        }
                      >
                        {readerLabels[mode]}
                      </GreenhouseButton>
                    ))}
                </div>
              ) : (
                <GreenhouseButton
                  variant="secondary"
                  icon={<SafetyCertificateOutlined />}
                  disabled={!connected || !!pairing || device.busy}
                  onClick={() => {
                    setIssue("");
                    if (send({ type: "pair", station: device.station }))
                      setPairing(device.station);
                    else setIssue("اتصال به درگاه برقرار نیست.");
                  }}
                >
                  درخواست تأیید روی ویندوز
                </GreenhouseButton>
              )}
            </li>
          ))}
        </ul>
      </div>
    </ResponsiveModal>
  );
}
