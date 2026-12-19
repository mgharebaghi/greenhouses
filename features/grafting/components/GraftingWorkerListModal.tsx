"use client";

import useModalSelection from "@/shared/hooks/useModalSelection";

import { PrinterOutlined, TeamOutlined } from "@ant-design/icons";
import { useState } from "react";
import { orderCustomerLabel } from "@/shared/components/OrderCustomerIdentity";
import DetailModal from "@/shared/components/DetailModal";
import GreenhouseButton from "@/shared/components/GreenhouseButton";
import { matchesWorker } from "../domain/worker-selection";
import type { GraftingOperationWithDetails } from "../types";
import {
  WorkerCard,
  WorkerCardGrid,
  WorkerSearch,
} from "./GraftingWorkerCards";
import WorkerQRModal, { type WorkerLabelData } from "./WorkerQRModal";

interface Props {
  record: GraftingOperationWithDetails;
  open: boolean;
  onClose: () => void;
  afterClose: () => void;
}

export default function GraftingWorkerListModal({
  record,
  open,
  onClose,
  afterClose,
}: Props) {
  const workerLabel = useModalSelection<WorkerLabelData>();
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
    .filter((worker) => matchesWorker(search, worker));

  return (
    <>
      <DetailModal
        open={open}
        onClose={onClose}
        afterClose={afterClose}
        title={
          orderCode || record.orderCustomerName
            ? `پیوندزن‌های سفارش ${orderCustomerLabel(orderCode, record.orderCustomerName)}`
            : "پیوندزن‌های عملیات"
        }
        icon={<TeamOutlined />}
        width={850}
      >
        {total > 0 && <WorkerSearch value={search} onChange={setSearch} />}
        <p className="record-detail-label text-sm" aria-live="polite">
          {workers.length.toLocaleString("fa-IR")}
          {workers.length !== total &&
            ` از ${total.toLocaleString("fa-IR")}`}{" "}
          پیوندزن
        </p>
        {workers.length ? (
          <WorkerCardGrid>
            {workers.map((worker) => {
              const { id, position, name, personCode, nationalCode } = worker;
              const workerName = name || "نام ثبت نشده";
              return (
                <WorkerCard key={id} worker={worker} position={position}>
                  <GreenhouseButton
                    fullWidth
                    text="چاپ QR"
                    aria-label={`چاپ QR پیوندزن ${workerName}`}
                    icon={<PrinterOutlined />}
                    variant="secondary"
                    disabled={!orderId || !orderCode || !personCode}
                    onClick={() => {
                      if (!orderId || !orderCode || !personCode) return;
                      workerLabel.show({
                        workerName,
                        personCode,
                        nationalCode: nationalCode ?? null,
                        orderCode,
                        customerName: record.orderCustomerName,
                        orderID: orderId,
                      });
                    }}
                  />
                </WorkerCard>
              );
            })}
          </WorkerCardGrid>
        ) : (
          <p className="record-detail-section rounded-xl border p-4 text-center text-sm">
            {total
              ? "پیوندزنی با این نام یا کد پیدا نشد."
              : "برای این عملیات هنوز پیوندزنی ثبت نشده است."}
          </p>
        )}
      </DetailModal>
      <WorkerQRModal
        open={workerLabel.open}
        workerData={workerLabel.value}
        onClose={workerLabel.close}
        afterClose={workerLabel.afterClose}
      />
    </>
  );
}
