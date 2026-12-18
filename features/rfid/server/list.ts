import "server-only";
import { prisma } from "@/server/db/prisma";
import type { TagRow } from "../domain/tag";
import type { Prisma } from "@/app/generated/prisma";
export const pageSize = 50;
export async function rows(
  where: Prisma.Tbl_RFIDsWhereInput,
  skip: number,
  take: number,
): Promise<TagRow[]> {
  const result = await prisma.tbl_RFIDs.findMany({
    where,
    orderBy: { ID: "desc" },
    skip,
    take,
    select: {
      ID: true,
      RFIDTagCode: true,
      RFIDType: true,
      Status: true,
      DateAdded: true,
      LastScannedAt: true,
    },
  });
  return result.map((r) => ({
    ID: r.ID,
    code: r.RFIDTagCode ?? "",
    kind: r.RFIDType ?? "",
    status: r.Status ?? "",
    added: r.DateAdded?.toISOString() ?? "",
    last: r.LastScannedAt?.toISOString() ?? "",
  }));
}
