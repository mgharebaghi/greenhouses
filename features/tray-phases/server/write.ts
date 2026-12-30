import "server-only";
import { requirePersonId } from "@/features/people/server/registry";
import {
  type BlockedTray,
  phaseDetails,
  type TrayPhase,
} from "../domain/phase";
import type { Prisma } from "@/app/generated/prisma/client";
import { actionError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";
import { idBatches, readIdBatches } from "@/server/db/id-batches";
import { serializableTransaction } from "@/server/db/transaction";
import type { ActionResult } from "@/shared/contracts/action-result";
import { parseInput } from "@/shared/validation/input";
import {
  currentPhase,
  hasLaterHistory,
  combineDateLimits,
  dateIssue,
  dateLimits,
  type DateLimits,
} from "../domain/timeline";
import { findPhaseTimelines, revalidateTrayPhases } from "./phase-blocks";
import { z } from "zod";
import {
  bulkSchema,
  editSchema,
  equalValues,
  planPhase,
} from "../domain/operation";
import { issueConfirmation, verifiesConfirmation } from "./confirmation";
import {
  eligibleAssignments,
  historyOf,
  historySelect,
  phaseHistorySelect,
} from "./queries";

const tokenInput = z.string().max(70).optional();
const sqlDay = (date: string) => new Date(`${date}T00:00:00.000Z`);
const noChanges = {
  status: "ok" as const,
  message: "اطلاعات انتخاب‌شده تغییری نکرده است.",
};
type PhaseWriteError = Extract<ActionResult, { status: "error" }> & {
  blockedTrays?: BlockedTray[];
  dateLimits?: DateLimits;
};

const error = (message: string): PhaseWriteError => ({
  status: "error",
  message,
});

function blockedError(
  message: string,
  blockedTrays: BlockedTray[],
): PhaseWriteError {
  return { ...error(message), blockedTrays };
}

const stale =
  "اطلاعات یا زمان تأیید تغییر کرده است. دوباره بررسی و تأیید کنید.";

type Summary = {
  selected: number;
  create: number;
  update: number;
  same: number;
  clearedOutput: number;
  input: string | null;
  output: string | null;
  rooms: string[];
};
function confirmation(message: string, token: string, summary?: Summary) {
  return { status: "confirm" as const, message, token, summary };
}

type PhaseWriteResult =
  | PhaseWriteError
  | Extract<ActionResult, { status: "ok" }>
  | ReturnType<typeof confirmation>;

type Dates = {
  InputDate?: Date;
  OutputDate?: Date | null;
  TechnicianID?: number | null;
  NurseryRoomID?: number;
};

type PhaseStore = {
  createMany(args: {
    data: (Dates & { Tray_RFID_ID: number })[];
  }): Promise<unknown>;
  updateMany(args: {
    where: { ID: { in: number[] } };
    data: Dates;
  }): Promise<{ count: number }>;
  update(args: { where: { ID: number }; data: Dates }): Promise<unknown>;
  delete(args: { where: { ID: number } }): Promise<unknown>;
};

function store(tx: Prisma.TransactionClient, phase: TrayPhase): PhaseStore {
  if (phase === "healing") return tx.tbl_HealingPhase;
  if (phase === "germination") return tx.tbl_GerminationPhase;
  return tx.tbl_CoolingPhase;
}

function findEntry(tx: Prisma.TransactionClient, phase: TrayPhase, id: number) {
  const args = {
    where: { ID: id },
    select: { ...phaseHistorySelect, Tray_RFID_ID: true },
  };
  if (phase === "germination") return tx.tbl_GerminationPhase.findUnique(args);
  if (phase === "cooling") return tx.tbl_CoolingPhase.findUnique(args);
  return tx.tbl_HealingPhase.findUnique({
    ...args,
    select: { ...args.select, ...historySelect },
  });
}

function validateTechnician(tx: Prisma.TransactionClient, id: number) {
  return requirePersonId(tx, id, { kind: "natural", field: "technicianId" });
}

function roomMatchesPhase(phase: TrayPhase, roomId: number | null) {
  return (phase === "healing") === (roomId !== null);
}

async function findPlan(
  phase: TrayPhase,
  tx: Prisma.TransactionClient,
  operation: z.infer<typeof bulkSchema>,
) {
  const [assignments, room] = await Promise.all([
    readIdBatches(operation.assignmentIds, (batch) =>
      tx.tbl_OrderTrayRFID.findMany({
        where: { ...eligibleAssignments(operation.orderId), ID: { in: batch } },
        select: {
          ID: true,
          TrayNo: true,
          RFID_Id: true,
          OrderId: true,
          AssignedAt: true,
        },
        orderBy: { ID: "asc" },
      }),
    ),
    operation.kind === "entry" && operation.roomId !== null
      ? tx.tbl_NurseryRoom.findUnique({
          where: { ID: operation.roomId },
          select: { ID: true },
        })
      : null,
  ]);
  const timelines = await findPhaseTimelines(
    tx,
    assignments.map(({ ID }) => ID),
  );
  const plan = planPhase(
    operation,
    new Set(assignments.map((a) => a.ID)),
    timelines,
    phase,
  );
  const rooms = [
    ...new Set(
      assignments.flatMap(({ ID }) => {
        const record = timelines.get(ID)?.[phase]?.record;
        return record?.roomId ? [record.roomName?.trim() || "بدون نام"] : [];
      }),
    ),
  ];
  return { plan, assignments, rooms, room, timelines };
}

export async function savePhaseBatch(
  phase: TrayPhase,
  input: unknown,
  approval?: unknown,
): Promise<PhaseWriteResult> {
  try {
    const session = await requireSession();
    const parsed = parseInput(bulkSchema, input);
    const operation = {
      ...parsed,
      assignmentIds: [...parsed.assignmentIds].sort((a, b) => a - b),
    };
    const supplied = parseInput(tokenInput, approval);
    if (
      operation.kind === "entry" &&
      !roomMatchesPhase(phase, operation.roomId)
    )
      return error("اتاق ریکاوری برای این عملیات معتبر نیست.");
    const result = await serializableTransaction(async (tx) => {
      const { plan, assignments, rooms, room, timelines } = await findPlan(
        phase,
        tx,
        operation,
      );
      if (operation.kind === "entry" && phase === "healing" && !room)
        return error("اتاق انتخاب‌شده دیگر در دسترس نیست.");
      if (operation.kind === "entry")
        await validateTechnician(tx, operation.technicianId);
      // The plan uses the complete identity history read inside this same transaction.
      const invalid = plan.filter((row) => row.kind === "invalid");
      if (invalid.length) {
        const numberById = new Map(
          assignments.map(({ ID, TrayNo }) => [ID, TrayNo]),
        );
        const examples = invalid
          .slice(0, 6)
          .map(
            (row) =>
              `سینی ${numberById.get(row.assignmentId) ?? "نامشخص"}: ${row.reason}`,
          );
        return blockedError(
          `${invalid.length} سینی نامعتبر است؛ هیچ تغییری ثبت نشد. ${examples.join(" ")}`,
          invalid.map(({ assignmentId }) => {
            const state = currentPhase(timelines.get(assignmentId));
            return {
              assignmentId,
              phases: state.kind === "active" ? [state.phase] : [],
            };
          }),
        );
      }
      const limits = plan.flatMap((row) => {
        if (row.kind === "invalid") return [];
        return [
          dateLimits(phase, timelines.get(row.assignmentId), row.after.input),
        ];
      });
      const combined = combineDateLimits(limits);
      const existingEntryIssue =
        operation.kind === "exit"
          ? limits
              .map((limit) =>
                dateIssue(limit, limit.earliestExit, null, "exit"),
              )
              .find(Boolean)
          : null;
      const chronologicalError =
        existingEntryIssue ??
        dateIssue(
          combined,
          operation.kind === "entry" ? operation.date : null,
          operation.kind === "entry" ? null : operation.date,
          operation.kind,
        );
      if (chronologicalError)
        return { ...error(chronologicalError), dateLimits: combined };
      const updates = plan.filter((row) => row.kind === "update");
      const creates = plan.filter((row) => row.kind === "create");
      const state = [operation, assignments, plan, limits];
      const valid = verifiesConfirmation(
        supplied,
        session.id,
        phase + ":bulk",
        state,
      );
      if (
        (updates.length > 0 ||
          supplied ||
          (operation.kind === "exit" && rooms.length > 1)) &&
        !valid
      ) {
        return confirmation(
          supplied
            ? stale
            : "اطلاعات قبلیِ بعضی سینی‌ها به‌روزرسانی می‌شود. تغییرات را تأیید می‌کنید؟",
          issueConfirmation(session.id, phase + ":bulk", state),
          {
            selected: plan.length,
            create: creates.length,
            update: updates.length,
            same: plan.length - creates.length - updates.length,
            clearedOutput: updates.filter(
              (row) =>
                row.kind === "update" && row.before.output && !row.after.output,
            ).length,
            input: operation.kind === "entry" ? operation.date : null,
            output:
              operation.kind === "entry" ? operation.output : operation.date,
            rooms: operation.kind === "exit" ? rooms : [],
          },
        );
      }
      if (!updates.length && !creates.length) return noChanges;
      const entryData =
        operation.kind === "entry"
          ? {
              ...(operation.roomId !== null && {
                NurseryRoomID: operation.roomId,
              }),
              TechnicianID: operation.technicianId,
              InputDate: sqlDay(operation.date),
              OutputDate: null,
            }
          : null;
      if (entryData) {
        for (let i = 0; i < creates.length; i += 100)
          await store(tx, phase).createMany({
            data: creates.slice(i, i + 100).map((row) => ({
              Tray_RFID_ID: row.assignmentId,
              ...entryData,
            })),
          });
      }
      const ids = updates.flatMap((row) =>
        row.kind === "update" ? [row.before.id] : [],
      );
      for (const batch of idBatches(ids)) {
        const updated = await store(tx, phase).updateMany({
          where: { ID: { in: batch } },
          data: entryData ?? { OutputDate: sqlDay(operation.date) },
        });
        if (updated.count !== batch.length)
          throw new Error("Tray phase batch changed during write");
      }
      return {
        status: "ok" as const,
        message: `عملیات ${phaseDetails(phase).title} ثبت شد.`,
      };
    });
    if (result.status === "ok" && result !== noChanges) revalidateTrayPhases();
    return result;
  } catch (cause) {
    return actionError(cause, "ذخیرهٔ عملیات انجام نشد.");
  }
}

export async function editPhase(
  phase: TrayPhase,
  input: unknown,
  approval?: unknown,
): Promise<PhaseWriteResult> {
  try {
    const session = await requireSession();
    const {
      id,
      roomId,
      technicianId,
      input: entry,
      output,
      expected,
    } = parseInput(editSchema, input);
    const supplied = parseInput(tokenInput, approval);
    if (!roomMatchesPhase(phase, roomId))
      return error("اتاق ریکاوری برای این عملیات معتبر نیست.");
    if (output && output < entry)
      return error("تاریخ خروج نمی‌تواند پیش از ورود باشد.");
    const result = await serializableTransaction(async (tx) => {
      const [row, room] = await Promise.all([
        findEntry(tx, phase, id),
        roomId === null
          ? null
          : tx.tbl_NurseryRoom.findUnique({
              where: { ID: roomId },
              select: { ID: true },
            }),
      ]);
      if (!row) return error("این سابقه دیگر موجود نیست.");
      if (phase === "healing" && !room)
        return error("اتاق انتخاب‌شده دیگر در دسترس نیست.");
      const current = historyOf(row);
      if (!equalValues(current, expected))
        return error("این سابقه تغییر کرده است. فرم را دوباره باز کنید.");
      const timeline = (await findPhaseTimelines(tx, [row.Tray_RFID_ID])).get(
        row.Tray_RFID_ID ?? 0,
      );
      if (
        !timeline?.activeAssignmentId ||
        timeline.ambiguousIdentity ||
        timeline[phase]?.count !== 1 ||
        timeline[phase]?.record?.id !== id
      )
        return error(
          "هویت یا سابقهٔ سینی مبهم است؛ امکان ویرایش ایمن وجود ندارد.",
        );
      if (output !== current.output && hasLaterHistory(phase, timeline))
        return {
          ...error(
            "پس از ثبت ورود به مرحلهٔ بعدی، تغییر تاریخ خروج این مرحله مجاز نیست.",
          ),
          dateLimits: dateLimits(phase, timeline, current.input),
        };
      const proposed = {
        ...timeline,
        [phase]: {
          firstEntry: entry,
          lastExit: output,
          active: !output,
          count: 1,
        },
      };
      if (currentPhase(proposed).kind === "invalid")
        return error("ویرایش باعث ناسازگاری گردش کار سینی می‌شود.");
      const limits = dateLimits(phase, timeline, current.input);
      const chronologicalError = dateIssue(limits, entry, output, "edit");
      if (chronologicalError)
        return { ...error(chronologicalError), dateLimits: limits };
      await validateTechnician(tx, technicianId);
      const after = {
        roomId,
        technicianId,
        input: entry,
        output,
      };
      if (equalValues(current, after)) return noChanges;
      if (current.output && !output) {
        const state = [current, row.Tray_RFID_ID, after, limits];
        if (
          !verifiesConfirmation(
            supplied,
            session.id,
            phase + ":clear-output",
            state,
          )
        )
          return confirmation(
            supplied
              ? stale
              : `با حذف تاریخ خروج، سینی به وضعیت «${phaseDetails(phase).inside}» برمی‌گردد. تأیید می‌کنید؟`,
            issueConfirmation(session.id, phase + ":clear-output", state),
          );
      }
      await store(tx, phase).update({
        where: { ID: id },
        data: {
          ...(roomId !== null && { NurseryRoomID: roomId }),
          TechnicianID: technicianId,
          InputDate: sqlDay(entry),
          OutputDate: output ? sqlDay(output) : null,
        },
      });
      return { status: "ok" as const, message: "سابقهٔ سینی به‌روزرسانی شد." };
    });
    if (result.status === "ok" && result !== noChanges) revalidateTrayPhases();
    return result;
  } catch (cause) {
    return actionError(cause, "ویرایش سابقه انجام نشد.");
  }
}

const deleteSchema = editSchema.pick({ id: true, expected: true });

export async function deletePhase(phase: TrayPhase, input: unknown) {
  try {
    await requireSession();
    const { id, expected } = parseInput(deleteSchema, input);
    const result = await serializableTransaction(async (tx) => {
      const row = await findEntry(tx, phase, id);
      if (!row) return error("این سابقه دیگر موجود نیست.");
      if (!equalValues(historyOf(row), expected))
        return error(
          "اطلاعات این سابقه تغییر کرده است. فهرست را تازه کنید و دوباره بررسی کنید.",
        );
      const timeline = (await findPhaseTimelines(tx, [row.Tray_RFID_ID])).get(
        row.Tray_RFID_ID ?? 0,
      );
      if (
        !timeline?.activeAssignmentId ||
        timeline.ambiguousIdentity ||
        timeline[phase]?.count !== 1 ||
        timeline[phase]?.record?.id !== id
      )
        return error(
          "هویت یا سابقهٔ سینی مبهم است؛ امکان حذف ایمن وجود ندارد.",
        );
      if (hasLaterHistory(phase, timeline))
        return error("با وجود سابقهٔ مرحلهٔ بعدی حذف این سابقه مجاز نیست.");
      const proposed = { ...timeline };
      delete proposed[phase];
      const remaining = currentPhase(proposed);
      if (remaining.kind !== "waiting" || remaining.phase !== phase)
        return error(
          "حذف باعث بازگشت نامعتبر یا ناسازگاری گردش کار سینی می‌شود.",
        );
      await store(tx, phase).delete({ where: { ID: id } });
      return {
        status: "ok" as const,
        message: `سابقهٔ ${phaseDetails(phase).title} حذف شد.`,
      };
    });
    if (result.status === "ok") revalidateTrayPhases();
    return result;
  } catch (cause) {
    return actionError(cause, "حذف سابقه انجام نشد.");
  }
}
