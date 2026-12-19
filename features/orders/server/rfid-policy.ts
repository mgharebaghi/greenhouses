import "server-only";
import type { Prisma } from "@/app/generated/prisma/client";
import { assigned, unassigned } from "../domain/rfid-assignment";

export const activeOrderTag = {
  Status: assigned,
  UnassignedAt: null,
  AssignedAt: { not: null },
  OrderId: { gt: 0 },
  RFID_Id: { gt: 0 },
  TrayNo: { gte: 0 },
} satisfies Prisma.Tbl_OrderTrayRFIDWhereInput;

// A row is harmless only when it is a complete, explicitly released assignment.
export function hasUnresolvedTagHistory(db: Prisma.TransactionClient) {
  return {
    OR: [
      { Status: null },
      { Status: { not: unassigned } },
      { UnassignedAt: null },
      { AssignedAt: null },
      { UnassignedAt: { lt: db.tbl_OrderTrayRFID.fields.AssignedAt } },
      { OrderId: null },
      { OrderId: { lte: 0 } },
      { TrayNo: null },
      { TrayNo: { lt: 0 } },
    ],
  } satisfies Prisma.Tbl_OrderTrayRFIDWhereInput;
}
