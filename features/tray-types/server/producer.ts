import "server-only";
import type { Prisma } from "@/app/generated/prisma";
import { requirePersonId } from "@/features/people/server/registry";

export async function validateTrayProducer(
  tx: Prisma.TransactionClient,
  id: number | null,
) {
  if (id != null) {
    await requirePersonId(tx, id, { kind: "both", field: "ProducerID" });
  }
}
