"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@/app/generated/prisma/client";
import { statuses as tagStatuses } from "@/features/rfid/domain/tag";
import { actionError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";
import { prisma } from "@/server/db/prisma";
import { serializableTransaction } from "@/server/db/transaction";
import { normalizeSearch } from "@/shared/table/data";
import {
  assigned,
  unassigned,
  assignmentInput,
  assignmentListInput,
  maxOrderTags,
  trayNumber,
} from "../domain/rfid-assignment";
import { activeOrderTag, hasUnresolvedTagHistory } from "./rfid-policy";

const pageSize = 24;
const [activeTagStatus] = tagStatuses;
const epcWhitespace =
  "\u0009\u000A\u000B\u000C\u000D\u0020\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF";
const unavailable = "سفارش پیدا نشد یا دسترسی به آن مجاز نیست.";

type Row = {
  id: number;
  code: string | null;
  kind: string | null;
  status: string | null;
  number: number | null;
  own: boolean;
  state: "free" | "current" | "other" | "conflict";
  orderCode: string | null;
  selectable: boolean;
};

function checkOrder(orderId: number, db: Prisma.TransactionClient = prisma) {
  // Orders and the RFID registry both use the authenticated internal operator policy.
  return db.tbl_Orders.findUnique({
    where: { ID: orderId },
    select: { ID: true },
  });
}

function listing(orderId: number, query: string) {
  return Prisma.sql`
    WITH tags AS (
      SELECT t.ID AS id, t.RFIDTagCode AS code, t.RFIDType AS kind, t.Status AS status,
        CASE WHEN epc.value <> '' AND epc.value COLLATE Latin1_General_100_BIN2 NOT LIKE '%[^0-9]%'
          THEN TRY_CONVERT(int, CASE WHEN digits.startAt = 0 THEN N'0'
            ELSE SUBSTRING(epc.value, digits.startAt, 100) END) END AS number,
        CASE WHEN h.unresolved > 0 OR h.activeCount > 1 THEN N'conflict'
          WHEN h.activeOrder = ${orderId} THEN N'current'
          WHEN h.activeCount = 1 THEN N'other' ELSE N'free' END AS state,
        otherOrder.OrderCode AS orderCode,
        CAST(COALESCE(h.own, 0) AS bit) AS own
      FROM Tbl_RFID_Tags AS t
      CROSS APPLY (VALUES (TRIM(CAST(${epcWhitespace} AS nvarchar(32)) FROM t.RFIDTagCode))) AS epc(value)
      CROSS APPLY (VALUES (PATINDEX('%[^0]%', COALESCE(epc.value, '') COLLATE Latin1_General_100_BIN2))) AS digits(startAt)
      OUTER APPLY (
        SELECT SUM(CASE WHEN a.Status = ${assigned} AND a.UnassignedAt IS NULL
                    AND a.AssignedAt IS NOT NULL AND a.OrderId > 0 AND a.TrayNo >= 0 THEN 1 ELSE 0 END) AS activeCount,
               MAX(CASE WHEN a.Status = ${assigned} AND a.UnassignedAt IS NULL
                    AND a.AssignedAt IS NOT NULL AND a.OrderId > 0 AND a.TrayNo >= 0 THEN a.OrderId END) AS activeOrder,
               MAX(CASE WHEN a.Status = ${assigned} AND a.UnassignedAt IS NULL
                    AND a.AssignedAt IS NOT NULL AND a.OrderId = ${orderId} AND a.TrayNo >= 0 THEN 1 ELSE 0 END) AS own,
               SUM(CASE WHEN a.AssignedAt IS NOT NULL AND a.OrderId > 0 AND a.TrayNo >= 0 AND (
                    (a.Status = ${assigned} AND a.UnassignedAt IS NULL)
                    OR (a.Status = ${unassigned} AND a.UnassignedAt >= a.AssignedAt)
                 ) THEN 0 ELSE 1 END) AS unresolved
        FROM Tbl_OrderTrayRFID a WHERE a.RFID_Id = t.ID
      ) AS h
      LEFT JOIN Tbl_Orders otherOrder ON otherOrder.ID = h.activeOrder AND otherOrder.ID <> ${orderId}
      WHERE (${query} = '' OR CHARINDEX(${query}, t.RFIDTagCode COLLATE Latin1_General_100_CI_AS) > 0)
    )
  `;
}

const filters = {
  available: Prisma.sql`(own = 1 OR state = N'free')`,
  all: Prisma.sql`1 = 1`,
  free: Prisma.sql`state = N'free'`,
  current: Prisma.sql`own = 1`,
  other: Prisma.sql`state = N'other'`,
  inactive: Prisma.sql`(status IS NULL OR status <> ${activeTagStatus})`,
};

const selectable = Prisma.sql`(own = 1 OR (state = N'free' AND status = ${activeTagStatus} AND number IS NOT NULL))`;
const activeSelection = { ID: true, RFID_Id: true, TrayNo: true } as const;

export async function listOrderTags(input: unknown) {
  try {
    await requireSession();
    const parsed = assignmentListInput.safeParse(input);
    if (!parsed.success)
      return {
        status: "error" as const,
        message: "فیلترهای جست‌وجو معتبر نیستند.",
      };
    const { orderId, query, filter, page, descending, check } = parsed.data;
    if (!(await checkOrder(orderId)))
      return { status: "error" as const, message: unavailable };
    const direction = descending ? Prisma.sql`DESC` : Prisma.sql`ASC`;
    const [rows, current, eligible] = await Promise.all([
      prisma.$queryRaw<Row[]>(Prisma.sql`
        ${listing(orderId, normalizeSearch(query))}
        SELECT id, code, kind, status, number, state, orderCode, own,
          CAST(CASE WHEN ${selectable} THEN 1 ELSE 0 END AS bit) AS selectable
        FROM tags WHERE ${filters[filter]}
        ORDER BY CASE WHEN number IS NULL THEN 1 ELSE 0 END, number ${direction},
          code COLLATE Latin1_General_100_BIN2 ASC, id ASC
        OFFSET ${(page - 1) * pageSize} ROWS FETCH NEXT ${pageSize + 1} ROWS ONLY`),
      prisma.tbl_OrderTrayRFID.findMany({
        where: { ...activeOrderTag, OrderId: orderId },
        select: activeSelection,
        take: maxOrderTags + 1,
        orderBy: { ID: "asc" },
      }),
      check?.length
        ? prisma.$queryRaw<{ id: number }[]>(Prisma.sql`
            ${listing(orderId, "")}
            SELECT id FROM tags WHERE id IN (${Prisma.join(check)}) AND ${selectable}`)
        : [],
    ]);
    if (current.length > maxOrderTags)
      return {
        status: "error" as const,
        message: "تعداد تگ‌های فعلی سفارش از حد مدیریت گروهی بیشتر است.",
      };
    return {
      status: "ok" as const,
      rows: rows.slice(0, pageSize),
      hasMore: rows.length > pageSize,
      current,
      conflicts:
        check?.filter((id) => !eligible.some((row) => row.id === id)) ?? [],
    };
  } catch (error) {
    return actionError(error, "دریافت تگ‌های سفارش انجام نشد.");
  }
}

export async function selectMatchingOrderTags(input: unknown) {
  try {
    await requireSession();
    const parsed = assignmentListInput.safeParse(input);
    if (!parsed.success)
      return {
        status: "error" as const,
        message: "فیلترهای جست‌وجو معتبر نیستند.",
      };
    const { orderId, query, filter } = parsed.data;
    if (!(await checkOrder(orderId)))
      return { status: "error" as const, message: unavailable };
    const ids = await prisma.$queryRaw<{ id: number }[]>(Prisma.sql`
      ${listing(orderId, normalizeSearch(query))}
      SELECT TOP (${maxOrderTags + 1}) id FROM tags
      WHERE (${filters[filter]}) AND ${selectable} ORDER BY id`);
    if (ids.length > maxOrderTags)
      return {
        status: "error" as const,
        message: "نتایج زیاد است. جست‌وجو را محدودتر کنید.",
      };
    return { status: "ok" as const, ids: ids.map(({ id }) => id) };
  } catch (error) {
    return actionError(error, "انتخاب گروهی انجام نشد.");
  }
}

export async function saveOrderTags(input: unknown) {
  try {
    await requireSession();
    const parsed = assignmentInput.safeParse(input);
    if (!parsed.success)
      return {
        status: "error" as const,
        message: "انتخاب تگ‌ها معتبر نیست یا از حد مجاز بیشتر است.",
      };
    const { orderId, expected, selected } = parsed.data;
    const result = await serializableTransaction(async (tx) => {
      if (!(await checkOrder(orderId, tx))) return unavailable;
      const current = await tx.tbl_OrderTrayRFID.findMany({
        where: { ...activeOrderTag, OrderId: orderId },
        select: activeSelection,
        take: maxOrderTags + 1,
        orderBy: { ID: "asc" },
      });
      const expectedIds = new Set(expected);
      if (
        current.length !== expected.length ||
        current.some(({ ID }) => !expectedIds.has(ID))
      )
        return "تخصیص‌های این سفارش تغییر کرده‌اند. اطلاعات را تازه کنید و دوباره بررسی کنید.";

      const wanted = new Set(selected);
      const present = new Set(current.map(({ RFID_Id }) => RFID_Id));
      const remove = current
        .filter(({ RFID_Id }) => RFID_Id !== null && !wanted.has(RFID_Id))
        .map(({ ID }) => ID);
      const add = selected.filter((id) => !present.has(id));
      const numbers = new Set(
        current
          .filter(({ RFID_Id }) => RFID_Id !== null && wanted.has(RFID_Id))
          .map(({ TrayNo }) => TrayNo),
      );
      const tags = add.length
        ? await tx.tbl_RFIDs.findMany({
            where: { ID: { in: add } },
            select: { ID: true, RFIDTagCode: true, Status: true },
          })
        : [];
      if (tags.length !== add.length) return "یکی از تگ‌ها دیگر موجود نیست.";
      if (
        add.length &&
        (await tx.tbl_OrderTrayRFID.findFirst({
          where: { RFID_Id: { in: add }, ...hasUnresolvedTagHistory(tx) },
          select: { ID: true },
        }))
      )
        return "یکی از تگ‌ها تخصیص فعال یا سابقهٔ ناسازگار دارد. فهرست را تازه کنید.";
      const now = new Date();
      const entries: Prisma.Tbl_OrderTrayRFIDCreateManyInput[] = [];
      for (const tag of tags) {
        const number = trayNumber(tag.RFIDTagCode);
        if (tag.Status !== activeTagStatus)
          return "تگ غیرفعال قابل تخصیص نیست.";
        if (number === null)
          return "EPC یکی از تگ‌ها شمارهٔ سینی ده‌دهی معتبر نیست.";
        if (numbers.has(number))
          return "شمارهٔ سینی حاصل از EPC در این سفارش تکراری است.";
        numbers.add(number);
        entries.push({
          OrderId: orderId,
          RFID_Id: tag.ID,
          TrayNo: number,
          AssignedAt: now,
          Status: assigned,
        });
      }
      if (remove.length)
        await tx.tbl_OrderTrayRFID.updateMany({
          where: { ...activeOrderTag, ID: { in: remove }, OrderId: orderId },
          data: { Status: unassigned, UnassignedAt: now },
        });
      for (let offset = 0; offset < entries.length; offset += 100)
        await tx.tbl_OrderTrayRFID.createMany({
          data: entries.slice(offset, offset + 100),
        });
      return null;
    });
    if (result) return { status: "error" as const, message: result };
    revalidatePath("/dashboard/orders");
    return { status: "ok" as const, message: "تخصیص تگ‌ها ذخیره شد." };
  } catch (error) {
    return actionError(
      error,
      "ذخیرهٔ تخصیص تگ‌ها انجام نشد. فهرست را تازه کنید و دوباره تلاش کنید.",
    );
  }
}
