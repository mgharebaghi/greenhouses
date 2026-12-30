import { recordIdSchema, sqlInteger } from "@/shared/validation/input";
import { z } from "zod";

import type { TrayPhase } from "./phase";
import { currentPhase, operationIssue, type Timeline } from "./timeline";
export const dateOnly = z.iso.date().refine((date) => !date.startsWith("0000"));
export const phaseStatus = z.enum(["inside", "outside", "invalid"]);
export const statusLabels = {
  inside: "مرحلهٔ فعال",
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

export const selectionShape = {
  orderId: recordIdSchema,
  assignmentIds: z
    .array(recordIdSchema)
    .min(1)
    .refine((ids) => new Set(ids).size === ids.length),
};

export const bulkSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    ...selectionShape,
    kind: z.literal("entry"),
    roomId: recordIdSchema.nullable().default(null),
    technicianId: recordIdSchema,
    date: dateOnly,
    output: z.null(),
  }),
  z.strictObject({
    ...selectionShape,
    kind: z.literal("exit"),
    date: dateOnly,
  }),
]);

export const editSchema = z.strictObject({
  id: recordIdSchema,
  roomId: recordIdSchema.nullable().default(null),
  technicianId: recordIdSchema,
  input: dateOnly,
  output: dateOnly.nullable(),
  expected: z.strictObject({
    roomId: recordIdSchema.nullable().default(null),
    technicianId: recordIdSchema.nullable().optional(),
    input: dateOnly.nullable(),
    output: dateOnly.nullable(),
  }),
});

export type BulkInput = z.infer<typeof bulkSchema>;
export type EditInput = z.infer<typeof editSchema>;
export type PhaseValues = {
  roomId: number | null;
  technicianId?: number | null;
  input: string | null;
  output: string | null;
};
export type History = PhaseValues & { id: number };
export type Status = keyof typeof statusLabels;

export function statusOf(
  values: PhaseValues,
  phase: TrayPhase = "healing",
): Status {
  if (
    (phase === "healing" && !values.roomId) ||
    !values.input ||
    (values.output && values.output < values.input)
  )
    return "invalid";
  return values.output ? "outside" : "inside";
}

type PlanItem =
  | { assignmentId: number; kind: "invalid"; reason: string }
  | { assignmentId: number; kind: "create"; after: PhaseValues }
  | {
      assignmentId: number;
      kind: "same" | "update";
      before: History;
      after: PhaseValues;
    };

export function equalValues(a: PhaseValues, b: PhaseValues) {
  return (
    a.roomId === b.roomId &&
    (a.technicianId ?? null) === (b.technicianId ?? null) &&
    a.input === b.input &&
    a.output === b.output
  );
}

export function planPhase(
  operation: BulkInput,
  eligible: ReadonlySet<number>,
  timelines: ReadonlyMap<number, Timeline>,
  phase: TrayPhase,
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
      const timeline = timelines.get(assignmentId);
      if (!timeline || timeline.activeAssignmentId !== assignmentId)
        return invalid("تخصیص فعال و یکتای سینی معتبر نیست.");
      const state = currentPhase(timeline);
      const issue = operationIssue(phase, operation.kind, state);
      if (issue) return invalid(issue);
      const before = timeline[phase]?.record;
      if (operation.kind === "entry") {
        const after = {
          roomId: operation.roomId,
          technicianId: operation.technicianId,
          input: operation.date,
          output: null,
        };
        if (state.kind === "waiting")
          return { assignmentId, kind: "create", after };
        if (state.kind !== "active" || !before?.input || before.output !== null)
          return invalid("ورود معتبر برای این سینی ثبت نشده است.");
        return {
          assignmentId,
          kind: equalValues(before, after) ? "same" : "update",
          before,
          after,
        };
      }
      if (!before?.input)
        return invalid("ورود معتبر برای این سینی ثبت نشده است.");
      if (operation.date < before.input)
        return invalid("تاریخ خروج نمی‌تواند پیش از ورود باشد.");
      return {
        assignmentId,
        kind: before.output === operation.date ? "same" : "update",
        before,
        after: {
          roomId: before.roomId,
          technicianId: before.technicianId,
          input: before.input,
          output: operation.date,
        },
      };
    });
}

export function mergeSelection(
  current: readonly number[],
  added: readonly number[],
) {
  return [...new Set([...current, ...added])];
}
