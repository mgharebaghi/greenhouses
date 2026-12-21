"use server";
import { Prisma } from "@/app/generated/prisma/client";
import { actionError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";
import { prisma } from "@/server/db/prisma";
import { recordIdSchema, parseInput } from "@/shared/validation/input";
import { normalizeSearch } from "@/shared/table/data";
import { z } from "zod";
import { unstable_rethrow } from "next/navigation";
import {
  canSelectTray,
  rangeSchema,
  healingStatus,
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
  traySearch,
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
  status: healingStatus.nullable(),
  sortField: z
    .enum(["order", "number", "code", "room", "input", "output"])
    .nullable(),
  sortOrder: direction,
});
type TableInput = z.infer<typeof tableInput>;
const trayInput = z.strictObject({
  range: rangeSchema.optional(),
  ...paging,
  orderId: recordIdSchema,
  sortField: z.enum(["number", "code"]).nullable(),
  sortOrder: direction,
});
const selectionInput = z.strictObject({
  orderId: recordIdSchema,
  search,
  range: rangeSchema.optional(),
  kind: z.enum(["entry", "exit"]).optional(),
});

const gridSelect = {
  ...historySelect,
  Tbl_NurseryRoom: { select: roomSelect },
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
}: TableInput): Prisma.Tbl_HealingWhereInput {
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
                  { OutputDate: { lt: prisma.tbl_Healing.fields.InputDate } },
                ],
              }
            : {},
    ],
  };
}

// Keep filtering and counting ahead of pagination, including computed display values.
async function searchHistory(value: TableInput, terms: string[]) {
  const columns = {
    order: Prisma.sql`OrderCode`,
    number: Prisma.sql`TrayNo`,
    code: Prisma.sql`RFIDTagCode`,
    room: Prisma.sql`NurseryRoomName`,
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
    ID: number;
    NurseryRoomID: number | null;
    InputDate: Date | null;
    OutputDate: Date | null;
    OrderCode: string | null;
    TrayNo: number | null;
    RFIDTagCode: string | null;
    NurseryRoomName: string | null;
    stateKey: z.infer<typeof healingStatus>;
    total: number;
  };
  const rows = await prisma.$queryRaw<Match[]>(Prisma.sql`
    WITH records AS (
      SELECT h.ID,h.NurseryRoomID,h.InputDate,h.OutputDate,o.OrderCode,a.TrayNo,t.RFIDTagCode,
        r.NurseryRoomName, ${dates} AS dateText,
        CASE WHEN o.ID IS NULL OR t.ID IS NULL OR a.TrayNo IS NULL OR a.TrayNo < 0
          OR h.NurseryRoomID IS NULL OR h.InputDate IS NULL OR h.OutputDate < h.InputDate THEN N'invalid'
          WHEN h.OutputDate IS NULL THEN N'inside' ELSE N'outside' END AS stateKey
      FROM Tbl_Healing h
      LEFT JOIN Tbl_OrderTrayRFID a ON a.ID=h.Tray_RFID_ID
      LEFT JOIN Tbl_Orders o ON o.ID=a.OrderId
      LEFT JOIN Tbl_RFID_Tags t ON t.ID=a.RFID_Id
      LEFT JOIN Tbl_NurseryRoom r ON r.ID=h.NurseryRoomID
    ), indexedRows AS (
      SELECT *, TRANSLATE(CONCAT(OrderCode,N' ',TrayNo,N' ',RFIDTagCode,N' ',
        CASE WHEN NurseryRoomID IS NULL THEN N'' ELSE COALESCE(NULLIF(TRIM(NurseryRoomName),N''),N'بدون نام') END,
        N' ',dateText,N' ', CASE stateKey WHEN N'inside' THEN ${normalizeSearch(statusLabels.inside)}
          WHEN N'outside' THEN ${normalizeSearch(statusLabels.outside)} ELSE ${normalizeSearch(statusLabels.invalid)} END),
        N'۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩يىك',N'01234567890123456789ییک') AS searchable
      FROM records
    )
    SELECT ID,NurseryRoomID,InputDate,OutputDate,OrderCode,TrayNo,RFIDTagCode,NurseryRoomName,stateKey,
      COUNT(*) OVER() AS total
    FROM indexedRows WHERE ${Prisma.join(conditions, " AND ")}
    ORDER BY ${ordering} OFFSET ${(value.page - 1) * value.pageSize} ROWS FETCH NEXT ${value.pageSize} ROWS ONLY
  `);
  return {
    status: "ok" as const,
    total: rows[0]?.total ?? 0,
    rows: rows.map((row) => ({
      id: row.ID,
      roomId: row.NurseryRoomID,
      input: day(row.InputDate),
      output: day(row.OutputDate),
      order: row.OrderCode,
      number: row.TrayNo,
      code: row.RFIDTagCode,
      room: row.NurseryRoomID ? roomLabel(row) : null,
      state: row.stateKey,
    })),
  };
}

