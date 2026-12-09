import { formatPersianDate } from "@/shared/dates/calendar";
import { toLatinDigits, toPersianDigits } from "@/shared/utils/digits";
import type { SeedVariety } from "@/shared/contracts/seed-variety";
import type { ProductionOrderOption } from "../types/options";

const persianNumber = new Intl.NumberFormat("fa-IR");

function varietyLabel(variety: SeedVariety | null) {
  const parts = [
    variety?.plant?.CommonName?.trim(),
    variety?.VarietyName?.trim(),
  ];
  return [...new Set(parts.filter(Boolean))].join(" / ");
}

export function productionOrderChoice(order: ProductionOrderOption) {
  const code = toPersianDigits(order.OrderCode?.trim() || `سفارش ${order.ID}`);
  const date = formatPersianDate(order.OrderDate, { fallback: "" });
  const quantity =
    order.OrderCount == null
      ? ""
      : `${persianNumber.format(order.OrderCount)} عدد`;
  const rootstock = varietyLabel(order.rootstockVariety);
  const scion = varietyLabel(order.scionVariety);
  const customer = order.customerName?.trim() || "";

  return {
    value: order.ID,
    label: [code, customer].filter(Boolean).join(" · "),
    code,
    customer,
    date,
    quantity,
    rootstock,
    scion,
    searchText: [
      code,
      customer,
      date,
      order.OrderDate?.slice(0, 10),
      quantity,
      rootstock && `پایه ${rootstock}`,
      scion && `پیوندک ${scion}`,
    ]
      .filter(Boolean)
      .join(" "),
  };
}

function searchKey(value: string) {
  return toLatinDigits(value.normalize("NFKC"))
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[\u064b-\u065f\u0670]/g, "")
    .replace(/\u200c/g, " ")
    .replace(/(\d)[,٬](?=\d)/g, "$1")
    .replace(/(\d)[/\-](?=\d)/g, "$1 ")
    .toLowerCase()
    .trim();
}

export function matchesProductionOrder(search: string, searchText: string) {
  const text = searchKey(searchText);
  return searchKey(search)
    .split(/\s+/)
    .every((term) => text.includes(term));
}
