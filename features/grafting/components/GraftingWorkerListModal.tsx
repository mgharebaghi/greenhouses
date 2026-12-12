"use client";

import {
  PrinterOutlined,
  SearchOutlined,
  TeamOutlined,
} from "@ant-design/icons";
import { Input } from "antd";
import { useState } from "react";
import { matchesPersonOption } from "@/features/people/domain/options";
import { orderCustomerLabel } from "@/shared/components/OrderCustomerIdentity";
import DetailModal from "@/shared/components/DetailModal";
import GreenhouseButton from "@/shared/components/GreenhouseButton";
import type { GraftingOperationWithDetails } from "../types";
import WorkerQRModal, { type WorkerLabelData } from "./WorkerQRModal";

interface Props {
  record: GraftingOperationWithDetails;
  onClose: () => void;
}

export default function GraftingWorkerListModal({ record, onClose }: Props) {
  const [workerLabel, setWorkerLabel] = useState<WorkerLabelData | null>(null);
  const [search, setSearch] = useState("");
  const orderId = record.order?.ID ?? record.OrderID;
  const orderCode = record.order?.OrderCode;
  const total = record.workers.length;
  const workers = record.workers
    .map(({ ID, person }, index) => ({
      id: ID,
      position: index + 1,
      name: [person?.FirstName, person?.LastName].filter(Boolean).join(" "),
      personCode: person?.PersonCode,
      nationalCode: person?.NationalCode,
    }))
    .filter(({ name, personCode, nationalCode }) =>
      matchesPersonOption(
        search,
        [name, personCode, nationalCode].filter(Boolean).join(" "),
      ),
    );

  return (
    <>
      <DetailModal
        open
        onClose={onClose}
        title={
          orderCode || record.orderCustomerName
            ? `پیوندزن‌های سفارش ${orderCustomerLabel(orderCode, record.orderCustomerName)}`
            : "پیوندزن‌های عملیات"
        }
        icon={<TeamOutlined />}
        width={850}
      >
        {total > 0 && (
          <Input
            aria-label="جست‌وجوی پیوندزن"
            placeholder="نام، کد پیوندزن یا کد ملی"
            prefix={<SearchOutlined aria-hidden="true" />}
            allowClear
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        )}
        <p className="record-detail-label text-sm" aria-live="polite">
          {workers.length.toLocaleString("fa-IR")}
          {workers.length !== total &&
            ` از ${total.toLocaleString("fa-IR")}`}{" "}
          پیوندزن
        </p>
        {workers.length ? (
          <ul className="grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2 md:grid-cols-3">
            {workers.map(({ id, position, name, personCode, nationalCode }) => {
              const workerName = name || "نام ثبت نشده";
              return (
                <li
                  key={id}
                  className="record-detail-section flex min-w-0 flex-col gap-3 rounded-xl border p-3"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="grid size-8 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600 dark:bg-slate-700 dark:text-slate-200"
                    >
                      {position.toLocaleString("fa-IR")}
                    </span>
                    <p className="min-w-0 break-words text-sm font-semibold">
                      {workerName}
                    </p>
                  </div>
                  <dl className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 px-2.5 py-2 dark:bg-slate-800/70">
                    <div className="min-w-0">
                      <dt className="record-detail-label text-xs">
                        کد پیوندزن
                      </dt>
                      <dd className="mt-0.5 font-mono text-xs font-medium [overflow-wrap:anywhere]">
                        <bdi dir="ltr">{personCode || "—"}</bdi>
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="record-detail-label text-xs">کد ملی</dt>
                      <dd className="mt-0.5 font-mono text-xs font-medium [overflow-wrap:anywhere]">
                        <bdi dir="ltr">{nationalCode || "—"}</bdi>
                      </dd>
                    </div>
                  </dl>
                  <GreenhouseButton
                    fullWidth
                    text="چاپ QR"
                    aria-label={`چاپ QR پیوندزن ${workerName}`}
                    icon={<PrinterOutlined />}
                    variant="secondary"
                    disabled={!orderId || !orderCode || !personCode}
                    onClick={() => {
                      if (!orderId || !orderCode || !personCode) return;
                      setWorkerLabel({
                        workerName,
                        personCode,
                        nationalCode: nationalCode ?? null,
                        orderCode,
                        customerName: record.orderCustomerName,
                        orderID: orderId,
                      });
                    }}
                  />
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="record-detail-section rounded-xl border p-4 text-center text-sm">
            {total
              ? "پیوندزنی با این نام یا کد پیدا نشد."
              : "برای این عملیات هنوز پیوندزنی ثبت نشده است."}
          </p>
        )}
      </DetailModal>
      <WorkerQRModal
        open={workerLabel !== null}
        workerData={workerLabel}
        onClose={() => setWorkerLabel(null)}
        printOnly
      />
    </>
  );
}
