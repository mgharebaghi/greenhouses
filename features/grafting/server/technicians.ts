import "server-only";
import type { Prisma } from "@/app/generated/prisma";
import { requirePersonId } from "@/features/people/server/registry";

export function resolveTechnicianId(tx: Prisma.TransactionClient, id: number) {
  return requirePersonId(tx, id, {
    kind: "natural",
    field: "TechnicianPersonID",
  });
}
