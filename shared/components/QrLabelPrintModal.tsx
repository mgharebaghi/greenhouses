"use client";

import { CloseOutlined, DownloadOutlined } from "@ant-design/icons";
import { useRef } from "react";
import { publicOrderUrl } from "@/shared/config/public-urls";
import GreenhouseButton from "./GreenhouseButton";
import QRCodeCanvas from "./QRCodeCanvas";
import QrLabelControls from "./QrLabelControls";
import Modal from "./ResponsiveModal";

interface Props {
  open: boolean;
  onClose: () => void;
  afterClose?: () => void;
  title: string;
  qrLabel: string;
  orderId: number;
  orderCode: string | null | undefined;
  customerName?: string | null;
  personCode?: string;
  summaryFields?: readonly {
    label: string;
    value: string | null | undefined;
  }[];
  tablet?: boolean;
  downloadFilename?: string;
}

export default function QrLabelPrintModal({
  open,
  onClose,
  afterClose,
  title,
  qrLabel,
  orderId,
  orderCode,
  customerName,
  personCode,
  summaryFields = [],
  tablet,
  downloadFilename,
}: Props) {
  const previewRef = useRef<HTMLDivElement>(null);

  function downloadQR() {
    const canvas = previewRef.current?.querySelector("canvas");
    if (!canvas || !downloadFilename) return;
    const link = document.createElement("a");
    link.href = canvas.toDataURL("image/png");
    link.download = downloadFilename;
    link.click();
  }

  return (
    <Modal
      open={open}
      onCancel={onClose}
      afterClose={afterClose}
      destroyOnHidden
      footer={null}
      closeIcon={
        <CloseOutlined className="text-slate-400 transition-colors hover:text-red-500" />
      }
      width={500}
      centered
      className="qr-modal font-iransans"
      styles={{
        content: { borderRadius: "24px", padding: "0", overflow: "hidden" },
      }}
    >
      <div className="flex min-w-0 flex-col items-center gap-3 bg-white p-3 sm:p-5">
        <h3 className="mt-1 text-center text-lg font-extrabold text-slate-800">
          {title}
        </h3>
        <div className="flex w-full min-w-0 items-center gap-2.5 rounded-2xl border border-emerald-100 bg-emerald-50/40 p-2.5 sm:gap-4">
          <div
            ref={previewRef}
            role="img"
            aria-label={qrLabel}
            className="shrink-0 rounded-xl bg-white p-1"
          >
            <QRCodeCanvas
              value={publicOrderUrl(orderId)}
              size={200}
              margin={4}
              className="block h-auto! w-20! sm:w-24!"
            />
          </div>
          <div className="min-w-0 flex-1">
            <dl className="grid grid-cols-2 gap-x-2 gap-y-1.5 text-xs">
              <div
                className={
                  personCode === undefined && !summaryFields.length
                    ? "col-span-2 min-w-0"
                    : "min-w-0"
                }
              >
                <dt className="text-slate-600">شماره سفارش</dt>
                <dd className="font-mono font-semibold text-slate-800 [overflow-wrap:anywhere]">
                  <bdi dir="ltr">{orderCode || "—"}</bdi>
                  {customerName && (
                    <bdi className="block font-sans font-normal text-(--ui-muted-text)">
                      {customerName}
                    </bdi>
                  )}
                </dd>
              </div>
              {personCode !== undefined && (
                <div className="min-w-0">
                  <dt className="text-slate-600">کد پیوندزن</dt>
                  <dd className="font-mono font-semibold text-slate-800 [overflow-wrap:anywhere]">
                    <bdi dir="ltr">{personCode || "—"}</bdi>
                  </dd>
                </div>
              )}
              {summaryFields.map(({ label, value }) => (
                <div key={label} className="min-w-0">
                  <dt className="text-slate-600">{label}</dt>
                  <dd className="font-semibold text-slate-800 [overflow-wrap:anywhere]">
                    <bdi>{value || "—"}</bdi>
                  </dd>
                </div>
              ))}
            </dl>
            {downloadFilename && (
              <div className="mt-1">
                <GreenhouseButton
                  onClick={downloadQR}
                  text="دانلود QR"
                  aria-label="دانلود تصویر QR"
                  variant="ghost"
                  icon={<DownloadOutlined />}
                />
              </div>
            )}
          </div>
        </div>
        <QrLabelControls
          key={`${orderId}:${personCode ?? ""}`}
          orderId={orderId}
          orderCode={orderCode ?? undefined}
          personCode={personCode}
          tablet={tablet}
        />
      </div>
    </Modal>
  );
}
