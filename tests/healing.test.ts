import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TrayCurrentStatus } from "../features/tray-phases/components/TrayPhaseStatus";
import {
  currentPhase,
  canOperate,
  visibleInFilter,
  type Timeline,
  type CurrentPhase,
  combineDateLimits,
  dateLimits,
  dateIssue,
} from "../features/tray-phases/domain/timeline";
import { trayPhases } from "../features/tray-phases/domain/phase";
import { TrayCard } from "../features/tray-phases/components/TrayPicker";
import { safeCsvText } from "../shared/exports/csv";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import {
  bulkSchema,
  dateOnly,
  mergeSelection,
  planPhase,
  rangeSchema,
  statusOf,
  type BulkInput,
  type History,
} from "../features/tray-phases/domain/operation";

const entry: BulkInput = {
  kind: "entry",
  orderId: 5,
  assignmentIds: [30, 10, 20],
  roomId: 3,
  technicianId: 7,
  date: "2026-12-21",
  output: null,
};
const eligible = new Set([10, 20, 30]);
const inside: History = {
  id: 100,
  technicianId: 7,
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

const timeline = (id: number, phases: Timeline = {}): Timeline => ({
  activeAssignmentId: id,
  ...phases,
});
const history = (row: History) => ({
  firstEntry: row.input,
  lastExit: row.output,
  active: !row.output,
  count: 1,
  record: { ...row, roomName: null, technicianId: row.technicianId ?? null },
});

test("entry creates only a waiting phase and revises only the active phase", () => {
  const ready = new Map<number, Timeline>([
    [10, timeline(10, { healing: history(inside) })],
    [20, timeline(20, { cooling: history(outside) })],
    [30, timeline(30)],
  ]);
  assert.deepEqual(
    planPhase(entry, eligible, ready, "healing").map((row) => row.kind),
    ["same", "create", "invalid"],
  );
  assert.deepEqual(
    planPhase({ ...entry, roomId: null }, eligible, ready, "germination").map(
      (row) => row.kind,
    ),
    ["invalid", "invalid", "create"],
  );
});

test("inactive, duplicate and ambiguous histories fail closed", () => {
  const rows = new Map<number, Timeline>([
    [10, timeline(10, { germination: { ...history(inside), count: 2 } })],
    [20, timeline(20, { ambiguousIdentity: true })],
  ]);
  assert.deepEqual(
    planPhase(entry, new Set([10, 20]), rows, "healing").map((row) => row.kind),
    ["invalid", "invalid", "invalid"],
  );
});

test("valid active and completed healing trays can exit, preserving previous values", () => {
  const exit: BulkInput = {
    kind: "exit",
    orderId: 5,
    assignmentIds: [10, 20, 30],
    date: "2026-12-21",
  };
  const rows = new Map<number, Timeline>([
    [10, timeline(10, { healing: history(inside) })],
    [
      20,
      timeline(20, { healing: history({ ...inside, input: "2026-12-22" }) }),
    ],
    [30, timeline(30, { healing: history(outside) })],
  ]);
  const result = planPhase(exit, eligible, rows, "healing");
  assert.deepEqual(
    result.map((row) => row.kind),
    ["update", "invalid", "same"],
  );
  const updated = result[0];
  assert.ok(updated.kind === "update");
  assert.deepEqual(updated.after, {
    roomId: 3,
    technicianId: 7,
    input: "2026-12-21",
    output: "2026-12-21",
  });
  assert.equal(statusOf(updated.after), "outside");
  assert.equal(statusOf({ ...inside, input: null }), "invalid");
});

test("all seven workflow states and filter/selection combinations", () => {
  const histories: Timeline = {};
  for (const phase of trayPhases) {
    const waiting = currentPhase(histories);
    assert.deepEqual(waiting.kind, "waiting");
    for (const target of trayPhases) {
      assert.equal(canOperate(target, "entry", waiting), target === phase);
      assert.equal(
        canOperate(target, "exit", waiting),
        waiting.lastCompleted === target,
      );
      assert.equal(
        visibleInFilter(target, "entry", waiting, "default"),
        target === phase,
      );
    }
    histories[phase] = history(inside);
    const active = currentPhase(histories);
    assert.equal(active.kind, "active");
    for (const target of trayPhases) {
      assert.equal(canOperate(target, "exit", active), target === phase);
      assert.equal(
        visibleInFilter(target, "exit", active, "default"),
        target === phase,
      );
      assert.equal(
        visibleInFilter(target, "entry", active, "observed"),
        target === phase,
      );
      assert.equal(canOperate(target, "entry", active), target === phase);
      assert.equal(visibleInFilter(target, "entry", active, "default"), false);
    }
    histories[phase] = history({ ...inside, output: inside.input });
    const ended = currentPhase(histories);
    assert.equal(visibleInFilter(phase, "exit", ended, "default"), true);
    assert.equal(visibleInFilter(phase, "exit", ended, "observed"), true);
    assert.equal(visibleInFilter(phase, "exit", ended, "eligible"), false);
    assert.equal(canOperate(phase, "exit", ended), true);
  }
  assert.equal(currentPhase(histories).kind, "complete");
  for (const phase of trayPhases) {
    assert.equal(canOperate(phase, "entry", currentPhase(histories)), false);
    assert.equal(
      canOperate(phase, "exit", currentPhase(histories)),
      phase === "healing",
    );
  }
  assert.equal(
    currentPhase({ germination: history(inside), cooling: history(inside) })
      .kind,
    "invalid",
  );
  assert.equal(
    currentPhase({ cooling: history({ ...outside, input: null }) }).kind,
    "invalid",
  );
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
    const { issueConfirmation, verifiesConfirmation } = require("./features/tray-phases/server/confirmation.ts");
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

test("history CSV protects technician and other text cells from formula execution", () => {
  for (const value of [
    "=1+1",
    " +1",
    "-1",
    "@SUM(B1)",
    "\tplain",
    "\rplain",
    "\nplain",
  ]) {
    assert.equal(safeCsvText(value), "'" + value);
  }
  assert.equal(safeCsvText("علی رضایی"), "علی رضایی");
  assert.equal(safeCsvText(null), "");
});

test("a tray in another phase renders its phase badge and a disabled checkbox without an alert", () => {
  const markup = renderToStaticMarkup(
    createElement(TrayCard, {
      tray: {
        number: 12,
        code: "0012",
        room: null,
        state: "new",
        blockedBy: ["cooling"],
        current: { kind: "active", phase: "cooling", lastCompleted: null },
        selectable: false,
      },
      phase: "healing",
      choice: { checked: true, disabled: false, onChange: () => {} },
    }),
  );
  assert.match(markup, /<input[^>]+disabled/);
  assert.match(markup, /motion-safe:animate-\[tray-status-pulse_1\.4s/);
  assert.match(markup, /مرحلهٔ فعلی/);
  assert.match(markup, /اتاق سرد/);
  assert.doesNotMatch(markup, /role="alert"|checked=""/);
});

test("the healing tray card shows the recovery room beside the exit status", () => {
  const markup = renderToStaticMarkup(
    createElement(TrayCard, {
      tray: {
        number: 12,
        code: "0012",
        room: "اتاق شماره ۱",
        state: "outside",
        blockedBy: [],
        current: { kind: "complete", lastCompleted: "healing" },
        selectable: false,
      },
      phase: "healing",
      choice: { checked: true, disabled: false, onChange: () => {} },
    }),
  );
  assert.match(markup, /تکمیل مراحل/);
  assert.match(markup, /اتاق شماره ۱/);
  assert.match(markup, /<input[^>]+disabled/);
  assert.doesNotMatch(markup, /checked=""/);
});

test("date bounds intersect across trays and same-day transitions remain inclusive", () => {
  const first = dateLimits("cooling", {
    germination: {
      firstEntry: "2026-12-01",
      lastExit: "2026-12-10",
      active: false,
    },
    healing: { firstEntry: "2026-12-17", lastExit: null, active: false },
  });
  const second = dateLimits("cooling", {
    germination: {
      firstEntry: "2026-12-02",
      lastExit: "2026-12-13",
      active: false,
    },
    healing: { firstEntry: "2026-12-15", lastExit: null, active: false },
  });
  const limits = combineDateLimits([first, second]);
  assert.equal(limits.earliestEntry?.date, "2026-12-13");
  assert.equal(limits.latest?.date, "2026-12-15");
  assert.equal(dateIssue(limits, "2026-12-13", "2026-12-15", "edit"), null);
  assert.match(
    dateIssue(limits, "2026-12-12", "2026-12-15", "edit") ?? "",
    /جوانه‌زنی/,
  );
  assert.match(
    dateIssue(limits, "2026-12-13", null, "edit") ?? "",
    /تاریخ خروج/,
  );
});

test("current tray status is shared, with animation only for a valid active phase", () => {
  const completed = history(outside);
  const renderStatus = (current: CurrentPhase) =>
    renderToStaticMarkup(
      createElement(TrayCurrentStatus, {
        current,
        status: "outside",
        phase: "cooling",
      }),
    );
  assert.match(
    renderStatus(currentPhase({ germination: completed })),
    /در انتظار اتاق سرد/,
  );
  assert.match(
    renderStatus(currentPhase({ healing: completed })),
    /تکمیل مراحل/,
  );
  assert.doesNotMatch(
    renderStatus(currentPhase({ healing: completed })),
    /tray-status-pulse/,
  );
  assert.match(
    renderStatus(currentPhase({ cooling: history(inside) })),
    /bg-sky-50/,
  );
  assert.match(
    renderStatus(currentPhase({ germination: history(inside) })),
    /bg-emerald-50/,
  );
  assert.match(
    renderStatus(currentPhase({ healing: history(inside) })),
    /bg-violet-50/,
  );
  assert.doesNotMatch(
    renderStatus(
      currentPhase({ cooling: history(inside), healing: history(inside) }),
    ),
    /tray-status-pulse/,
  );
});

test("waiting for the immediately following phase permits only exit-date correction", () => {
  const exit: BulkInput = {
    kind: "exit",
    orderId: 5,
    assignmentIds: [10],
    date: "2026-12-22",
  };
  for (const phase of ["germination", "cooling"] as const) {
    const closed = timeline(10, { [phase]: history(outside) });
    const result: ReturnType<typeof planPhase>[number] = planPhase(
      exit,
      eligible,
      new Map([[10, closed]]),
      phase,
    )[0];
    assert.equal(result.kind, "update");
    if (result.kind !== "update") assert.fail("expected revision");
    assert.equal(result.before.id, outside.id);
    assert.equal(result.after.input, outside.input);
    assert.equal(result.after.roomId, outside.roomId);
    assert.equal(result.after.technicianId, outside.technicianId);
    assert.equal(result.after.output, "2026-12-22");
    const unchanged: ReturnType<typeof planPhase>[number] = planPhase(
      { ...exit, date: "2026-12-21" },
      eligible,
      new Map([[10, closed]]),
      phase,
    )[0];
    assert.equal(unchanged.kind, "same");
    const next = phase === "germination" ? "cooling" : "healing";
    const later = timeline(10, {
      [phase]: history(outside),
      [next]: history(inside),
    });
    assert.equal(
      planPhase(exit, eligible, new Map([[10, later]]), phase)[0].kind,
      "invalid",
    );
    assert.equal(
      planPhase(
        { ...exit, date: "2026-12-19" },
        eligible,
        new Map([[10, closed]]),
        phase,
      )[0].kind,
      "invalid",
    );
  }
});

test("tray cards share fixed height and reserve a single row for number and status regardless of labels", () => {
  const cases: CurrentPhase[] = [
    { kind: "waiting", phase: "germination", lastCompleted: null },
    { kind: "waiting", phase: "healing", lastCompleted: "cooling" },
    { kind: "active", phase: "healing", lastCompleted: "cooling" },
    { kind: "complete", lastCompleted: "healing" },
  ];
  for (const current of cases) {
    const markup = renderToStaticMarkup(
      createElement(TrayCard, {
        tray: {
          number: 123456789,
          code: "1234567890".repeat(8),
          room: "اتاق ریکاوری خیلی طولانی برای بررسی اندازه ثابت",
          current,
          selectable: false,
          blockedReason: "عملیات مجاز نیست",
        },
        phase: "healing",
        choice: { checked: false, disabled: false, onChange: () => {} },
      }),
    );
    assert.match(markup, /grid h-19 min-w-0 grid-rows-/);
    assert.match(markup, /flex min-w-0 items-center justify-start gap-1/);
    assert.match(markup, /flex-1 items-center justify-start gap-1/);
    assert.equal((markup.match(/margin-inline-end:0/g) ?? []).length, 2);
    assert.match(markup, /whitespace-nowrap!/);
    assert.match(markup, /font-size:clamp\(/);
    assert.doesNotMatch(markup, /غیرقابل انتخاب|در حال/);
    assert.match(markup, /<input[^>]+disabled/);
    assert.match(markup, /w-fit max-w-full/);
    assert.match(markup, /max-w-\[38cqi\].*اتاق ریکاوری/);
    assert.doesNotMatch(markup, /ant-tooltip|\stitle=/);
  }
});

test("re-entry revises an active existing record without resetting history or inserting a duplicate", () => {
  for (const phase of trayPhases) {
    const row = history(inside);
    const selected = timeline(10, { [phase]: row });
    const request: BulkInput = {
      ...entry,
      assignmentIds: [10],
      date: "2026-12-22",
    };
    const change: ReturnType<typeof planPhase>[number] = planPhase(
      request,
      eligible,
      new Map([[10, selected]]),
      phase,
    )[0];
    assert.equal(change.kind, "update");
    if (change.kind !== "update") assert.fail("expected an update");
    assert.equal(change.before.id, inside.id);
    assert.equal(change.after.input, request.date);
    assert.equal(change.after.output, null);
    const closed = timeline(10, {
      [phase]: history({ ...inside, output: "2026-12-22" }),
    });
    assert.equal(
      planPhase(request, eligible, new Map([[10, closed]]), phase)[0].kind,
      "invalid",
    );
  }
});
