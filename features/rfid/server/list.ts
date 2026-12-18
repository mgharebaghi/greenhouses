import "server-only";
import { prisma } from "@/server/db/prisma";
import type { TagRow } from "../domain/tag";
import type { Prisma } from "@/app/generated/prisma";
const sortColumns = {
  code: "RFIDTagCode",
  kind: "RFIDType",
  status: "Status",
  added: "DateAdded",
  last: "LastScannedAt",
} as const;
function orderBy(
  field: string | null,
  order: "asc" | "desc" | null,
):
  | Prisma.Tbl_RFIDsOrderByWithRelationInput
  | Prisma.Tbl_RFIDsOrderByWithRelationInput[] {
  if (field === null && order === null) return { ID: "desc" };
  if (
    typeof field !== "string" ||
    !Object.hasOwn(sortColumns, field) ||
    (order !== "asc" && order !== "desc")
  )
    throw Error("Invalid RFID sort");
  return [
    { [sortColumns[field as keyof typeof sortColumns]]: order },
    { ID: "desc" },
  ];
}
export async function rows(
  where: Prisma.Tbl_RFIDsWhereInput,
  skip: number,
  take: number,
  field: string | null = null,
  order: "asc" | "desc" | null = null,
): Promise<TagRow[]> {
  const result = await prisma.tbl_RFIDs.findMany({
    where,
    orderBy: orderBy(field, order),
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
