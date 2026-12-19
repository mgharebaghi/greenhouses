"use client";

import { CELL_VOLUME_LABEL, CELL_VOLUME_UNIT } from "@/shared/domain/planting";
import { formatPersianDate } from "@/shared/dates/calendar";

import { ActionFailure, runDeletion } from "@/shared/forms/delete-record";

import type { SeedPlantingDetails } from "../types/details";
import type { Column } from "@/shared/components/Table";

import {
  deleteSeedPlanting,
  getSeedPlantings,
} from "@/features/seed-planting/actions";
import DeleteModal, { DeleteModalProps } from "@/shared/components/DeleteModal";
import DetailModal, { InfoCard } from "@/shared/components/DetailModal";
import InsertionRow from "@/shared/components/InsertionRow";
import OrderCustomerIdentity, {
  orderCustomerLabel,
} from "@/shared/components/OrderCustomerIdentity";
import { renderSeedInfo, renderSeedType } from "@/shared/components/SeedType";
import Table, { detailsColumn } from "@/shared/components/Table";
import TableActions from "@/shared/components/TableActions";
import { AppstoreOutlined, ExperimentOutlined } from "@ant-design/icons";
import { download, generateCsv, mkConfig } from "export-to-csv";
import { useState } from "react";
import SeedPlantingFormModal from "./SeedPlantingFormModal";

interface SeedPlantingTableProps {
  data: SeedPlantingDetails[];
  loading: boolean;
  setMainLoading: (loading: boolean) => void;
  setMainData: (data: SeedPlantingDetails[]) => void;
}

