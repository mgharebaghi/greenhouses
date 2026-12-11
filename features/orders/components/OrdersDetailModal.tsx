"use client";

import { formatPersianDate } from "@/shared/dates/calendar";

import type { OrderDetails } from "../types/details";

import { publicOrderUrl } from "@/shared/config/public-urls";

import DetailModal, {
  DetailIdentity,
  InfoCard,
} from "@/shared/components/DetailModal";
import QRCodeCanvas from "@/shared/components/QRCodeCanvas";
import { ExperimentOutlined, ShoppingOutlined } from "@ant-design/icons";
import OrderProductionHistory from "./OrderProductionHistory";

interface OrdersDetailModalProps {
  open: boolean;
  onClose: () => void;
  data: OrderDetails | null;
}

export default function OrdersDetailModal({
  open,
  onClose,
  data,
}: OrdersDetailModalProps) {
  if (!data) return null;

  const rootstockIdx = data.rootstockPackage;
  const scionIdx = data.scionPackage;

  const getSeedInfo = (pkg: OrderDetails["rootstockPackage"]) => {
    if (!pkg) return { variety: "—", producer: "—", packageCode: "—" };
    const variety = pkg.variety?.VarietyName || "—";
    const plant = pkg.variety?.plant?.CommonName || "";
    const producer =
      pkg.ProducerCompany ||
      (pkg.supplier
        ? pkg.supplier.Legal
          ? pkg.supplier.CompanyName
          : `${pkg.supplier.FirstName} ${pkg.supplier.LastName}`
        : "—");

    return {
      variety: plant ? `${plant} - ${variety}` : variety,
      producer,
      packageCode: pkg.SerialNumber || String(pkg.ID),
    };
  };

  const rootstock = getSeedInfo(rootstockIdx);
  const scion = getSeedInfo(scionIdx);

  return (
    <DetailModal
      open={open}
      onClose={onClose}
      title="جزئیات سفارش"
      icon={<ShoppingOutlined />}
      width={1080}
    >
      <div className="grid min-w-0 gap-3 lg:grid-cols-2 lg:grid-rows-[auto_1fr]">
        <div className="lg:col-start-1 lg:row-start-1">
          <DetailIdentity label="کد سفارش" code={data.OrderCode} id={data.ID}>
            <QRCodeCanvas value={publicOrderUrl(data.ID)} size={76} />
          </DetailIdentity>
        </div>
        <div className="grid min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          {open && <OrderProductionHistory key={data.ID} orderId={data.ID} />}
        </div>
        <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2 lg:col-start-1 lg:row-start-2 lg:grid-rows-[auto_1fr]">
          {/* اطلاعات سفارش */}
          <div className="grid md:col-span-2">
            <InfoCard
              title="اطلاعات سفارش"
              icon={<ShoppingOutlined />}
              items={[
                {
                  label: "تعداد سفارش",
                  value:
                    data.OrderCount != null
                      ? `${data.OrderCount.toLocaleString()} عدد`
                      : "—",
                },
                {
                  label: "تاریخ ثبت",
                  value: formatPersianDate(data.OrderDate),
                },
                {
                  label: "مشتری",
                  value: data.customer
                    ? `${data.customer.FirstName} ${data.customer.LastName}`
                    : "—",
                },
                {
                  label: "مدیر پروژه",
                  value: data.projectManager
                    ? `${data.projectManager.FirstName} ${data.projectManager.LastName}`
                    : "—",
                },
                {
                  label: "نام مجری",
                  value: data.supplier
                    ? data.supplier.Legal
                      ? data.supplier.CompanyName
                      : `${data.supplier.FirstName} ${data.supplier.LastName}`
                    : "—",
                },
              ]}
            />
          </div>

          {/* بذر پایه */}
          <InfoCard
            title="بذر پایه (Rootstock)"
            icon={<ExperimentOutlined />}
            items={[
              { label: "کد بسته", value: rootstock.packageCode },
              { label: "واریته - رقم", value: rootstock.variety },
              { label: "تولید کننده", value: rootstock.producer },
            ]}
          />

          {/* بذر پیوندک */}
          <InfoCard
            title="بذر پیوندک (Scion)"
            icon={<ExperimentOutlined />}
            items={[
              { label: "کد بسته", value: scion.packageCode },
              { label: "واریته - رقم", value: scion.variety },
              { label: "تولید کننده", value: scion.producer },
            ]}
          />
        </div>
      </div>
    </DetailModal>
  );
}
