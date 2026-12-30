import "server-only";
import type { Prisma } from "@/app/generated/prisma/client";
import { activeOrderTag } from "@/features/orders/server/rfid-policy";
import { prisma } from "@/server/db/prisma";
import { toLatinDigits } from "@/shared/utils/digits";
import type { History } from "../domain/operation";

export const phaseHistorySelect = {
  ID: true,
  TechnicianID: true,
  InputDate: true,
  OutputDate: true,
} as const;
export const historySelect = {
  ...phaseHistorySelect,
  NurseryRoomID: true,
} as const;
export type PhaseEntry = Prisma.Tbl_GerminationPhaseGetPayload<{
  select: typeof phaseHistorySelect;
}> & { NurseryRoomID?: number | null };
export const day = (date: Date | null) =>
  date?.toISOString().slice(0, 10) ?? null;
export function historyOf(row: PhaseEntry): History {
  return {
    id: row.ID,
    roomId: row.NurseryRoomID ?? null,
    technicianId: row.TechnicianID ?? null,
    input: day(row.InputDate),
    output: day(row.OutputDate),
  };
}

export const assignmentSelect = {
  ID: true,
  TrayNo: true,
  Tbl_RFID_Tags: { select: { RFIDTagCode: true } },
} as const;
export const roomSelect = {
  ID: true,
  NurseryRoomName: true,
} as const;

export function roomLabel(room: { NurseryRoomName: string | null }) {
  return room.NurseryRoomName?.trim() || "بدون نام";
}

export function eligibleAssignments(
  orderId: number,
): Prisma.Tbl_OrderTrayRFIDWhereInput {
  return { ...activeOrderTag, OrderId: orderId };
}

export const searchText = (text: string) =>
  toLatinDigits(text.normalize("NFKC")).trim();
export function traySearch(query: string): Prisma.Tbl_OrderTrayRFIDWhereInput {
  const text = searchText(query);
  if (!text) return {};
  const number = Number(text);
  return {
    OR: [
      { Tbl_RFID_Tags: { RFIDTagCode: { contains: text } } },
      ...(/^\d+$/.test(text) && number <= 2_147_483_647
        ? [{ TrayNo: number }]
        : []),
    ],
  };
}

export function validEntries(): Prisma.Tbl_HealingPhaseWhereInput {
  return {
    NurseryRoomID: { not: null },
    Tbl_OrderTrayRFID: {
      OrderId: { gt: 0 },
      RFID_Id: { gt: 0 },
      TrayNo: { gte: 0 },
    },
    InputDate: { not: null },
    OR: [
      { OutputDate: null },
      { OutputDate: { gte: prisma.tbl_HealingPhase.fields.InputDate } },
    ],
  };
}
