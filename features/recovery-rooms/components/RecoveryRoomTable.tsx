"use client";

import type { RefreshFormList } from "@/shared/forms/submit";

import { formatPersianDate } from "@/shared/dates/calendar";

import { ActionFailure, runDeletion } from "@/shared/forms/delete-record";

import { csvRows } from "@/shared/exports/csv";

import { deleteRecoveryRoom } from "@/features/recovery-rooms/actions";
import DeleteModal, {
  type DeleteModalProps,
} from "@/shared/components/DeleteModal";
import InsertionRow from "@/shared/components/InsertionRow";
import { orderCustomerLabel } from "@/shared/components/OrderCustomerIdentity";
import Table, { detailsColumn } from "@/shared/components/Table";
import TableActions from "@/shared/components/TableActions";
import { download, generateCsv, mkConfig } from "export-to-csv";
import { useState } from "react";
import { headers, recoveryRoomCSVData } from "../exports/csv";
import { recoveryCustomerName } from "../domain/order-customer";
import { RecoveryRoomListItem } from "../types";
import RecoveryRoomDetailModal from "./RecoveryRoomDetailModal";
import RecoveryRoomFormModal from "./RecoveryRoomFormModal";

interface RecoveryRoomTableProps {
  data: RecoveryRoomListItem[];
  loading: boolean;
  setLoading: (loading: boolean) => void;
  setData: (data: RecoveryRoomListItem[]) => void;
  refreshData: RefreshFormList;
}

export default function RecoveryRoomTable({
  data,
  loading,
  setLoading,
  refreshData,
}: RecoveryRoomTableProps) {
  const [deleteModal, setDeleteModal] = useState<Pick<
    DeleteModalProps,
    "open" | "id" | "name"
  > | null>(null);
  const [formModal, setFormModal] = useState<{
    open: boolean;
    data: RecoveryRoomListItem | null;
  }>({ open: false, data: null });
  const [detailModal, setDetailModal] = useState<{
    open: boolean;
    data: RecoveryRoomListItem | null;
  }>({ open: false, data: null });

  const handleDelete = async (id: number) => {
    await runDeletion(
      async () => {
        setLoading(true);
        const deleted = await deleteRecoveryRoom(id);
        if (deleted.status !== "ok") throw new ActionFailure(deleted.message);
        setDeleteModal((prev) => prev && { ...prev, open: false });
        refreshData();
      },
      () => {
        setLoading(false);
      },
    );
  };

  const columns = [
    detailsColumn<RecoveryRoomListItem>((record) =>
      setDetailModal({ open: true, data: record }),
    ),
    {
      title: "کد سفارش",
      key: "OrderCode",
      render: (_: unknown, record: RecoveryRoomListItem) =>
        record.operation?.order?.OrderCode || "—",
    },
    {
      title: "نام مشتری",
      key: "Customer",
      render: (_: unknown, record: RecoveryRoomListItem) => {
        return recoveryCustomerName(record.operation?.order) || "—";
      },
    },
    {
      title: "تاریخ ورود",
      key: "RecoveryEntryDate",
      render: (_: unknown, record: RecoveryRoomListItem) =>
        formatPersianDate(record.RecoveryEntryDate),
    },
    {
      title: "تاریخ خروج",
      key: "RecoveryExitDate",
      render: (_: unknown, record: RecoveryRoomListItem) =>
        formatPersianDate(record.RecoveryExitDate),
    },
    {
      title: "تلفات کل",
      key: "GraftedLossCount",
      dataIndex: "GraftedLossCount",
      render: (val: number | null) =>
        val !== null ? val.toLocaleString() : "—",
    },
    {
      title: "عملیات",
      key: "actions",
      render: (_: unknown, record: RecoveryRoomListItem) => (
        <TableActions
          onDelete={() =>
            setDeleteModal({
              open: true,
              id: record.ID,
              name: orderCustomerLabel(
                record.operation?.order?.OrderCode,
                recoveryCustomerName(record.operation?.order),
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
        text="ریکاوری جدید"
        insertOnclick={() => setFormModal({ open: true, data: null })}
        data={data}
        csvOnclick={async () => {
          const csvData = await recoveryRoomCSVData(data);
          const options = mkConfig({
            useKeysAsHeaders: false,
            columnHeaders: headers,
            filename: "recovery-room",
          });
          const csv = generateCsv(options)(csvRows(csvData, headers));
          download(options)(csv);
        }}
      />

      <Table
        columns={columns}
        dataSource={data}
        loading={loading}
        rowKey="ID"
      />

      <RecoveryRoomFormModal
        open={formModal.open}
        setOpen={(open: boolean) => setFormModal((prev) => ({ ...prev, open }))}
        data={formModal.data}
        refreshData={refreshData}
      />

      {detailModal.data && (
        <RecoveryRoomDetailModal
          open={detailModal.open}
          onClose={() => setDetailModal((prev) => ({ ...prev, open: false }))}
          data={detailModal.data}
        />
      )}

      {deleteModal && (
        <DeleteModal
          open={deleteModal.open}
          onClose={() =>
            setDeleteModal((prev) => prev && { ...prev, open: false })
          }
          id={deleteModal.id}
          name={deleteModal.name}
          onDelete={handleDelete}
          deleteLoading={loading}
        />
      )}
    </div>
  );
}
