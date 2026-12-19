"use server";
import { requireSession } from "@/server/auth/require-session";
import { actionError, readError } from "@/server/actions/errors";
import { prisma } from "@/server/db/prisma";
import type { Prisma } from "@/app/generated/prisma";
import { serializableTransaction } from "@/server/db/transaction";
import { hasUnresolvedTagHistory } from "@/features/orders/server/rfid-policy";
import {
  normalizeSearch,
  visiblePage,
  type SortOrder,
} from "@/shared/table/data";
import { rows } from "./list";
import { tagInput, types } from "../domain/tag";
import {
  stations,
  ticket,
  scanTime,
  gatewayUrl,
  directoryTicket,
  isWindowsStation,
} from "./access";
export async function registry(
  page = 1,
  query = "",
  pageSize = 50,
  sortField: string | null = null,
  sortOrder: SortOrder = null,
) {
  try {
    const { id } = await requireSession();
    if (
      !Number.isSafeInteger(page) ||
      page < 1 ||
      page > 43000000 ||
      ![5, 10, 20, 50].includes(pageSize) ||
      typeof query !== "string" ||
      query.length > 100
    )
      throw Error("Invalid query");
    const text = normalizeSearch(query);
    const where = text
      ? {
          OR: [
            { RFIDTagCode: { contains: text.toUpperCase() } },
            { RFIDType: { contains: query.trim() } },
            { Status: { contains: text } },
          ],
        }
      : {};
    const [items, total] = await Promise.all([
      rows(where, (page - 1) * pageSize, pageSize, sortField, sortOrder),
      prisma.tbl_RFIDs.count({ where }),
    ]);
    const effectivePage = visiblePage(page, total, pageSize);
    return {
      rows:
        effectivePage === page
          ? items
          : await rows(
              where,
              (effectivePage - 1) * pageSize,
              pageSize,
              sortField,
              sortOrder,
            ),
      total,
      stations: stations(id),
      page: effectivePage,
      pageSize,
    };
  } catch (e) {
    throw readError(e);
  }
}
export async function exportTags(before?: number) {
  await requireSession();
  if (before !== undefined && !Number.isSafeInteger(before))
    throw Error("Invalid cursor");
  return rows(before === undefined ? {} : { ID: { lt: before } }, 0, 1000);
}
function validTagId(id: number) {
  return Number.isInteger(id) && id > 0 && id <= 2147483647;
}

export async function tagExists(code: string, tagId?: number) {
  await requireSession();
  if (
    typeof code !== "string" ||
    !/^(?:[0-9A-F]{2}){1,50}$/.test(code) ||
    (tagId !== undefined && !validTagId(tagId))
  )
    throw Error("Invalid EPC");
  return !!(await prisma.tbl_RFIDs.findFirst({
    where: {
      RFIDTagCode: code,
      ...(tagId === undefined ? {} : { ID: { not: tagId } }),
    },
    select: { ID: true },
  }));
}
export async function scanTicket(station: string) {
  const { id } = await requireSession();
  // The gateway also verifies ownership of dynamically paired stations.
  if (!isWindowsStation(station) && !stations(id).includes(station))
    throw Error("ایستگاه مجاز نیست");
  return { ticket: ticket(id, station), url: gatewayUrl() };
}
export async function stationDirectoryTicket() {
  const { id, username } = await requireSession();
  return { ticket: directoryTicket(id, username ?? ""), url: gatewayUrl() };
}

export async function registerTag(input: unknown) {
  return saveTag(input);
}

export async function updateTag(tagId: number, input: unknown) {
  if (!validTagId(tagId))
    return { status: "error" as const, message: "شناسه تگ معتبر نیست." };
  return saveTag(input, tagId);
}