export async function listHealing(input: unknown) {
  try {
    await requireSession();
    const value = parseInput(tableInput, input);
    const terms = [
      ...new Set(normalizeSearch(value.search).split(/\s+/).filter(Boolean)),
    ];
    if (terms.length) return await searchHistory(value, terms);
    const where = gridWhere(value);
    const dir = value.sortOrder ?? "asc";
    const orderBy: Record<
      NonNullable<TableInput["sortField"]>,
      Prisma.Tbl_HealingOrderByWithRelationInput
    > = {
      order: { Tbl_OrderTrayRFID: { Tbl_Orders: { OrderCode: dir } } },
      number: { Tbl_OrderTrayRFID: { TrayNo: dir } },
      code: { Tbl_OrderTrayRFID: { Tbl_RFID_Tags: { RFIDTagCode: dir } } },
      room: { Tbl_NurseryRoom: { NurseryRoomName: dir } },
      input: { InputDate: dir },
      output: { OutputDate: dir },
    };
    const [rows, total] = await Promise.all([
      prisma.tbl_Healing.findMany({
        where,
        select: gridSelect,
        skip: (value.page - 1) * value.pageSize,
        take: value.pageSize,
        orderBy: value.sortField
          ? [orderBy[value.sortField], { ID: "desc" }]
          : { ID: "desc" },
      }),
      prisma.tbl_Healing.count({ where }),
    ]);
    return {
      status: "ok" as const,
      total,
      rows: rows.map((row) => ({
        ...historyOf(row),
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
    return actionError(error, "دریافت سوابق گیرایی و سازگاری انجام نشد.");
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

export async function listHealingTrays(input: unknown) {
  try {
    await requireSession();
    const value = parseInput(trayInput, input);
    const where = {
      AND: [
        eligibleAssignments(value.orderId),
        traySearch(value.search),
        ...(value.range
          ? [{ TrayNo: { gte: value.range.from, lte: value.range.to } }]
          : []),
      ],
    };
    const dir = value.sortOrder ?? "asc";
    const [rows, stats] = await Promise.all([
      prisma.tbl_OrderTrayRFID.findMany({
        where,
        skip: (value.page - 1) * value.pageSize,
        take: value.pageSize,
        orderBy: [
          value.sortField === "code"
            ? { Tbl_RFID_Tags: { RFIDTagCode: dir } }
            : { TrayNo: dir },
          { ID: "asc" },
        ],
        select: {
          ...assignmentSelect,
          Tbl_Healing: {
            select: {
              ...historySelect,
              Tbl_NurseryRoom: { select: roomSelect },
            },
            take: 2,
            orderBy: { ID: "asc" },
          },
        },
      }),
      prisma.tbl_OrderTrayRFID.aggregate({
        where,
        _count: true,
        _min: { TrayNo: true },
        _max: { TrayNo: true },
      }),
    ]);
    return {
      status: "ok" as const,
      total: stats._count,
      bounds:
        stats._min.TrayNo === null || stats._max.TrayNo === null
          ? null
          : { from: stats._min.TrayNo, to: stats._max.TrayNo },
      rows: rows.map((row) => {
        const [entry, other] = row.Tbl_Healing;
        return {
          id: row.ID,
          number: row.TrayNo,
          code: row.Tbl_RFID_Tags?.RFIDTagCode ?? null,
          room:
            !other && entry?.Tbl_NurseryRoom
              ? roomLabel(entry.Tbl_NurseryRoom)
              : null,
          state: other
            ? ("conflict" as const)
            : entry
              ? statusOf(historyOf(entry))
              : ("new" as const),
        };
      }),
    };
  } catch (error) {
    return actionError(error, "دریافت سینی‌های سفارش انجام نشد.");
  }
}

export async function selectHealingTrays(input: unknown) {
  try {
    await requireSession();
    const { orderId, search, range, kind } = parseInput(selectionInput, input);
    const rows = await prisma.tbl_OrderTrayRFID.findMany({
      where: {
        AND: [
          eligibleAssignments(orderId),
          range
            ? { TrayNo: { gte: range.from, lte: range.to } }
            : traySearch(search),
        ],
      },
      select: {
        ID: true,
        ...(kind
          ? {
              Tbl_Healing: {
                select: historySelect,
                take: 2,
              },
            }
          : {}),
      },
      orderBy: { ID: "asc" },
    });
    if (!kind) return { status: "ok" as const, ids: rows.map((row) => row.ID) };
    const ids = rows
      .filter(({ Tbl_Healing: [entry, other] }) =>
        canSelectTray(
          kind,
          other ? "conflict" : entry ? statusOf(historyOf(entry)) : "new",
        ),
      )
      .map((row) => row.ID);
    return { status: "ok" as const, ids, skipped: rows.length - ids.length };
  } catch (error) {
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
    return actionError(error, "دریافت بازهٔ شمارهٔ سینی‌ها انجام نشد.");
  }
}
