import { z } from "zod";

export const assigned = "Assigned";
export const unassigned = "Unassigned";
export const maxOrderTags = 500;

const id = z.number().int().min(1).max(2_147_483_647);
const ids = z
  .array(id)
  .max(maxOrderTags)
  .refine((list) => new Set(list).size === list.length);

export const assignmentInput = z.strictObject({
  orderId: id,
  expected: ids,
  selected: ids,
});

export const assignmentListInput = z.strictObject({
  orderId: id,
  query: z.string().trim().max(100),
  filter: z.enum(["available", "all", "free", "current", "other", "inactive"]),
  descending: z.boolean(),
  page: z.number().int().min(1).max(1_000_000),
  check: ids.optional(),
});

export function trayNumber(code: string | null): number | null {
  const value = code?.trim();
  if (!value || !/^\d+$/.test(value)) return null;
  const number = Number(value);
  return Number.isInteger(number) && number <= 2_147_483_647 ? number : null;
}
