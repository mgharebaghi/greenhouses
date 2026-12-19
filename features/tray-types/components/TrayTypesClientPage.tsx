"use client";

import useModalSelection from "@/shared/hooks/useModalSelection";

import DeleteModal from "@/shared/components/DeleteModal";
import InsertionRow from "@/shared/components/InsertionRow";
import Table, { type Column } from "@/shared/components/Table";
import TableActions from "@/shared/components/TableActions";
import { csvRows } from "@/shared/exports/csv";
import { ActionFailure, runDeletion } from "@/shared/forms/delete-record";
import { download, generateCsv, mkConfig } from "export-to-csv";
import { useState } from "react";
import { deleteTrayType, getTrayTypes } from "../actions";
import { trayTypeFields } from "../domain/fields";
import { trayTypeSuggestions } from "../domain/options";
import type { TrayTypeRecord } from "../types/record";
import TrayTypeFormModal from "./TrayTypeFormModal";

const csvHeaders = trayTypeFields.map(({ key, label }) => ({
  key,
  displayLabel: label,
}));

const csvConfig = mkConfig({
  useKeysAsHeaders: false,
  columnHeaders: csvHeaders,
  filename: "tray-types",
});

export default function TrayTypesClientPage({
  initialData,
  pending = false,
}: {
  initialData: TrayTypeRecord[];
  pending?: boolean;
}) {
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(false);
  const form = useModalSelection<{ record: TrayTypeRecord | null }>();
  const [toDelete, setToDelete] = useState<TrayTypeRecord | null>(null);

  async function refresh() {
    setData(await getTrayTypes());
  }

  async function handleDelete(id: number) {
    setLoading(true);
    await runDeletion(
      async () => {
        const result = await deleteTrayType(id);
        if (result.status === "error") throw new ActionFailure(result.message);
        setData((rows) => rows.filter((record) => record.ID !== id));
        setToDelete(null);
      },
      () => setLoading(false),
    );
  }

  const columns: Column<TrayTypeRecord>[] = [
    ...trayTypeFields.map(({ key, label }) => ({
      title: label,
      key,
      dataIndex: key,
    })),
    {
      title: "عملیات",
      key: "actions",
      render: (_, record) => (
        <TableActions
          onEdit={() => form.show({ record })}
          onDelete={() => setToDelete(record)}
        />
      ),
    },
  ];

  return (
    <div className="dashboard-page">
      <div className="w-full">
        {!pending && (
          <InsertionRow
            text="نوع سینی"
            data={data}
            btnDisabled={loading}
            insertOnclick={() => form.show({ record: null })}
            csvOnclick={() => {
              const rows = csvRows(data, csvHeaders);
              download(csvConfig)(generateCsv(csvConfig)(rows));
            }}
          />
        )}
        <Table
          columns={columns}
          dataSource={data}
          loading={pending || loading}
          rowKey="ID"
        />
      </div>

      {form.value && (
        <TrayTypeFormModal
          open={form.open}
          afterClose={form.afterClose}
          record={form.value.record}
          suggestions={trayTypeSuggestions(data)}
          onClose={form.close}
          refresh={refresh}
          setTableLoading={setLoading}
        />
      )}
      <DeleteModal
        open={toDelete != null}
        onClose={() => setToDelete(null)}
        id={toDelete?.ID}
        name={toDelete?.TrayTypeName ?? "نوع سینی انتخاب‌شده"}
        onDelete={handleDelete}
      />
    </div>
  );
}
