import "server-only";
import { prisma } from "@/server/db/prisma";
import type { TrayPhase } from "../domain/phase";
import {
  canOperate,
  currentPhase,
  operationIssue,
  visibleInFilter,
  type TrayFilter,
} from "../domain/timeline";
import { findPhaseTimelines } from "./phase-blocks";
import { assignmentSelect, eligibleAssignments, traySearch } from "./queries";

type Filter = {
  orderId: number;
  kind: "entry" | "exit";
  search: string;
  range?: { from: number; to: number };
  filter: TrayFilter;
  sortField?: "number" | "code" | null;
  sortOrder?: "asc" | "desc" | null;
};

// Fetch only compact assignment fields and grouped histories. The same domain
// classifier powers filtering, pagination, group selection and writes.
export async function loadTrayChoices(phase: TrayPhase, value: Filter) {
  const dir = value.sortOrder ?? "asc";
  const rows = await prisma.tbl_OrderTrayRFID.findMany({
    where: {
      AND: [
        eligibleAssignments(value.orderId),
        traySearch(value.search),
        ...(value.range
          ? [{ TrayNo: { gte: value.range.from, lte: value.range.to } }]
          : []),
      ],
    },
    select: assignmentSelect,
    orderBy: [
      value.sortField === "code"
        ? { Tbl_RFID_Tags: { RFIDTagCode: dir } }
        : { TrayNo: dir },
      { ID: "asc" },
    ],
  });
  const timelines = await findPhaseTimelines(
    prisma,
    rows.map(({ ID }) => ID),
  );
  const choices = rows.map((row) => {
    const timeline = timelines.get(row.ID);
    const current = currentPhase(
      timeline?.activeAssignmentId === row.ID
        ? timeline
        : { ambiguousIdentity: true },
    );
    const selectable =
      timeline?.activeAssignmentId === row.ID &&
      canOperate(phase, value.kind, current);
    const history = timeline?.[phase];
    return {
      id: row.ID,
      number: row.TrayNo,
      code: row.Tbl_RFID_Tags?.RFIDTagCode ?? null,
      room: history?.record?.roomId
        ? history.record.roomName?.trim() || "بدون نام"
        : null,
      current,
      selectable,
      blockedReason: selectable
        ? null
        : timeline?.activeAssignmentId !== row.ID
          ? "تخصیص فعال و یکتای سینی معتبر نیست."
          : operationIssue(phase, value.kind, current),
    };
  });
  return {
    choices,
    visible: choices.filter(({ current }) =>
      visibleInFilter(phase, value.kind, current, value.filter),
    ),
  };
}
