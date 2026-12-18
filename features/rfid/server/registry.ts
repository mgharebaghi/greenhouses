"use server";
import { requireSession } from "@/server/auth/require-session";
import { actionError, readError } from "@/server/actions/errors";
import { prisma } from "@/server/db/prisma";
import { serializableTransaction } from "@/server/db/transaction";
import { revalidatePath } from "next/cache";
import { tagInput, types, type TagRow } from "../domain/tag";
import { stations, ticket, scanTime } from "./access";
export async function registry(): Promise<{
  rows: TagRow[];
  stations: string[];
}> {
  try {
    const { id } = await requireSession();
    const rows = await prisma.tbl_RFIDs.findMany({
      orderBy: { ID: "desc" },
      select: {
        ID: true,
        RFIDTagCode: true,
        RFIDType: true,
        Status: true,
        DateAdded: true,
        LastScannedAt: true,
      },
    });
    return {
      stations: stations(id),
      rows: rows.map((r) => ({
        ID: r.ID,
        code: r.RFIDTagCode ?? "",
        kind: r.RFIDType ?? "",
        status: r.Status ?? "",
        added: r.DateAdded?.toISOString() ?? "",
        last: r.LastScannedAt?.toISOString() ?? "",
      })),
    };
  } catch (e) {
    throw readError(e);
  }
}
export async function scanTicket(station: string) {
  const { id } = await requireSession();
  if (!stations(id).includes(station)) throw Error("ایستگاه مجاز نیست");
  return ticket(id, station);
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
      await tx.tbl_RFIDs.create({
        data: {
          RFIDTagCode: code,
          Status: status,
          RFIDType: kind,
          DateAdded: new Date(),
          LastScannedAt: last,
        },
        select: { ID: true },
      });
      return true;
    });
    if (!created) return duplicate;
    revalidatePath("/dashboard/rfid");
    return { status: "ok" as const, message: "تگ ثبت شد." };
  } catch (e) {
    if ((e as { code?: string })?.code === "P2002") return duplicate;
    return actionError(e);
  }
}
