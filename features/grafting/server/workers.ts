import "server-only";
import type { Prisma } from "@/app/generated/prisma";
import { resolveRegistryReference } from "@/features/people/server/registry";
import { InputValidationError } from "@/shared/validation/input";

export async function resolveWorkerIds(
  tx: Prisma.TransactionClient,
  workers: { PersonID: number }[] = [],
  savedIds: number[] = [],
) {
  const result = new Set<number>();
  for (const [index, worker] of workers.entries()) {
    // Negative values are historical references carried by the edit form only.
    const field = "Workers." + index + ".PersonID";
    const id =
      worker.PersonID > 0
        ? await resolveRegistryReference(tx, worker.PersonID, {
            kind: "natural",
            field,
          })
        : -worker.PersonID;
    if (worker.PersonID < 0 && !savedIds.includes(id)) {
      throw new InputValidationError({
        [field]: ["پیوندزن را از فهرست اشخاص حقیقی انتخاب کنید."],
      });
    }
    if (result.has(id))
      throw new InputValidationError({
        [field]: ["هر پیوندزن فقط یک بار انتخاب شود."],
      });
    result.add(id);
  }
  return [...result];
}
