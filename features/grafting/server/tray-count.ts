import "server-only";
import type { Prisma } from "@/app/generated/prisma";
import { InputValidationError } from "@/shared/validation/input";
import {
  isPermittedTrayCellCount,
  requiredTrayCount,
} from "@/shared/domain/planting";

type PlantingReader = Pick<Prisma.TransactionClient, "tbl_SeedPlanting">;

export async function readPlantedSeedCounts(
  db: PlantingReader,
  orderId?: number,
) {
  const totals = await db.tbl_SeedPlanting.groupBy({
    by: ["OrderID"],
    where: {
      OrderID: orderId ?? { not: null },
      SeedPlantingNumber: { gt: 0 },
    },
    _sum: { SeedPlantingNumber: true },
  });
  const counts = new Map<number, number>();
  for (const { OrderID, _sum } of totals) {
    if (OrderID != null && _sum.SeedPlantingNumber != null) {
      counts.set(OrderID, _sum.SeedPlantingNumber);
    }
  }
  return counts;
}

export async function deriveGraftingTrayCount(
  tx: PlantingReader,
  orderId: number,
  cells: number,
  savedCells?: number | null,
) {
  if (!isPermittedTrayCellCount(cells, savedCells)) {
    throw new InputValidationError({
      CellPerTrayNumber: ["تعداد حفره را از گزینه‌های سینی انتخاب کنید."],
    });
  }

  const plantedCounts = await readPlantedSeedCounts(tx, orderId);
  const trays = requiredTrayCount(plantedCounts.get(orderId), cells);
  if (trays === null) {
    throw new InputValidationError({
      OrderID: ["برای این سفارش هنوز مقدار بذر کاشته‌شده ثبت نشده است."],
    });
  }
  return trays;
}
