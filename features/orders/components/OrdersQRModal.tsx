"use client";

import QrLabelPrintModal from "@/shared/components/QrLabelPrintModal";
import { formatPersianDate } from "@/shared/dates/calendar";
import type { OrderDetails } from "../types/details";

interface OrdersQRModalProps {
  open: boolean;
  setOpen: (open: boolean) => void;
  data: OrderDetails | null;
}

function personName(
  person: Pick<
    NonNullable<OrderDetails["customer"]>,
    "FirstName" | "LastName"
  > | null,
) {
  return [person?.FirstName, person?.LastName].filter(Boolean).join(" ");
}

function orderSummary(order: OrderDetails) {
  return [
    {
      label: "تاریخ سفارش",
      value: formatPersianDate(order.OrderDate, { fallback: "—" }),
    },
    {
      label: "تعداد سفارش",
      value: order.OrderCount?.toLocaleString("fa-IR"),
    },
    { label: "مشتری", value: personName(order.customer) },
  ];
}

function isAndroidTablet(): boolean {
  if (typeof window === "undefined") return false;

  const nav = navigator as Navigator & {
    userAgentData?: { mobile?: boolean; platform?: string };
  };
  const userAgent = nav.userAgent || "";
  const platform = nav.userAgentData?.platform || nav.platform || "";
  const isAndroid = /Android/i.test(`${userAgent} ${platform}`);
  const hasTabletViewport =
    Math.min(window.screen.width, window.screen.height) >= 600;
  const reportsAsTablet =
    nav.userAgentData?.mobile === false || !/Mobile/i.test(userAgent);

  return isAndroid && hasTabletViewport && reportsAsTablet;
}

export default function OrdersQRModal({
  open,
  setOpen,
  data,
}: OrdersQRModalProps) {
  if (!open || !data) return null;

  return (
    <QrLabelPrintModal
      open={open}
      onClose={() => setOpen(false)}
      title="چاپ برچسب سفارش"
      qrLabel="کد QR سفارش"
      orderId={data.ID}
      orderCode={data.OrderCode}
      summaryFields={orderSummary(data)}
      tablet={isAndroidTablet()}
    />
  );
}
