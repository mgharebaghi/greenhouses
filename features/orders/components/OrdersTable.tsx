"use client";

import type { RefreshFormList } from "@/shared/forms/submit";

import { orderCustomerLabel } from "@/shared/components/OrderCustomerIdentity";
import { formatPersianDate } from "@/shared/dates/calendar";

import { ActionFailure, runDeletion } from "@/shared/forms/delete-record";

import type { OrderDetails } from "../types/details";

import DeleteModal from "@/shared/components/DeleteModal";
import InsertionRow from "@/shared/components/InsertionRow";
import Table, { detailsColumn } from "@/shared/components/Table";
import TableActions from "@/shared/components/TableActions";
import OrdersFormModal from "./OrdersFormModal";
import { deleteOrder } from "@/features/orders/actions";
import { QrcodeOutlined, TagOutlined } from "@ant-design/icons";
import { Tooltip } from "antd";
import GreenhouseButton from "@/shared/components/GreenhouseButton";
import { useState } from "react";
import useModalSelection from "@/shared/hooks/useModalSelection";
import OrdersDetailModal from "./OrdersDetailModal";
import OrdersQRModal from "./OrdersQRModal";
import OrderRfidModal from "./OrderRfidModal";

type GridOrder = OrderDetails & { rfidCount?: number };

interface OrdersTableProps {
  data: GridOrder[];
  loading: boolean;
  setLoading: (loading: boolean) => void;
  refreshData: RefreshFormList;
}

export default function OrdersTable({
  data,
  loading,
  setLoading,
  refreshData,
}: OrdersTableProps) {
  const [deleteModal, setDeleteModal] = useState<{
    open: boolean;
    id: number;
    name: string;
  } | null>(null);
  const [formModal, setFormModal] = useState<{
    open: boolean;
    data: OrderDetails | null;
  }>({ open: false, data: null });
  const [qrModal, setQrModal] = useState<{
    open: boolean;
    data: OrderDetails | null;
  }>({ open: false, data: null });
  const rfid = useModalSelection<GridOrder>();
  const detail = useModalSelection<OrderDetails>();
  const [detailRevision, setDetailRevision] = useState(0);
  const selectedDetail =
    data.find((order) => order.ID === detail.value?.ID) ?? detail.value;
  const refreshAfterSave: RefreshFormList = async () => {
    const refreshed = await refreshData();
    if (refreshed !== false) setDetailRevision((value) => value + 1);
    return refreshed;
  };

  const handleDelete = async (id: number) => {
    await runDeletion(
      async () => {
        setLoading(true);
        const deleted = await deleteOrder(id);
        if (deleted.status !== "ok") throw new ActionFailure(deleted.message);
        setDeleteModal(null);
        refreshData();
      },
      () => {
        setLoading(false);
      },
    );
  };

  const columns = [
    detailsColumn<OrderDetails>(detail.show),
    {
      title: "QR Code",
      key: "QRCode",
      width: 80,
      align: "center" as const,
      render: (_: unknown, record: OrderDetails) => (
        <Tooltip title="چاپ QR Code">
          <GreenhouseButton
            aria-label="چاپ QR Code"
            variant="secondary"
            icon={<QrcodeOutlined />}
            onClick={() => setQrModal({ open: true, data: record })}
          />
        </Tooltip>
      ),
    },
    {
      title: "RFID",
      key: "rfid",
      width: 76,
      align: "center" as const,
      render: (_: unknown, record: GridOrder) => (
        <Tooltip title="مدیریت تگ‌های RFID سفارش" trigger={["hover", "focus"]}>
          <GreenhouseButton
            variant="secondary"
            className="min-h-8! gap-1! rounded-lg! px-2! text-xs! tabular-nums"
            icon={<TagOutlined className="text-xs" />}
            aria-label={`مدیریت تگ‌های RFID سفارش ${record.OrderCode ?? record.ID}`}
            onClick={() => rfid.show(record)}
          >
            {(record.rfidCount ?? 0).toLocaleString("fa-IR")}
          </GreenhouseButton>
        </Tooltip>
      ),
    },
    { title: "کد سفارش", dataIndex: "OrderCode", key: "OrderCode" },
    {
      title: "نام مشتری",
      key: "Customer",
      render: (_: unknown, record: OrderDetails) => {
        const p = record.customer;
        return p ? `${p.FirstName} ${p.LastName}` : "—";
      },
    },
    {
      title: "مدیر پروژه",
      key: "ProjectManager",
      render: (_: unknown, record: OrderDetails) => {
        const p = record.projectManager;
        return p ? `${p.FirstName} ${p.LastName}` : "—";
      },
    },
    {
      title: "نام مجری ",
      key: "Supplier",
      render: (_: unknown, record: OrderDetails) => {
        const s = record.supplier;
        if (!s) return "—";
        return s.Legal ? s.CompanyName : `${s.FirstName} ${s.LastName}`;
      },
    },
    {
      title: "تعداد سفارش",
      dataIndex: "OrderCount",
      key: "OrderCount",
      render: (val: number | null) =>
        val != null ? val.toLocaleString() : "—",
    },
    {
      title: "تاریخ ثبت",
      key: "OrderDate",
      render: (_: unknown, record: OrderDetails) =>
        formatPersianDate(record.OrderDate),
    },
    {
      title: "عملیات",
      key: "actions",
      render: (_: unknown, record: OrderDetails) => (
        <TableActions
          onDelete={() =>
            setDeleteModal({
              open: true,
              id: record.ID,
              name: orderCustomerLabel(
                record.OrderCode,
                [record.customer?.FirstName, record.customer?.LastName]
                  .filter(Boolean)
                  .join(" "),
              ),
            })
          }
          onEdit={() => setFormModal({ open: true, data: record })}
        />
      ),
    },
  ];

  return (
    <div className="w-full">
      <InsertionRow
        text="سفارش جدید"
        insertOnclick={() => setFormModal({ open: true, data: null })}
        data={data}
        csvOnclick={() => {}}
      />

      <Table
        columns={columns}
        dataSource={data}
        loading={loading}
        rowKey="ID"
      />

      <OrdersFormModal
        open={formModal.open}
        setOpen={(open: boolean) => setFormModal((prev) => ({ ...prev, open }))}
        data={formModal.data}
        refreshData={refreshAfterSave}
      />

      <OrdersQRModal
        open={qrModal.open}
        setOpen={(open: boolean) => setQrModal((prev) => ({ ...prev, open }))}
        data={qrModal.data}
      />

      {rfid.value && (
        <OrderRfidModal
          key={rfid.value.ID}
          order={rfid.value}
          open={rfid.open}
          onClose={rfid.close}
          afterClose={rfid.afterClose}
          onSaved={refreshAfterSave}
        />
      )}

      <OrdersDetailModal
        open={detail.open}
        onClose={detail.close}
        afterClose={detail.afterClose}
        data={selectedDetail}
        revision={detailRevision}
      />

      <DeleteModal
        open={deleteModal?.open || false}
        onClose={() => setDeleteModal(null)}
        id={deleteModal?.id}
        name={deleteModal?.name}
        onDelete={handleDelete}
        deleteLoading={loading}
      />
    </div>
  );
}
