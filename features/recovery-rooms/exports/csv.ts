import { formatPersianDate } from "@/shared/dates/calendar";
import { RecoveryRoomListItem } from "../types";

export const headers = [
  { key: "ID", displayLabel: "شماره رکورد" },
  { key: "OrderCode", displayLabel: "کد سفارش" },
  { key: "CustomerName", displayLabel: "نام مشتری" },
  { key: "EntryDate", displayLabel: "تاریخ ورود" },
  { key: "ExitDate", displayLabel: "تاریخ خروج" },
  { key: "GraftedLossCount", displayLabel: "تلفات کل" },
];

export const recoveryRoomCSVData = (data: RecoveryRoomListItem[]) => {
  return data.map((item) => {
    const op = item.operation;
    const customer = op?.order?.customer;

    return {
      ID: item.ID,
      OrderCode: op?.order?.OrderCode || "—",
      CustomerName: customer
        ? `${customer.FirstName} ${customer.LastName}`
        : "—",
      EntryDate: formatPersianDate(item.RecoveryEntryDate),
      ExitDate: formatPersianDate(item.RecoveryExitDate),
      GraftedLossCount: item.GraftedLossCount || 0,
    };
  });
};
