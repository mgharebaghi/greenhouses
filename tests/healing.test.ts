import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import {
  bulkSchema,
  dateOnly,
  mergeSelection,
  planHealing,
  rangeSchema,
  statusOf,
  type BulkInput,
  type History,
} from "../features/healing/domain/operation";

const entry: BulkInput = {
  kind: "entry",
  orderId: 5,
  assignmentIds: [30, 10, 20],
  roomId: 3,
  date: "2026-12-21",
  output: null,
};
const eligible = new Set([10, 20, 30]);
const inside: History = {
  id: 100,
  roomId: 3,
  input: "2026-12-21",
  output: null,
};
const outside: History = {
  ...inside,
  id: 200,
  input: "2026-12-20",
  output: "2026-12-21",
};

test("batch distinguishes create, no-op, and update on actual assignment IDs", () => {
  const result = planHealing(
    entry,
    eligible,
    new Map([
      [10, [inside]],
      [20, [outside]],
    ]),
  );
  assert.deepEqual(
    result.map((item) => [item.assignmentId, item.kind]),
    [
      [10, "same"],
      [20, "update"],
      [30, "create"],
    ],
  );
  const updated = result[1];
  assert.ok(updated.kind === "update");
  assert.equal(updated.after.output, null);
});

test("out-of-order, inactive and ambiguous allocations are rejected rather than guessed", () => {
  const result = planHealing(
    entry,
    new Set([10, 20]),
    new Map([
      [10, [inside, outside]],
      [20, [outside, { ...outside, id: 201 }]],
    ]),
  );
  assert.deepEqual(
    result.map((item) => item.kind),
    ["invalid", "invalid", "invalid"],
  );
});

test("an exit must update a previous entry and can occur on that same day", () => {
  const exit: BulkInput = {
    kind: "exit",
    orderId: 5,
    assignmentIds: [10, 20, 30],
    date: "2026-12-21",
  };
  const rows = new Map([
    [10, [inside]],
    [20, [{ ...inside, id: 200, input: "2026-12-22" }]],
  ]);
  const result = planHealing(exit, eligible, rows);
  assert.deepEqual(
    result.map((item) => item.kind),
    ["update", "invalid", "invalid"],
  );
  const updated = result[0];
  assert.ok(updated.kind === "update");
  assert.deepEqual(updated.after, {
    roomId: 3,
    input: "2026-12-21",
    output: "2026-12-21",
  });
  assert.equal(statusOf(updated.after), "outside");
  assert.equal(statusOf({ ...inside, input: null }), "invalid");
});

test("validates date-only values and prevents over-posting and duplicate IDs", () => {
  assert.equal(dateOnly.safeParse("2026-02-29").success, false);
  assert.equal(dateOnly.safeParse("2026-01-01T00:00:00Z").success, false);
  assert.equal(dateOnly.safeParse("0000-01-01").success, false);
  assert.equal(
    bulkSchema.safeParse({ ...entry, assignmentIds: [10, 10] }).success,
    false,
  );
  assert.equal(bulkSchema.safeParse({ ...entry, force: true }).success, false);
});

test("range bounds are integer and inclusive; large selections stay unique", () => {
  assert.equal(rangeSchema.safeParse({ from: 100, to: 100 }).success, true);
  assert.equal(rangeSchema.safeParse({ from: 150, to: 100 }).success, false);
  assert.equal(rangeSchema.safeParse({ from: 10.5, to: 100 }).success, false);
  assert.deepEqual(mergeSelection([100, 101], [101, 105]), [100, 101, 105]);
  const ids = Array.from({ length: 2500 }, (_, i) => i + 1);
  assert.deepEqual(mergeSelection(ids.slice(0, 501), ids), ids);
  assert.equal(
    bulkSchema.safeParse({ ...entry, assignmentIds: ids }).success,
    true,
  );
});

test("confirmation is scoped to the operator, operation, and current preview", () => {
  execFileSync(process.execPath, [
    "--conditions=react-server",
    "--import",
    "tsx",
    "-e",
    `const assert = require("node:assert/strict");
    const { issueConfirmation, verifiesConfirmation } = require("./features/healing/server/confirmation.ts");
    const state = { ids: [10, 20], input: "2026-12-21", before: null };
    const token = issueConfirmation(1, "bulk", state);
    assert.equal(verifiesConfirmation(token, 1, "bulk", state), true);
    assert.equal(verifiesConfirmation(token, 2, "bulk", state), false);
    assert.equal(verifiesConfirmation(token, 1, "clear-output", state), false);
    assert.equal(verifiesConfirmation(token, 1, "bulk", { ...state, ids: [10] }), false);
    assert.equal(verifiesConfirmation(token, 1, "bulk", { ...state, before: "2026-12-20" }), false);
    assert.equal(verifiesConfirmation(token, 1, "bulk", { ...state, input: "2026-12-22" }), false);
    const now = Date.now();
    Date.now = () => now + 301000;
    assert.equal(verifiesConfirmation(token, 1, "bulk", state), false);`,
  ]);
});
