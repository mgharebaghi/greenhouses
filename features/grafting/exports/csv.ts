import { formatPersianDate } from "@/shared/dates/calendar";
import { GraftingOperationWithDetails } from "../types";

export type GraftingFlattened = {
  ID: number;
  OrderCode: string;
  GraftingDate: string;
  Technician: string;
  TrayNumber: number;
  CellPerTrayNumber: number;
  PlantingBed: string;
  GraftingClamp: string;
  WorkerCount: number;
};

export async function graftingCSVData(
  source?: GraftingOperationWithDetails[],
): Promise<GraftingFlattened[]> {
  const data = source ?? [];

  return data.map((item) => ({
    ID: item.ID,
    OrderCode: item.order?.OrderCode || "",
    GraftingDate: formatPersianDate(item.GraftingDate, { fallback: "" }),
    Technician: item.technician
      ? `${item.technician.FirstName} ${item.technician.LastName}`
      : "",
    TrayNumber: item.TrayNumber || 0,
    CellPerTrayNumber: item.CellPerTrayNumber || 0,
    PlantingBed: item.PlantingBed || "",
    GraftingClamp: item.GraftingClamp || "",
    WorkerCount: item.workers?.length || 0,
  }));
}

export const headers = [
  { displayLabel: "شناسه", key: "ID" },
  { displayLabel: "کد سفارش", key: "OrderCode" },
  { displayLabel: "تاریخ پیوند", key: "GraftingDate" },
  { displayLabel: "تکنسین", key: "Technician" },
  { displayLabel: "تعداد سینی", key: "TrayNumber" },
  { displayLabel: "تعداد حفره", key: "CellPerTrayNumber" },
  { displayLabel: "بستر کشت", key: "PlantingBed" },
  { displayLabel: "گیره", key: "GraftingClamp" },
  { displayLabel: "تعداد کارگر", key: "WorkerCount" },
];
