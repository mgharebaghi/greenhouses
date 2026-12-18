"use server";
import { requireSession } from "@/server/auth/require-session";
import { actionError, readError } from "@/server/actions/errors";
import { prisma } from "@/server/db/prisma";
import { serializableTransaction } from "@/server/db/transaction";
import { pageSize, rows } from "./list";
import { tagInput, types } from "../domain/tag";
import { stations, ticket, scanTime, gatewayUrl } from "./access";
export async function registry(page = 1, query = "") {
  try {
    const { id } = await requireSession();
    if (
      !Number.isSafeInteger(page) ||
      page < 1 ||
      page > 43000000 ||
      typeof query !== "string" ||
      query.length > 100
    )
      throw Error("Invalid query");
    const text = query.trim();
    const where = text
      ? {
          OR: [
            { RFIDTagCode: { contains: text.toUpperCase() } },
            { RFIDType: { contains: text } },
            { Status: { equals: text } },
          ],
        }
      : {};
    const [items, total] = await Promise.all([
      rows(where, (page - 1) * pageSize, pageSize),
      prisma.tbl_RFIDs.count({ where }),
    ]);
    return { rows: items, total, stations: stations(id), page, pageSize };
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
export async function tagExists(code: string) {
  await requireSession();
  if (typeof code !== "string" || !/^(?:[0-9A-F]{2}){1,50}$/.test(code))
    throw Error("Invalid EPC");
  return !!(await prisma.tbl_RFIDs.findFirst({
    where: { RFIDTagCode: code },
    select: { ID: true },
  }));
}
export async function scanTicket(station: string) {
  const { id } = await requireSession();
  if (!stations(id).includes(station)) throw Error("ایستگاه مجاز نیست");
  return { ticket: ticket(id, station), url: gatewayUrl() };
}
export async function registerTag(input: unknown) {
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
    const { code, kind, status, receipt } = parsed.data;
    const last = receipt ? scanTime(receipt, id, code) : null;
    if (receipt && (!last || kind !== types[0]))
      return {
        status: "error" as const,
        message: "تأیید خواندن معتبر نیست. تگ را دوباره بخوانید.",
      };
    const created = await serializableTransaction(async (tx) => {
      if (
        await tx.tbl_RFIDs.findFirst({
          where: { RFIDTagCode: code },
          select: { ID: true },
        })
      )
        return false;
      const saved = await tx.tbl_RFIDs.create({
        data: {
          RFIDTagCode: code,
          Status: status,
          RFIDType: kind,
          DateAdded: new Date(),
          LastScannedAt: last,
        },
        select: { ID: true },
      });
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
    if (!created) return duplicate;

    return { status: "ok" as const, message: "تگ ثبت شد." };
  } catch (e) {
    if ((e as { code?: string })?.code === "P2002") return duplicate;
    return actionError(e);
  }
}
