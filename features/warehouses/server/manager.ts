import "server-only";
import { prisma } from "@/server/db/prisma";
import { resolveNaturalName } from "@/features/people/server/registry";

export function resolveManagerName(id: number | null | undefined) {
  return resolveNaturalName(prisma, id, "WarehouseManagerID");
}
