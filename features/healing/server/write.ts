"use server";
import type { Prisma } from "@/app/generated/prisma/client";
import { actionError } from "@/server/actions/errors";
import { requireSession } from "@/server/auth/require-session";
import { idBatches, readIdBatches } from "@/server/db/id-batches";
import { serializableTransaction } from "@/server/db/transaction";
import { parseInput } from "@/shared/validation/input";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  bulkSchema,
  editSchema,
  equalValues,
  healingPath,
  planHealing,
  type History,
} from "../domain/operation";
import { issueConfirmation, verifiesConfirmation } from "./confirmation";
import {
  eligibleAssignments,
  historyOf,
  historySelect,
  roomLabel,
  roomSelect,
} from "./queries";

const tokenInput = z.string().max(70).optional();
const sqlDay = (date: string) => new Date(`${date}T00:00:00.000Z`);
const noChanges = {
  status: "ok" as const,
  message: "اطلاعات انتخاب‌شده تغییری نکرده است.",
};
const error = (message: string) => ({ status: "error" as const, message });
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

async function findPlan(
  tx: Prisma.TransactionClient,
  operation: z.infer<typeof bulkSchema>,
) {
  const [assignments, entries, room] = await Promise.all([
    readIdBatches(operation.assignmentIds, (batch) =>
      tx.tbl_OrderTrayRFID.findMany({
        where: {
          ...eligibleAssignments(operation.orderId),
          ID: { in: batch },
        },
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
    readIdBatches(operation.assignmentIds, (batch) =>
      tx.tbl_Healing.findMany({
        where: { Tray_RFID_ID: { in: batch } },
        select: {
          ...historySelect,
          Tray_RFID_ID: true,
          Tbl_NurseryRoom: { select: roomSelect },
        },
        orderBy: { ID: "asc" },
      }),
    ),
    operation.kind === "entry"
      ? tx.tbl_NurseryRoom.findUnique({
          where: { ID: operation.roomId },
          select: { ID: true },
        })
      : null,
  ]);
  const history = new Map<number, History[]>();
  for (const row of entries) {
    if (row.Tray_RFID_ID === null) continue;
    const prior = history.get(row.Tray_RFID_ID);
    if (prior) prior.push(historyOf(row));
    else history.set(row.Tray_RFID_ID, [historyOf(row)]);
  }
  const plan = planHealing(
    operation,
    new Set(assignments.map((a) => a.ID)),
    history,
  );
  const roomNames = new Map<number, string>();
  for (const { Tbl_NurseryRoom: source } of entries) {
    if (source) roomNames.set(source.ID, roomLabel(source));
  }
  const rooms = [...roomNames.values()];
  return { plan, assignments, rooms, room };
}

export async function saveHealingBatch(input: unknown, approval?: unknown) {
  try {
    const session = await requireSession();
    const parsed = parseInput(bulkSchema, input);
    const operation = {
      ...parsed,
      assignmentIds: [...parsed.assignmentIds].sort((a, b) => a - b),
    };
    const supplied = parseInput(tokenInput, approval);
    const result = await serializableTransaction(async (tx) => {
      const { plan, assignments, rooms, room } = await findPlan(tx, operation);
      if (operation.kind === "entry" && !room)
        return error("اتاق انتخاب‌شده دیگر در دسترس نیست.");
      const invalid = plan.filter((row) => row.kind === "invalid");
      if (invalid.length) {
        const numberById = new Map(
          assignments.map(({ ID, TrayNo }) => [ID, TrayNo]),
        );
        const examples = invalid
          .slice(0, 6)
          .map(
            (row) =>
              `سینی ${numberById.get(row.assignmentId) ?? "نامعتبر"}: ${row.reason}`,
          );
        return error(
          `${invalid.length} مورد نامعتبر است و چیزی ذخیره نشد. ${examples.join(" ")}`,
        );
      }
      const updates = plan.filter((row) => row.kind === "update");
      const creates = plan.filter((row) => row.kind === "create");
      const state = [operation, assignments, plan];
      const valid = verifiesConfirmation(supplied, session.id, "bulk", state);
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
          issueConfirmation(session.id, "bulk", state),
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
              NurseryRoomID: operation.roomId,
              InputDate: sqlDay(operation.date),
              OutputDate: operation.output ? sqlDay(operation.output) : null,
            }
          : null;
      if (entryData) {
        for (let i = 0; i < creates.length; i += 100)
          await tx.tbl_Healing.createMany({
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
        const updated = await tx.tbl_Healing.updateMany({
          where: { ID: { in: batch } },
          data: entryData ?? { OutputDate: sqlDay(operation.date) },
        });
        if (updated.count !== batch.length)
          throw new Error("Healing batch changed during write");
      }
      return {
        status: "ok" as const,
        message: "عملیات گیرایی و سازگاری ثبت شد.",
      };
    });
    if (result.status === "ok" && result !== noChanges)
      revalidatePath(healingPath);
    return result;
  } catch (cause) {
    return actionError(cause, "ذخیرهٔ عملیات انجام نشد.");
  }
}

export async function editHealing(input: unknown, approval?: unknown) {
  try {
    const session = await requireSession();
    const {
      id,
      roomId,
      input: entry,
      output,
      expected,
    } = parseInput(editSchema, input);
    const supplied = parseInput(tokenInput, approval);
    if (output && output < entry)
      return error("تاریخ خروج نمی‌تواند پیش از ورود باشد.");
    const result = await serializableTransaction(async (tx) => {
      const [row, room] = await Promise.all([
        tx.tbl_Healing.findUnique({
          where: { ID: id },
          select: { ...historySelect, Tray_RFID_ID: true },
        }),
        tx.tbl_NurseryRoom.findUnique({
          where: { ID: roomId },
          select: { ID: true },
        }),
      ]);
      if (!row) return error("این سابقه دیگر موجود نیست.");
      if (!room) return error("اتاق انتخاب‌شده دیگر در دسترس نیست.");
      const current = historyOf(row);
      if (!equalValues(current, expected))
        return error("این سابقه تغییر کرده است. فرم را دوباره باز کنید.");
      const after = { roomId, input: entry, output };
      if (equalValues(current, after)) return noChanges;
      if (current.output && !output) {
        const state = [current, row.Tray_RFID_ID, after];
        if (!verifiesConfirmation(supplied, session.id, "clear-output", state))
          return confirmation(
            supplied
              ? stale
              : "با حذف تاریخ خروج، سینی به وضعیت «در حال ریکاوری» برمی‌گردد. تأیید می‌کنید؟",
            issueConfirmation(session.id, "clear-output", state),
          );
      }
      await tx.tbl_Healing.update({
        where: { ID: id },
        data: {
          NurseryRoomID: roomId,
          InputDate: sqlDay(entry),
          OutputDate: output ? sqlDay(output) : null,
        },
      });
      return { status: "ok" as const, message: "سابقهٔ سینی به‌روزرسانی شد." };
    });
    if (result.status === "ok" && result !== noChanges)
      revalidatePath(healingPath);
    return result;
  } catch (cause) {
    return actionError(cause, "ویرایش سابقه انجام نشد.");
  }
}

const deleteSchema = editSchema.pick({ id: true, expected: true });

export async function deleteHealing(input: unknown) {
  try {
    await requireSession();
    const { id, expected } = parseInput(deleteSchema, input);
    const result = await serializableTransaction(async (tx) => {
      const row = await tx.tbl_Healing.findUnique({
        where: { ID: id },
        select: historySelect,
      });
      if (!row) return error("این سابقه دیگر موجود نیست.");
      if (!equalValues(historyOf(row), expected))
        return error(
          "اطلاعات این سابقه تغییر کرده است. فهرست را تازه کنید و دوباره بررسی کنید.",
        );
      await tx.tbl_Healing.delete({ where: { ID: id } });
      return {
        status: "ok" as const,
        message: "سابقهٔ گیرایی و سازگاری حذف شد.",
      };
    });
    if (result.status === "ok") revalidatePath(healingPath);
    return result;
  } catch (cause) {
    return actionError(cause, "حذف سابقه انجام نشد.");
  }
}