export default function SeedPlantingTable({
  data,
  loading,
  setMainData,
  setMainLoading,
}: SeedPlantingTableProps) {
  const [deleteModal, setDeleteModal] = useState<DeleteModalProps | null>(null);
  const [viewModal, setViewModal] = useState(false);
  const [viewRecord, setViewRecord] = useState<SeedPlantingDetails | null>(
    null,
  );
  const [formModal, setFormModal] = useState<{
    open: boolean;
    record: SeedPlantingDetails | null;
  }>({
    open: false,
    record: null,
  });

  const getVarietyName = (record: SeedPlantingDetails) => {
    if (!record?.order) return "---";

    let packageData = null;
    if (record.SeedType === true) {
      // Scion
      packageData = record.order.scionPackage;
    } else if (record.SeedType === false) {
      // Rootstock
      packageData = record.order.rootstockPackage;
    }

    if (packageData && packageData.variety) {
      return packageData.variety.VarietyName || "نامشخص";
    }

    return "---";
  };
  const getSeedPackageInfo = (record: SeedPlantingDetails) => {
    if (!record?.order) return null;

    let packageData = null;
    if (record.SeedType === true) {
      // Scion
      packageData = record.order.scionPackage;
    } else if (record.SeedType === false) {
      // Rootstock
      packageData = record.order.rootstockPackage;
    }

    return packageData;
  };
  const columns: Column<SeedPlantingDetails>[] = [
    detailsColumn<SeedPlantingDetails>((record) => {
      setViewRecord(record);
      setViewModal(true);
    }),
    {
      title: "کد سفارش",
      dataIndex: "order",
      key: "OrderCode",
      render: (order: SeedPlantingDetails["order"]) => (
        <OrderCustomerIdentity
          code={order?.OrderCode}
          customer={order?.customerName}
        />
      ),
    },
    {
      title: "گلخانه",
      dataIndex: "greenhouse",
      key: "Greenhouse",
      render: (gh: SeedPlantingDetails["greenhouse"]) => (
        <span className="text-slate-600">{gh?.GreenhouseName || "-"}</span>
      ),
    },
    {
      title: "نوع بذر",
      dataIndex: "SeedType",
      key: "SeedType",
      render: (_: unknown, record: SeedPlantingDetails) =>
        renderSeedInfo(record.SeedType, getSeedPackageInfo(record)?.variety),
    },
    {
      title: "تاریخ کاشت",
      dataIndex: "PlantingDate",
      key: "PlantingDate",
      render: (val: string) => (
        <span className="text-slate-600">
          {formatPersianDate(val, { fallback: "-" })}
        </span>
      ),
    },
    {
      title: "تعداد کاشت",
      dataIndex: "SeedPlantingNumber",
      key: "SeedPlantingNumber",
      render: (val: number) => (
        <span className="text-slate-600 font-mono">
          {val != null ? val.toLocaleString() : "-"}
        </span>
      ),
    },
    {
      title: "تکنسین",
      dataIndex: "technician",
      key: "Technician",
      render: (p: SeedPlantingDetails["technician"]) => (
        <span>{p ? `${p.FirstName} ${p.LastName}` : "-"}</span>
      ),
    },
    {
      title: "عملیات",
      key: "actions",
      render: (_: unknown, record: SeedPlantingDetails) => (
        <TableActions
          onDelete={() =>
            setDeleteModal({
              open: true,
              id: record.ID,
              name: `کشت سفارش ${orderCustomerLabel(record.order?.OrderCode, record.order?.customerName)}`,
              onClose: () =>
                setDeleteModal((prev) => prev && { ...prev, open: false }),
              onDelete: handleDelete,
            })
          }
          onEdit={() => setFormModal({ open: true, record: record })}
        />
      ),
    },
  ];

  const handleDelete = async (id: number) => {
    await runDeletion(
      async () => {
        setMainLoading(true);
        const res = await deleteSeedPlanting(id);
        if (res.status !== "ok") throw new ActionFailure(res.message);
        {
          await refreshData();
          setDeleteModal((prev) => prev && { ...prev, open: false });
        }
        setMainLoading(false);
      },
      () => {
        setMainLoading(false);
      },
    );
  };

  const refreshData = async () => {
    setMainLoading(true);
    try {
      const newData = await getSeedPlantings();
      setMainData(newData);
    } finally {
      setMainLoading(false);
    }
  };

  const handleExportCsv = () => {
    const csvConfig = mkConfig({
      useKeysAsHeaders: true,
      filename: "seed_plantings",
    });
    const csv = generateCsv(csvConfig)(
      data.map((d) => ({
        OrderCode: d.order?.OrderCode,
        Greenhouse: d.greenhouse?.GreenhouseName || "",
        SeedType: d.SeedType ? "Scion" : "Rootstock",
        Variety: getVarietyName(d),
        PlantingDate: d.PlantingDate,
        Count: d.SeedPlantingNumber,
        Technician: d.technician
          ? `${d.technician.FirstName} ${d.technician.LastName}`
          : "",
      })),
    );
    download(csvConfig)(csv);
  };

  return (
    <>
      <InsertionRow
        text="کشت بذر"
        insertOnclick={() => setFormModal({ open: true, record: null })}
        csvOnclick={handleExportCsv}
        data={data}
      />

      <div className="bg-white dark:bg-slate-900 rounded-b-xl border border-t-0 p-4 shadow-sm border-slate-200 dark:border-slate-700">
        <Table
          columns={columns}
          dataSource={data}
          rowKey="ID"
          loading={loading}
        />
      </div>

      {deleteModal && <DeleteModal {...deleteModal} deleteLoading={loading} />}

      {viewRecord && (
        <DetailModal
          open={viewModal}
          onClose={() => setViewModal(false)}
          title={`جزئیات کشت - سفارش ${viewRecord.order?.OrderCode || ""}`}
          icon={<ExperimentOutlined />}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <InfoCard
              title="اطلاعات کلی کشت"
              icon={<ExperimentOutlined />}
              items={[
                { label: "کد سفارش", value: viewRecord.order?.OrderCode },
                { label: "نام مشتری", value: viewRecord.order?.customerName },
                {
                  label: "گلخانه",
                  value: viewRecord.greenhouse?.GreenhouseName || "—",
                },
                {
                  label: "نوع بذر",
                  value: renderSeedType(viewRecord.SeedType),
                },
                { label: "نام واریته", value: getVarietyName(viewRecord) },
                {
                  label: "تاریخ کاشت",
                  value: formatPersianDate(viewRecord.PlantingDate),
                },
                {
                  label: "تاریخ جوانه زنی",
                  value: formatPersianDate(viewRecord.GerminationDate),
                },
                {
                  label: "تعداد کاشت",
                  value: viewRecord.SeedPlantingNumber?.toLocaleString(),
                },
                {
                  label: "تکنسین",
                  value: viewRecord.technician
                    ? `${viewRecord.technician.FirstName} ${viewRecord.technician.LastName}`
                    : "—",
                },
              ]}
            />
            <InfoCard
              title="اطلاعات سینی و بستر"
              icon={<AppstoreOutlined />}
              items={[
                { label: "تعداد سینی", value: viewRecord.TrayNumber },
                {
                  label: "نوع سینی",
                  value: viewRecord.tray
                    ? viewRecord.tray.TrayTypeName || "سینی بدون نام"
                    : "تعیین نشده",
                },
                {
                  label: "تعداد حفره",
                  value: viewRecord.tray?.TrayHoleNumber,
                },
                {
                  label: CELL_VOLUME_LABEL,
                  value:
                    viewRecord.tray?.TrayHoleVolume != null
                      ? `${viewRecord.tray?.TrayHoleVolume} ${CELL_VOLUME_UNIT}`
                      : "—",
                },
                { label: "جنس سینی", value: viewRecord.tray?.TrayMaterial },
                { label: "بستر کشت", value: viewRecord.PlantingBed },
                { label: "نسبت مخلوط", value: viewRecord.PlantingBedRatio },
              ]}
            />
          </div>
          {/* Seed Package Details */}
          {(() => {
            const seedPkg = getSeedPackageInfo(viewRecord);
            if (seedPkg) {
              return (
                <div className="mt-4">
                  <InfoCard
                    title="اطلاعات بسته بذر"
                    icon={<AppstoreOutlined />} // You might want a different icon like DatabaseOutlined or FileTextOutlined
                    items={[
                      {
                        label: "شرکت تولید کننده",
                        value: seedPkg.ProducerCompany || "—",
                      },
                      {
                        label: "تامین کننده",
                        value: seedPkg.supplier?.CompanyName || "—",
                      },
                      {
                        label: "شماره پارت/سریال",
                        value: `${seedPkg.PackageNumber || "-"} / ${seedPkg.SerialNumber || "-"}`,
                      },
                      {
                        label: "تاریخ تولید",
                        value: formatPersianDate(seedPkg.ProductionDate),
                      },
                      {
                        label: "تاریخ انقضا",
                        value: formatPersianDate(seedPkg.ExpirationDate),
                      },
                      {
                        label: "درصد خلوص",
                        value: seedPkg.PurityPercent
                          ? `${seedPkg.PurityPercent}%`
                          : "—",
                      },
                      {
                        label: "نرخ جوانه زنی",
                        value: seedPkg.GerminationRate
                          ? `${seedPkg.GerminationRate}%`
                          : "—",
                      },
                    ]}
                  />
                </div>
              );
            }
            return null;
          })()}
        </DetailModal>
      )}

      <SeedPlantingFormModal
        modalOpen={formModal.open}
        setModalOpen={(open) => setFormModal((prev) => ({ ...prev, open }))}
        record={formModal.record}
        refreshData={refreshData}
      />
    </>
  );
}
