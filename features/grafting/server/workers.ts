import "server-only";
import type { Prisma } from "@/app/generated/prisma";
import {
  naturalPersonWhere,
  resolveRegistryReference,
} from "@/features/people/server/registry";
import { InputValidationError } from "@/shared/validation/input";

function isGraftingPost(name: string | null | undefined) {
  return (
    name
      ?.normalize("NFKC")
      .replace(/[يى]/g, "ی")
      .replace(/[\s\u200c\u200d\u0640\u064b-\u065f]/g, "") === "پیوندزن"
  );
}

export async function getQualifiedWorkerIds(db: Prisma.TransactionClient) {
  const posts = await db.tbl_PeoplePosts.findMany({
    select: { ID: true, PostName: true },
  });
  const postIds = posts
    .filter((post) => isGraftingPost(post.PostName))
    .map((post) => post.ID);
  if (!postIds.length) return new Set<number>();

  const workers = await db.tbl_People_Companies.findMany({
    where: { ...naturalPersonWhere, PostID: { in: postIds } },
    select: { ID: true },
  });
  return new Set(workers.map((worker) => worker.ID));
}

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
            acceptsPost: isGraftingPost,
          })
        : -worker.PersonID;
    if (worker.PersonID < 0 && !savedIds.includes(id)) {
      throw new InputValidationError({
        [field]: ["پیوندزن را از فهرست پیوندزن‌ها انتخاب کنید."],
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
