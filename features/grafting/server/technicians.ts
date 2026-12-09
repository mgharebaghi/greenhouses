import "server-only";
import type { Prisma } from "@/app/generated/prisma";
import { resolveRegistryReference } from "@/features/people/server/registry";

export function resolveTechnicianId(tx: Prisma.TransactionClient, id: number) {
  return resolveRegistryReference(tx, id, {
    kind: "natural",
    field: "TechnicianPersonID",
  });
}