export async function deleteTag(tagId: number) {
  try {
    await requireSession();
    if (!validTagId(tagId))
      return { status: "error" as const, message: "شناسه تگ معتبر نیست." };
    const deleted = await serializableTransaction(async (tx) => {
      if (
        await tx.tbl_OrderTrayRFID.findFirst({
          where: { RFID_Id: tagId },
          select: { ID: true },
        })
      )
        return false;
      await tx.tbl_RFIDs.delete({ where: { ID: tagId }, select: { ID: true } });
      return true;
    });
    if (!deleted)
      return {
        status: "error" as const,
        message: "این تگ سابقهٔ تخصیص به سفارش دارد و قابل حذف نیست.",
      };
    return { status: "ok" as const, message: "تگ حذف شد." };
  } catch (e) {
    return actionError(e);
  }
}

async function updateExistingTag(
  tx: Prisma.TransactionClient,
  tagId: number,
  data: { RFIDTagCode: string; Status: string; RFIDType: string },
  last: Date | null,
) {
  const where = { ID: tagId };
  const previous = await tx.tbl_RFIDs.findUniqueOrThrow({
    where,
    select: { RFIDTagCode: true, RFIDType: true },
  });
  if (
    previous.RFIDTagCode !== data.RFIDTagCode &&
    (await tx.tbl_OrderTrayRFID.findFirst({
      where: { RFID_Id: tagId, ...hasUnresolvedTagHistory(tx) },
      select: { ID: true },
    }))
  )
    return null;
  const sameTag =
    previous.RFIDTagCode?.toUpperCase() === data.RFIDTagCode &&
    previous.RFIDType === data.RFIDType;
  return tx.tbl_RFIDs.update({
    where,
    data: { ...data, ...(!sameTag || last ? { LastScannedAt: last } : {}) },
    select: { ID: true },
  });
}

async function saveTag(input: unknown, tagId?: number) {
  const duplicate = {
    status: "error" as const,
    message: "این کد تگ قبلاً ثبت شده است.",
  };
  try {
    const { id } = await requireSession();
    const parsed = tagInput.safeParse(input);
    if (!parsed.success)
      return {
        status: "error" as const,
        message: "کد تگ باید هگز، با طول زوج و حداکثر ۱۰۰ کاراکتر باشد.",
      };
    const { code, kind, status, receipt, directScan } = parsed.data;
    const gatewayScan =
      receipt === undefined ? null : scanTime(receipt, id, code);
    if (receipt !== undefined && (!gatewayScan || kind !== types[0]))
      return {
        status: "error" as const,
        message: "تأیید خواندن معتبر نیست. تگ را دوباره بخوانید.",
      };
    const now = new Date();
    const last =
      gatewayScan ?? (tagId === undefined || directScan ? now : null);
    const success = await serializableTransaction(async (tx) => {
      if (
        await tx.tbl_RFIDs.findFirst({
          where: {
            RFIDTagCode: code,
            ...(tagId === undefined ? {} : { ID: { not: tagId } }),
          },
          select: { ID: true },
        })
      )
        return false;
      const data = { RFIDTagCode: code, Status: status, RFIDType: kind };
      const saved =
        tagId === undefined
          ? await tx.tbl_RFIDs.create({
              data: { ...data, DateAdded: now, LastScannedAt: last },
              select: { ID: true },
            })
          : await updateExistingTag(tx, tagId, data, last);
      if (!saved) return null;
      const matches = await tx.tbl_RFIDs.findMany({
        where: { RFIDTagCode: code },
        select: { ID: true },
        take: 2,
      });
      if (matches.length !== 1 || matches[0].ID !== saved.ID)
        throw Object.assign(new Error("RFID verification failed"), {
          code: matches.length > 1 ? "P2002" : "VERIFY",
        });
      return true;
    });
    if (success === null)
      return {
        status: "error" as const,
        message:
          "برای تغییر EPC ابتدا تخصیص فعال تگ را آزاد کنید. سوابق ناسازگار هم باید ابتدا بررسی شوند.",
      };
    if (!success) return duplicate;

    return {
      status: "ok" as const,
      message: tagId === undefined ? "تگ ثبت شد." : "تغییرات تگ ذخیره شد.",
    };
  } catch (e) {
    if ((e as { code?: string })?.code === "P2002") return duplicate;
    return actionError(e);
  }
}
