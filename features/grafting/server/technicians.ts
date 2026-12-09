import "server-only";
import type { Prisma } from "@/app/generated/prisma";
import {
  loadRegistryOptions,
  resolveRegistryReference,
} from "@/features/people/server/registry";

function isGraftingPost(name: string | null | undefined) {
  return (
    name
      ?.normalize("NFKC")
      .replace(/[يى]/g, "ی")
      .replace(/[\s\u200c\u200d\u0640\u064b-\u065f]/g, "") === "پیوندزن"
  );
}

export async function getTechnicianOptions(db: Prisma.TransactionClient) {
  const posts = await db.tbl_PeoplePosts.findMany({
    select: { ID: true, PostName: true },
  });
  const postIds = posts
    .filter((post) => isGraftingPost(post.PostName))
    .map((post) => post.ID);
  if (!postIds.length) return [];
  return loadRegistryOptions(db, "natural", { postIds });
}
export function resolveTechnicianId(tx: Prisma.TransactionClient, id: number) {
  return resolveRegistryReference(tx, id, {
    kind: "natural",
    field: "TechnicianPersonID",
    acceptsPost: isGraftingPost,
  });
}
