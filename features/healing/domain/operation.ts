import { recordIdSchema, sqlInteger } from "@/shared/validation/input";
import { z } from "zod";

export const healingPath = "/dashboard/healing";
export const dateOnly = z.iso.date().refine((date) => !date.startsWith("0000"));
export const healingStatus = z.enum(["inside", "outside", "invalid"]);
export const statusLabels = {
  inside: "در حال ریکاوری",
  outside: "خارج‌شده",
  invalid: "سابقهٔ ناقص",
  new: "فاقد سابقهٔ ورود",
  conflict: "سوابق چندگانه",
} as const;

export const rangeSchema = z
  .strictObject({
    from: sqlInteger.nonnegative(),
    to: sqlInteger.nonnegative(),
  })
  .refine(({ from, to }) => from <= to);

const selection = {
  orderId: recordIdSchema,
  assignmentIds: z
    .array(recordIdSchema)
    .min(1)
    .refine((ids) => new Set(ids).size === ids.length),
};

export const bulkSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    ...selection,
    kind: z.literal("entry"),
    roomId: recordIdSchema,
    date: dateOnly,
    output: dateOnly.nullable(),
  }),
  z.strictObject({ ...selection, kind: z.literal("exit"), date: dateOnly }),
]);

export const editSchema = z.strictObject({
  id: recordIdSchema,
  roomId: recordIdSchema,
  input: dateOnly,
  output: dateOnly.nullable(),
  expected: z.strictObject({
    roomId: recordIdSchema.nullable(),
    input: dateOnly.nullable(),
    output: dateOnly.nullable(),
  }),
});

export type BulkInput = z.infer<typeof bulkSchema>;
export type EditInput = z.infer<typeof editSchema>;
export type HealingValues = {
  roomId: number | null;
  input: string | null;
  output: string | null;
};
export type History = HealingValues & { id: number };
export type Status = keyof typeof statusLabels;

export function statusOf(values: HealingValues): Status {
  if (
    !values.roomId ||
    !values.input ||
    (values.output && values.output < values.input)
  )
    return "invalid";
  return values.output ? "outside" : "inside";
}

export function canSelectTray(kind: BulkInput["kind"], state: Status) {
  return (
    state !== "conflict" &&
    (kind === "entry" || state === "inside" || state === "outside")
  );
}

type PlanItem =
  | { assignmentId: number; kind: "invalid"; reason: string }
  | { assignmentId: number; kind: "create"; after: HealingValues }
  | {
      assignmentId: number;
      kind: "same" | "update";
      before: History;
      after: HealingValues;
    };

export function equalValues(a: HealingValues, b: HealingValues) {
  return a.roomId === b.roomId && a.input === b.input && a.output === b.output;
}

export function planHealing(
  operation: BulkInput,
  eligible: ReadonlySet<number>,
  history: ReadonlyMap<number, readonly History[]>,
): PlanItem[] {
  return [...operation.assignmentIds]
    .sort((a, b) => a - b)
    .map((assignmentId) => {
      const invalid = (reason: string): PlanItem => ({
        assignmentId,
        kind: "invalid",
        reason,
      });
      if (!eligible.has(assignmentId))
        return invalid("تخصیص فعال و معتبر برای این سفارش پیدا نشد.");
      const records = history.get(assignmentId) ?? [];
      if (records.length > 1)
        return invalid(
          "چند سابقه وجود دارد؛ رکورد موردنظر را از جدول ویرایش کنید.",
        );
      const before = records[0];
      if (operation.kind === "exit" && (!before?.input || !before.roomId))
        return invalid("برای این سینی ورود معتبر ثبت نشده است.");
      const after =
        operation.kind === "entry"
          ? {
              roomId: operation.roomId,
              input: operation.date,
              output: operation.output,
            }
          : {
              roomId: before.roomId,
              input: before.input,
              output: operation.date,
            };
      if (after.output && after.input && after.output < after.input)
        return invalid("تاریخ خروج نمی‌تواند پیش از ورود باشد.");
      if (!before) return { assignmentId, kind: "create", after };
      return {
        assignmentId,
        kind: equalValues(before, after) ? "same" : "update",
        before,
        after,
      };
    });
}

export function mergeSelection(
  current: readonly number[],
  added: readonly number[],
) {
  return [...new Set([...current, ...added])];
}
