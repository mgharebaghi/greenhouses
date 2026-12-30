import "server-only";
import { personDisplayName } from "@/features/people/domain/name";
import {
  loadRegistryOptions,
  personNameSelect,
} from "@/features/people/server/registry";
import { phaseDetails, trayPhases, type TrayPhase } from "../domain/phase";
import { Prisma } from "@/app/generated/prisma/client";
import { actionError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";
import { prisma } from "@/server/db/prisma";
import { recordIdSchema, parseInput } from "@/shared/validation/input";
import { normalizeSearch } from "@/shared/table/data";
import { z } from "zod";
import { unstable_rethrow } from "next/navigation";
import {
  combineDateLimits,
  currentPhase,
  canOperate,
  hasLaterHistory,
  trayFilters,
  dateIssue,
  dateLimits,
  type Timeline,
} from "../domain/timeline";
import { readIdBatches } from "@/server/db/id-batches";
import { loadTrayChoices } from "./selectable-trays";
import { findPhaseTimelines } from "./phase-blocks";
import {
  rangeSchema,
  selectionShape,
  phaseStatus,
  statusOf,
  statusLabels,
} from "../domain/operation";
import {
  assignmentSelect,
  eligibleAssignments,
  historyOf,
  historySelect,
  roomLabel,
  roomSelect,
  day,
  validEntries,
} from "./queries";

const search = z.string().max(100);
const paging = {
  page: z.number().int().min(1).max(1_000_000),
  pageSize: z.number().int().min(1).max(100),
  search,
};
const direction = z.enum(["asc", "desc"]).nullable();
const tableInput = z.strictObject({
  ...paging,
  roomId: recordIdSchema.nullable(),
  status: phaseStatus.nullable(),
  sortField: z
    .enum(["order", "number", "code", "room", "technician", "input", "output"])
    .nullable(),
  sortOrder: direction,
});
type TableInput = z.infer<typeof tableInput>;
const trayInput = z.strictObject({
  range: rangeSchema.optional(),
  filter: z.enum(trayFilters).default("default"),
  ...paging,
  orderId: recordIdSchema,
  kind: z.enum(["entry", "exit"]).default("entry"),
  sortField: z.enum(["number", "code"]).nullable(),
  sortOrder: direction,
});
const dateLimitsInput = z.strictObject({
  ...selectionShape,
  phase: z.enum(trayPhases),
  kind: z.enum(["entry", "exit"]),
});
const selectionInput = z.strictObject({
  orderId: recordIdSchema,
  search,
  range: rangeSchema.optional(),
  filter: z.enum(trayFilters).default("default"),
  kind: z.enum(["entry", "exit"]).default("entry"),
});

const gridSelect = {
  ...historySelect,
  Tbl_NurseryRoom: { select: roomSelect },
  Tbl_People_Companies: { select: personNameSelect },
  Tbl_OrderTrayRFID: {
    select: {
      ...assignmentSelect,
      Tbl_Orders: { select: { ID: true, OrderCode: true } },
    },
  },
} as const;

function gridWhere({
  roomId,
  status,
}: TableInput): Prisma.Tbl_HealingPhaseWhereInput {
  return {
    AND: [
      roomId ? { NurseryRoomID: roomId } : {},
      status === "inside"
        ? { ...validEntries(), OutputDate: null }
        : status === "outside"
          ? { ...validEntries(), OutputDate: { not: null } }
          : status === "invalid"
            ? {
                OR: [
                  { NurseryRoomID: null },
                  { Tbl_OrderTrayRFID: { is: null } },
                  {
                    Tbl_OrderTrayRFID: {
                      OR: [
                        { OrderId: null },
                        { OrderId: { lte: 0 } },
                        { RFID_Id: null },
                        { RFID_Id: { lte: 0 } },
                        { TrayNo: null },
                        { TrayNo: { lt: 0 } },
                      ],
                    },
                  },
                  { InputDate: null },
                  {
                    OutputDate: {
                      lt: prisma.tbl_HealingPhase.fields.InputDate,
                    },
                  },
                ],
              }
            : {},
    ],
  };
}

// Keep filtering and counting ahead of pagination, including computed display values.
function historyContext(phase: TrayPhase, timeline?: Timeline) {
  const current = currentPhase(timeline ?? { ambiguousIdentity: true });
  return {
    current,
    blockedBy: [] as TrayPhase[],
    outputLocked: hasLaterHistory(phase, timeline ?? {}),
    limits: dateLimits(phase, timeline),
  };
}

async function searchHistory(
  phase: TrayPhase,
  value: TableInput,
  terms: string[],
) {
  const columns = {
    order: Prisma.sql`OrderCode`,
    number: Prisma.sql`TrayNo`,
    code: Prisma.sql`RFIDTagCode`,
    room: Prisma.sql`NurseryRoomName`,
    technician: Prisma.sql`TechnicianName`,
    input: Prisma.sql`InputDate`,
    output: Prisma.sql`OutputDate`,
  };
  const direction =
    value.sortOrder === "desc" ? Prisma.sql`DESC` : Prisma.sql`ASC`;
  const ordering = value.sortField
    ? Prisma.sql`${columns[value.sortField]} ${direction}, ID DESC`
    : Prisma.sql`ID DESC`;
  // Avoid SQL Server's date formatting work for text-only searches.
  const dates = terms.some((term) => /^[0-9/]+$/.test(term))
    ? Prisma.sql`
    CONCAT(CONVERT(char(10),h.InputDate,111),N' ',CONVERT(char(10),h.OutputDate,111),N' ',
      FORMAT(h.InputDate,'yyyy/MM/dd','fa-IR'),N' ',FORMAT(h.OutputDate,'yyyy/MM/dd','fa-IR'))`
    : Prisma.sql`N''`;
  const conditions = terms.map(
    (term) =>
      Prisma.sql`CHARINDEX(${term}, searchable COLLATE Persian_100_CI_AI)>0`,
  );
  if (value.status) conditions.push(Prisma.sql`stateKey = ${value.status}`);
  if (value.roomId)
    conditions.push(Prisma.sql`NurseryRoomID = ${value.roomId}`);
  type Match = {
    ID: number | null;
    Tray_RFID_ID: number | null;
    TechnicianID: number | null;
    TechnicianName: string | null;
    NurseryRoomID: number | null;
    InputDate: Date | null;
    OutputDate: Date | null;
    OrderCode: string | null;
    TrayNo: number | null;
    RFIDTagCode: string | null;
    NurseryRoomName: string | null;
    stateKey: z.infer<typeof phaseStatus>;
    total: number;
  };
  const source = {
    healing: Prisma.sql`Tbl_HealingPhase`,
    germination: Prisma.sql`Tbl_GerminationPhase`,
    cooling: Prisma.sql`Tbl_CoolingPhase`,
  }[phase];
  const room =
    phase === "healing"
      ? Prisma.sql`h.NurseryRoomID,r.NurseryRoomName`
      : Prisma.sql`CAST(NULL AS int) AS NurseryRoomID,CAST(NULL AS nvarchar(100)) AS NurseryRoomName`;
  const joinRoom =
    phase === "healing"
      ? Prisma.sql`LEFT JOIN Tbl_NurseryRoom r ON r.ID=h.NurseryRoomID`
      : Prisma.sql``;
  const missingRoom =
    phase === "healing" ? Prisma.sql`OR h.NurseryRoomID IS NULL` : Prisma.sql``;
  const conditionsSql = conditions.length
    ? Prisma.join(conditions, " AND ")
    : Prisma.sql`1=1`;
  const rows = await prisma.$queryRaw<Match[]>(Prisma.sql`
    WITH records AS (
      SELECT h.ID,h.Tray_RFID_ID,${room},h.InputDate,h.OutputDate,o.OrderCode,a.TrayNo,t.RFIDTagCode,
        h.TechnicianID,
        NULLIF(CASE WHEN p.Legal=1 THEN TRIM(p.CompanyName)
          ELSE CONCAT_WS(N' ',NULLIF(TRIM(p.FirstName),N''),NULLIF(TRIM(p.LastName),N'')) END,N'') AS TechnicianName,
        ${dates} AS dateText,
        CASE WHEN o.ID IS NULL OR t.ID IS NULL OR a.TrayNo IS NULL OR a.TrayNo < 0
          ${missingRoom} OR h.InputDate IS NULL OR h.OutputDate < h.InputDate THEN N'invalid'
          WHEN h.OutputDate IS NULL THEN N'inside' ELSE N'outside' END AS stateKey
      FROM ${source} h
      LEFT JOIN Tbl_OrderTrayRFID a ON a.ID=h.Tray_RFID_ID
      LEFT JOIN Tbl_Orders o ON o.ID=a.OrderId
      LEFT JOIN Tbl_RFID_Tags t ON t.ID=a.RFID_Id
      LEFT JOIN Tbl_People_Companies p ON p.ID=h.TechnicianID
      ${joinRoom}
    ), indexedRows AS (
      SELECT *, TRANSLATE(CONCAT(OrderCode,N' ',TrayNo,N' ',RFIDTagCode,N' ',
        CASE WHEN NurseryRoomID IS NULL THEN N'' ELSE COALESCE(NULLIF(TRIM(NurseryRoomName),N''),N'بدون نام') END,
        N' ',TechnicianName,N' ',dateText,N' ', CASE stateKey WHEN N'inside' THEN ${normalizeSearch(phaseDetails(phase).inside)}
          WHEN N'outside' THEN ${normalizeSearch(statusLabels.outside)} ELSE ${normalizeSearch(statusLabels.invalid)} END),
        N'۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩يىك',N'01234567890123456789ییک') AS searchable
      FROM records
    ), filtered AS (
      SELECT * FROM indexedRows WHERE ${conditionsSql}
    ), paged AS (
      SELECT ID,Tray_RFID_ID,NurseryRoomID,InputDate,OutputDate,OrderCode,TrayNo,RFIDTagCode,NurseryRoomName,
        TechnicianID,TechnicianName,stateKey
      FROM filtered ORDER BY ${ordering}
      OFFSET ${(value.page - 1) * value.pageSize} ROWS FETCH NEXT ${value.pageSize} ROWS ONLY
    )
    SELECT paged.*, totals.total FROM (SELECT COUNT(*) AS total FROM filtered) totals
    LEFT JOIN paged ON 1=1
    ORDER BY ${ordering}
  `);
  const timelines = await findPhaseTimelines(
    prisma,
    rows.map((row) => row.Tray_RFID_ID),
  );
  return {
    status: "ok" as const,
    total: rows[0]?.total ?? 0,
    rows: rows.flatMap((row) =>
      row.ID === null
        ? []
        : [
            {
              id: row.ID,
              ...historyContext(phase, timelines.get(row.Tray_RFID_ID ?? 0)),
              technicianId: row.TechnicianID ?? null,
              technician: row.TechnicianName ?? null,
              roomId: row.NurseryRoomID,
              input: day(row.InputDate),
              output: day(row.OutputDate),
              order: row.OrderCode,
              number: row.TrayNo ?? null,
              code: row.RFIDTagCode,
              room: row.NurseryRoomID ? roomLabel(row) : null,
              state: row.stateKey,
            },
          ],
    ),
  };
}

export async function listPhase(phase: TrayPhase, input: unknown) {
  try {
    await requireSession();
    const value = parseInput(tableInput, input);
    const terms = [
      ...new Set(normalizeSearch(value.search).split(/\s+/).filter(Boolean)),
    ];
    if (
      phase !== "healing" &&
      (value.roomId !== null || value.sortField === "room")
    )
      return {
        status: "error" as const,
        message: "فیلتر اتاق ریکاوری برای این مرحله معتبر نیست.",
      };
    if (phase !== "healing" || terms.length || value.sortField === "technician")
      return await searchHistory(phase, value, terms);
    const where = gridWhere(value);
    const dir = value.sortOrder ?? "asc";
    const orderBy: Record<
      Exclude<TableInput["sortField"], null | "technician">,
      Prisma.Tbl_HealingPhaseOrderByWithRelationInput
    > = {
      order: { Tbl_OrderTrayRFID: { Tbl_Orders: { OrderCode: dir } } },
      number: { Tbl_OrderTrayRFID: { TrayNo: dir } },
      code: { Tbl_OrderTrayRFID: { Tbl_RFID_Tags: { RFIDTagCode: dir } } },
      room: { Tbl_NurseryRoom: { NurseryRoomName: dir } },
      input: { InputDate: dir },
      output: { OutputDate: dir },
    };
    const [rows, total] = await Promise.all([
      prisma.tbl_HealingPhase.findMany({
        where,
        select: gridSelect,
        skip: (value.page - 1) * value.pageSize,
        take: value.pageSize,
        orderBy: value.sortField
          ? [orderBy[value.sortField], { ID: "desc" }]
          : { ID: "desc" },
      }),
      prisma.tbl_HealingPhase.count({ where }),
    ]);
    const timelines = await findPhaseTimelines(
      prisma,
      rows.map((row) => row.Tbl_OrderTrayRFID?.ID ?? null),
    );
    return {
      status: "ok" as const,
      total,
      rows: rows.map((row) => ({
        ...historyOf(row),
        ...historyContext(phase, timelines.get(row.Tbl_OrderTrayRFID?.ID ?? 0)),
        technician: personDisplayName(row.Tbl_People_Companies) || null,
        order: row.Tbl_OrderTrayRFID?.Tbl_Orders?.OrderCode ?? null,
        number: row.Tbl_OrderTrayRFID?.TrayNo ?? null,
        code: row.Tbl_OrderTrayRFID?.Tbl_RFID_Tags?.RFIDTagCode ?? null,
        room: row.Tbl_NurseryRoom ? roomLabel(row.Tbl_NurseryRoom) : null,
        state:
          row.Tbl_OrderTrayRFID?.Tbl_Orders?.ID &&
          row.Tbl_OrderTrayRFID.Tbl_RFID_Tags &&
          row.Tbl_OrderTrayRFID.TrayNo !== null &&
          row.Tbl_OrderTrayRFID.TrayNo >= 0
            ? statusOf(historyOf(row))
            : ("invalid" as const),
      })),
    };
  } catch (error) {
    unstable_rethrow(error);
    return actionError(
      error,
      `دریافت سوابق ${phaseDetails(phase).title} انجام نشد.`,
    );
  }
}

export async function listHealingRooms() {
  try {
    await requireSession();
    const rooms = await prisma.tbl_NurseryRoom.findMany({
      select: roomSelect,
      orderBy: [{ NurseryRoomName: "asc" }, { ID: "asc" }],
    });
    return {
      status: "ok" as const,
      rows: rooms.map((room) => ({
        value: room.ID,
        label: roomLabel(room),
      })),
    };
  } catch (error) {
    unstable_rethrow(error);
    return actionError(error, "دریافت اتاق‌های ریکاوری انجام نشد.");
  }
}

export async function listPhaseTrays(phase: TrayPhase, input: unknown) {
  try {
    await requireSession();
    const value = parseInput(trayInput, input);
    const { visible } = await loadTrayChoices(phase, value);
    let minimum: number | null = null;
    let maximum: number | null = null;
    for (const { number } of visible) {
      if (number === null) continue;
      minimum = minimum === null ? number : Math.min(minimum, number);
      maximum = maximum === null ? number : Math.max(maximum, number);
    }
    const offset = (value.page - 1) * value.pageSize;
    return {
      status: "ok" as const,
      total: visible.length,
      selectableTotal: visible.filter(({ selectable }) => selectable).length,
      bounds:
        minimum === null || maximum === null
          ? null
          : { from: minimum, to: maximum },
      rows: visible.slice(offset, offset + value.pageSize),
    };
  } catch (error) {
    unstable_rethrow(error);
    return actionError(error, "دریافت سینی‌های سفارش انجام نشد.");
  }
}

export async function selectPhaseTrays(phase: TrayPhase, input: unknown) {
  try {
    await requireSession();
    const value = parseInput(selectionInput, input);
    const { choices, visible } = await loadTrayChoices(phase, value);
    const ids = visible
      .filter(({ selectable }) => selectable)
      .map(({ id }) => id);
    return {
      status: "ok" as const,
      ids,
      skipped: visible.length - ids.length,
      blockedIds: choices
        .filter(({ selectable }) => !selectable)
        .map(({ id }) => id),
    };
  } catch (error) {
    unstable_rethrow(error);
    return actionError(error, "انتخاب گروهی انجام نشد.");
  }
}

export async function healingTrayBounds(input: unknown) {
  try {
    await requireSession();
    const orderId = parseInput(recordIdSchema, input);
    const { _min, _max } = await prisma.tbl_OrderTrayRFID.aggregate({
      where: eligibleAssignments(orderId),
      _min: { TrayNo: true },
      _max: { TrayNo: true },
    });
    return {
      status: "ok" as const,
      range:
        _min.TrayNo === null || _max.TrayNo === null
          ? null
          : { from: _min.TrayNo, to: _max.TrayNo },
    };
  } catch (error) {
    unstable_rethrow(error);
    return actionError(error, "دریافت بازهٔ شمارهٔ سینی‌ها انجام نشد.");
  }
}

export async function listPhaseTechnicians() {
  try {
    await requireSession();
    return {
      status: "ok" as const,
      rows: await loadRegistryOptions(prisma, "natural"),
    };
  } catch (error) {
    unstable_rethrow(error);
    return actionError(error, "دریافت فهرست تکنسین‌ها انجام نشد.");
  }
}

export async function readPhaseDateLimits(input: unknown) {
  try {
    await requireSession();
    const { orderId, assignmentIds, kind, phase } = parseInput(
      dateLimitsInput,
      input,
    );
    const rows = await readIdBatches(assignmentIds, (batch) =>
      prisma.tbl_OrderTrayRFID.findMany({
        where: { ...eligibleAssignments(orderId), ID: { in: batch } },
        select: { ID: true },
      }),
    );
    if (rows.length !== assignmentIds.length)
      return {
        blockedTrays: assignmentIds
          .filter((id) => !rows.some((row) => row.ID === id))
          .map((assignmentId) => ({ assignmentId, phases: [] as TrayPhase[] })),
        status: "error" as const,
        message:
          "تخصیص سینی‌های انتخابی تغییر کرده است. فهرست سینی‌ها را تازه کنید.",
      };
    const timelines = await findPhaseTimelines(prisma, assignmentIds);
    const blockedTrays = rows.flatMap(({ ID }) => {
      const timeline = timelines.get(ID);
      const current = currentPhase(timeline);
      return timeline?.activeAssignmentId !== ID ||
        !canOperate(phase, kind, current)
        ? [
            {
              assignmentId: ID,
              phases: current.kind === "active" ? [current.phase] : [],
            },
          ]
        : [];
    });
    if (blockedTrays.length)
      return {
        status: "error" as const,
        message: "وضعیت سینی‌های انتخابی تغییر کرده است. فهرست به‌روز می‌شود.",
        blockedTrays,
      };
    const perTray = rows.map(({ ID }) => {
      const timeline = timelines.get(ID);
      return dateLimits(
        phase,
        timeline,
        kind === "exit" ? (timeline?.[phase]?.firstEntry ?? null) : null,
      );
    });
    const existingEntryIssue =
      kind === "exit"
        ? perTray
            .map((limit) => dateIssue(limit, limit.earliestExit, null, "exit"))
            .find(Boolean)
        : null;
    if (existingEntryIssue)
      return { status: "error" as const, message: existingEntryIssue };
    return { status: "ok" as const, limits: combineDateLimits(perTray) };
  } catch (error) {
    unstable_rethrow(error);
    return actionError(error, "دریافت محدودهٔ تاریخ سینی‌ها انجام نشد.");
  }
}
