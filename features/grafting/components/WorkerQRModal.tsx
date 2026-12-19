"use client";

import QrLabelPrintModal from "@/shared/components/QrLabelPrintModal";

export interface WorkerLabelData {
  workerName: string;
  personCode: string;
  nationalCode: string | null;
  orderCode: string;
  customerName?: string | null;
  orderID: number;
}

interface WorkerQRModalProps {
  open: boolean;
  onClose: () => void;
  afterClose?: () => void;
  workerData: WorkerLabelData | null;
}

export default function WorkerQRModal({
  open,
  onClose,
  afterClose,
  workerData,
}: WorkerQRModalProps) {
  if (!workerData) return null;

  return (
    <QrLabelPrintModal
      open={open}
      onClose={onClose}
      afterClose={afterClose}
      title="چاپ برچسب پیوندزن"
      qrLabel="کد QR پیوندزن"
      orderId={workerData.orderID}
      orderCode={workerData.orderCode}
      customerName={workerData.customerName}
      personCode={workerData.personCode}
      summaryFields={[
        { label: "نام پیوندزن", value: workerData.workerName },
        { label: "کد ملی", value: workerData.nationalCode },
      ]}
    />
  );
}
