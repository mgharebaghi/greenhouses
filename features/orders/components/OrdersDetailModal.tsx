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
import { OrderDocumentList } from "./OrderDocuments";
import OrderProductionHistory from "./OrderProductionHistory";

interface OrdersDetailModalProps {
  open: boolean;
  onClose: () => void;
  data: OrderDetails | null;
  revision: number;
}

export default function OrdersDetailModal({
  open,
  onClose,
  data,
  revision,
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
      <div className="grid min-w-0 gap-2.5 lg:grid-cols-2">
        <div className="min-w-0 [&>section]:h-full">
          <DetailIdentity label="کد سفارش" code={data.OrderCode} id={data.ID}>
            <QRCodeCanvas value={publicOrderUrl(data.ID)} size={76} />
          </DetailIdentity>
        </div>
        {open && (
          <OrderDocumentList
            key={data.ID}
            orderId={data.ID}
            revision={revision}
          />
        )}
        <div className="grid min-w-0 grid-cols-1 gap-2.5 md:grid-cols-2 lg:min-h-[32.25rem] lg:auto-rows-fr">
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
        <div className="min-w-0 lg:relative">
          {open && (
            <OrderProductionHistory
              key={data.ID}
              orderId={data.ID}
              className="lg:absolute lg:inset-0"
            />
          )}
        </div>
      </div>
    </DetailModal>
  );
}
