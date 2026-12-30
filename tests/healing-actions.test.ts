import assert from "node:assert/strict";
import { test } from "node:test";
import { createServerLoader } from "./helpers/server-loader";

type RecordData = {
  Tray_RFID_ID: number;
  NurseryRoomID?: number;
  TechnicianID?: number | null;
  InputDate: Date;
  OutputDate: Date | null;
};
type Row = RecordData & { ID: number };
type Stage = "healing" | "germination" | "cooling";
type Sql = { strings: string[]; values: (number | string)[] };
const phaseTables = {
  healing: "Tbl_HealingPhase",
  germination: "Tbl_GerminationPhase",
  cooling: "Tbl_CoolingPhase",
} as const;
const stages = Object.keys(phaseTables) as Stage[];

const utc = (day: number) => new Date(Date.UTC(2026, 11, day));

function setup(seed: Row[] = [], phase: Stage = "healing") {
  let rowsByPhase: Record<Stage, Row[]> = structuredClone({
    healing: [],
    germination: [],
    cooling: [],
    [phase]: seed,
  });
  let writes = 0;
  let invalidWrite = false;
  let transactions = 0;
  let queue: Promise<unknown> = Promise.resolve();
  const tx = {
    tbl_OrderTrayRFID: {
      findMany: async ({
        where,
      }: {
        where: {
          ID: { in: number[] };
          OrderId: number;
          Status: string;
          UnassignedAt: unknown;
        };
      }) => {
        assert.equal(where.Status, "Assigned");
        assert.equal(where.UnassignedAt, null);
        return where.ID.in
          .filter((id) => id < 1000 && where.OrderId === 3)
          .map((id) => ({
            ID: id,
            TrayNo: id + 100,
            RFID_Id: id + 10000,
            OrderId: 3,
            AssignedAt: utc(1),
          }));
      },
    },
    tbl_NurseryRoom: {
      findUnique: async ({ where }: { where: { ID: number } }) =>
        where.ID <= 2 ? where : null,
    },
    tbl_People_Companies: {
      findUnique: async ({ where }: { where: { ID: number } }) =>
        where.ID === 7
          ? { Legal: false }
          : where.ID === 8
            ? { Legal: true }
            : null,
    },
    tbl_HealingPhase: phaseStore("healing"),
    tbl_GerminationPhase: phaseStore("germination"),
    tbl_CoolingPhase: phaseStore("cooling"),
    $queryRaw: async (query: Sql) => {
      const sql = query.strings.join("?");
      assert.match(sql, /a.OrderId = s.OrderId AND a.TrayNo = s.TrayNo/);
      assert.match(sql, /COUNT\(d.ID\)/);
      assert.ok(query.values.length <= 1001);
      return query.values
        .filter((id) => typeof id === "number")
        .flatMap<Record<string, unknown>>((id) => {
          const related = stages.flatMap((stage) => {
            const rows = rowsByPhase[stage].filter(
              (row) =>
                row.Tray_RFID_ID === id ||
                (id === 10 && row.Tray_RFID_ID === 1100),
            );
            if (!rows.length) return [];
            const valid = rows.filter(
              (row) =>
                row.InputDate &&
                (!row.OutputDate || row.OutputDate >= row.InputDate) &&
                (stage !== "healing" || row.NurseryRoomID),
            );
            const record = rows[0];
            return [
              {
                phase: stage,
                assignmentId: id,
                active: Number(valid.some((row) => !row.OutputDate)),
                firstEntry:
                  valid
                    .map((row) => row.InputDate)
                    .sort((a, b) => +a - +b)[0] ?? null,
                lastExit:
                  valid
                    .flatMap((row) => (row.OutputDate ? [row.OutputDate] : []))
                    .sort((a, b) => +b - +a)[0] ?? null,
                count: rows.length,
                recordId: record.ID,
                roomId: record.NurseryRoomID ?? null,
                roomName: null,
                technicianId: record.TechnicianID ?? null,
                activeCount: 1,
                activeId: id,
                identityValid: 1,
              },
            ];
          });
          return related.length
            ? related
            : [
                {
                  phase: null,
                  assignmentId: id,
                  activeCount: 1,
                  activeId: id,
                  identityValid: 1,
                },
              ];
        });
    },
  };
  function phaseStore(stage: Stage) {
    return {
      findMany: async ({
        where,
      }: {
        where: { Tray_RFID_ID: { in: number[] } };
      }) =>
        rowsByPhase[stage].filter((row) =>
          where.Tray_RFID_ID.in.includes(row.Tray_RFID_ID),
        ),
      findUnique: async ({ where }: { where: { ID: number } }) =>
        rowsByPhase[stage].find((row) => row.ID === where.ID),
      delete: async ({ where }: { where: { ID: number } }) => {
        writes++;
        rowsByPhase[stage] = rowsByPhase[stage].filter(
          (row) => row.ID !== where.ID,
        );
      },
      createMany: async ({ data }: { data: RecordData[] }) => {
        assert.ok(data.length <= 100);
        writes++;
        for (const item of data)
          assert.equal("NurseryRoomID" in item, stage === "healing");
        for (const item of data)
          rowsByPhase[stage].push({
            ...item,
            ID: Math.max(0, ...rowsByPhase[stage].map((row) => row.ID)) + 1,
          });
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { ID: { in: number[] } };
        data: Partial<RecordData>;
      }) => {
        writes++;
        const found = rowsByPhase[stage].filter((row) =>
          where.ID.in.includes(row.ID),
        );
        found.forEach((row) => Object.assign(row, data));
        if (invalidWrite) throw new Error("mock write failure");
        return { count: found.length };
      },
      update: async ({
        where,
        data,
      }: {
        where: { ID: number };
        data: Partial<RecordData>;
      }) => {
        writes++;
        const row = rowsByPhase[stage].find((row) => row.ID === where.ID);
        assert.ok(row);
        Object.assign(row, data);
        return row;
      },
    };
  }
  const db = {
    $transaction(
      work: (client: typeof tx) => Promise<unknown>,
      options: { isolationLevel: string },
    ) {
      assert.equal(options.isolationLevel, "Serializable");
      transactions++;
      const workResult = queue.then(async () => {
        const restore = structuredClone(rowsByPhase);
        try {
          return await work(tx);
        } catch (error) {
          rowsByPhase = restore;
          throw error;
        }
      });
      queue = workResult.catch(() => undefined);
      return workResult;
    },
  };
  function load(guest = false) {
    return createServerLoader(db, guest ? null : { status: "ok", id: 12 });
  }
  function phaseActions(guest = false, stage: Stage = phase) {
    const loader = load(guest);
    if (stage === "healing") {
      const actions = loader.load(
        "@/features/healing/actions",
      ) as typeof import("../features/healing/actions");
      return {
        save: actions.saveHealingBatch,
        edit: actions.editHealing,
        remove: actions.deleteHealing,
      };
    }
    if (stage === "germination") {
      const actions = loader.load(
        "@/features/germination/actions",
      ) as typeof import("../features/germination/actions");
      return {
        save: actions.saveGerminationBatch,
        edit: actions.editGermination,
        remove: actions.deleteGermination,
      };
    }
    const actions = loader.load(
      "@/features/cooling/actions",
    ) as typeof import("../features/cooling/actions");
    return {
      save: actions.saveCoolingBatch,
      edit: actions.editCooling,
      remove: actions.deleteCooling,
    };
  }
  return {
    api: load().load(
      "@/features/healing/actions",
    ) as typeof import("../features/healing/actions"),
    guest: load(true).load(
      "@/features/healing/actions",
    ) as typeof import("../features/healing/actions"),
    phaseActions,
    phaseDateLimits: createServerLoader(tx, { status: "ok", id: 12 }).load(
      "@/features/tray-phases/actions",
    ) as typeof import("../features/tray-phases/actions"),
    rows: (stage: Stage = phase) => rowsByPhase[stage],
    writes: () => writes,
    transactions: () => transactions,
    failUpdate: () => {
      invalidWrite = true;
    },
  };
}

const operation = {
  kind: "entry",
  orderId: 3,
  assignmentIds: [10, 20],
  roomId: 1,
  technicianId: 7,
  date: "2026-12-21",
  output: null,
};
const original = {
  ID: 30,
  Tray_RFID_ID: 10,
  NurseryRoomID: 1,
  InputDate: utc(20),
  OutputDate: utc(22),
};

test("requires auth, rejects other orders and bad rooms, and stores allocation rather than tag ID", async () => {
  const f = setup();
  assert.equal((await f.guest.saveHealingBatch(operation)).status, "error");
  assert.equal(f.transactions(), 0);
  assert.equal(
    (await f.api.saveHealingBatch({ ...operation, orderId: 2 })).status,
    "error",
  );
  assert.equal(
    (await f.api.saveHealingBatch({ ...operation, roomId: 99 })).status,
    "error",
  );
  assert.equal(
    (await f.api.saveHealingBatch({ ...operation, assignmentIds: [10, 1001] }))
      .status,
    "error",
  );
  assert.equal(f.writes(), 0);
  for (const id of operation.assignmentIds)
    f.rows("cooling").push({
      ...original,
      ID: id,
      Tray_RFID_ID: id,
      InputDate: utc(19),
      OutputDate: utc(20),
    });
  assert.equal((await f.api.saveHealingBatch(operation)).status, "ok");
  assert.deepEqual(
    f.rows().map((row) => row.Tray_RFID_ID),
    [10, 20],
  );
});

test("completed healing allows confirmed exit correction only, preserving record and entry data", async () => {
  const completed = { ...original, TechnicianID: 7 };
  const active = {
    ...completed,
    ID: 31,
    Tray_RFID_ID: 20,
    OutputDate: null,
  };
  const f = setup([completed, active]);
  assert.equal((await f.api.saveHealingBatch(operation)).status, "error");
  const exit = {
    kind: "exit",
    orderId: 3,
    assignmentIds: [10, 20],
    date: "2026-12-23",
  };
  const limits = await f.phaseDateLimits.getPhaseDateLimits({
    phase: "healing",
    kind: "exit",
    orderId: 3,
    assignmentIds: [10, 20],
  });
  if (limits.status !== "ok") assert.fail(limits.message);
  assert.equal(limits.limits.earliestExit, "2026-12-20");
  assert.equal((await f.guest.saveHealingBatch(exit)).status, "error");
  assert.equal(
    (await f.api.saveHealingBatch({ ...exit, orderId: 2 })).status,
    "error",
  );
  assert.equal(
    (await f.api.saveHealingBatch({ ...exit, date: "2026-12-19" })).status,
    "error",
  );
  assert.equal(
    (await f.phaseActions(false, "cooling").save(exit)).status,
    "error",
  );
  const preview = await f.api.saveHealingBatch(exit);
  if (preview.status !== "confirm") assert.fail(preview.message);
  assert.equal(preview.summary?.update, 2);
  assert.equal(preview.summary?.create, 0);
  assert.equal(f.writes(), 0);
  f.rows()[0].OutputDate = utc(21);
  const stale = await f.api.saveHealingBatch(exit, preview.token);
  if (stale.status !== "confirm") assert.fail(stale.message);
  assert.equal(f.writes(), 0);
  assert.equal((await f.api.saveHealingBatch(exit, stale.token)).status, "ok");
  assert.deepEqual(f.rows(), [
    { ...completed, OutputDate: utc(23) },
    { ...active, OutputDate: utc(23) },
  ]);
  assert.equal(f.writes(), 1);
  assert.equal((await f.api.saveHealingBatch(exit)).status, "ok");
  assert.equal(f.writes(), 1);
  assert.equal((await f.api.saveHealingBatch(operation)).status, "error");
});

test("group failure rolls back and concurrent repeats cannot duplicate allocations", async () => {
  const f = setup([
    { ...original, OutputDate: null },
    { ...original, ID: 31, Tray_RFID_ID: 20, OutputDate: null },
  ]);
  const exit = {
    kind: "exit",
    orderId: 3,
    assignmentIds: [10, 20],
    date: "2026-12-24",
  };
  const preview = await f.api.saveHealingBatch(exit);
  if (preview.status !== "confirm") assert.fail(preview.message);
  const before = structuredClone(f.rows());
  f.failUpdate();
  assert.equal(
    (await f.api.saveHealingBatch(exit, preview.token)).status,
    "error",
  );
  assert.deepEqual(f.rows(), before);
  const fresh = setup([], "germination");
  const batch = {
    ...operation,
    roomId: null,
    assignmentIds: Array.from({ length: 251 }, (_, i) => i + 1),
  };
  const actions = fresh.phaseActions();
  const results = await Promise.all([actions.save(batch), actions.save(batch)]);
  assert.deepEqual(results.map((r) => r.status).sort(), ["ok", "ok"]);
  assert.equal(fresh.rows().length, 251);
  assert.equal(fresh.writes(), 3);
});

test("edit clears exit only after confirmation and preserves the assignment and other rows", async () => {
  const other = { ...original, ID: 31, Tray_RFID_ID: 20 };
  const f = setup([original, other]);
  const draft = {
    id: original.ID,
    technicianId: 7,
    roomId: 2,
    input: "2026-12-20",
    output: null,
    expected: { roomId: 1, input: "2026-12-20", output: "2026-12-22" },
  };
  const preview = await f.api.editHealing(draft);
  if (preview.status !== "confirm") assert.fail("preview expected");
  assert.equal(f.writes(), 0);
  assert.equal((await f.api.editHealing(draft, preview.token)).status, "ok");
  assert.deepEqual(f.rows(), [
    { ...original, NurseryRoomID: 2, TechnicianID: 7, OutputDate: null },
    other,
  ]);
});

test("range and search are inclusive, scoped to the selected order; selection uses the same filter", async () => {
  const queries: unknown[] = [];
  const loader = createServerLoader({
    tbl_OrderTrayRFID: {
      findMany: async (query: unknown) => {
        queries.push(query);
        return [
          { ID: 14, TrayNo: 100 },
          { ID: 21, TrayNo: 150 },
        ];
      },
    },
    $queryRaw: async () =>
      [14, 21].map((id) => ({
        assignmentId: id,
        phase: null,
        identityValid: 1,
        activeCount: 1,
        activeId: id,
      })),
  });
  const api = loader.load(
    "@/features/germination/actions",
  ) as typeof import("../features/germination/actions");
  const result = await api.selectGerminationTrays({
    orderId: 3,
    kind: "entry",
    search: "100",
    range: { from: 100, to: 150 },
  });
  assert.equal(result.status, "ok");
  if (result.status !== "ok") return;
  assert.deepEqual(result.ids, [14, 21]);
  const scope = JSON.stringify(queries[0]);
  assert.match(scope, /"OrderId":3/);
  assert.match(scope, /"gte":100,"lte":150/);
  assert.match(scope, /"contains":"100"/);
});

test("historical grid keeps the original assignment and marks missing tray links as incomplete", async () => {
  const queries: unknown[] = [];
  const api = createServerLoader({
    tbl_HealingPhase: {
      findMany: async (query: unknown) => {
        queries.push(query);
        return [
          {
            ...original,
            Tbl_NurseryRoom: null,
            Tbl_OrderTrayRFID: {
              ID: 10,
              TrayNo: 100,
              Tbl_RFID_Tags: { RFIDTagCode: "0100" },
              Tbl_Orders: { ID: 3, OrderCode: "O-0003" },
            },
          },
          {
            ...original,
            ID: 31,
            Tray_RFID_ID: null,
            Tbl_NurseryRoom: null,
            Tbl_OrderTrayRFID: null,
          },
        ];
      },
      count: async () => 42,
    },
  }).load(
    "@/features/healing/actions",
  ) as typeof import("../features/healing/actions");
  const result = await api.listHealing({
    search: "",
    page: 2,
    pageSize: 20,
    sortOrder: null,
    sortField: null,
    roomId: null,
    status: null,
  });
  if (result.status !== "ok") assert.fail(result.message);
  assert.equal(result.total, 42);
  assert.equal(result.rows[0].technicianId, null);
  assert.equal(result.rows[0].technician, null);
  assert.deepEqual(
    result.rows.map(({ order, state }) => [order, state]),
    [
      ["O-0003", "outside"],
      [null, "invalid"],
    ],
  );
  assert.match(JSON.stringify(queries[0]), /"skip":20/);
  assert.doesNotMatch(JSON.stringify(queries[0]), /"Assigned"/);
});

test("direct requests cannot combine entry and exit or bypass the sequential workflow", async () => {
  const f = setup([], "germination");
  const germination = f.phaseActions(false, "germination"),
    cooling = f.phaseActions(false, "cooling"),
    healing = f.phaseActions(false, "healing");
  const ids = [10],
    entry = { ...operation, assignmentIds: ids, roomId: null };
  const exit = {
    kind: "exit",
    orderId: 3,
    assignmentIds: ids,
    date: "2026-12-21",
  };
  assert.equal((await cooling.save(entry)).status, "error");
  assert.equal((await healing.save({ ...entry, roomId: 1 })).status, "error");
  assert.equal(
    (await germination.save({ ...entry, output: "2026-12-21" })).status,
    "error",
  );
  assert.equal((await germination.save(exit)).status, "error");
  assert.equal((await germination.save(entry)).status, "ok");
  assert.equal((await cooling.save(entry)).status, "error");
  const finish = async (actions: ReturnType<typeof f.phaseActions>) => {
    const preview = await actions.save(exit);
    if (preview.status !== "confirm") assert.fail(preview.message);
    assert.equal((await actions.save(exit, preview.token)).status, "ok");
    assert.equal((await actions.save(exit)).status, "ok");
  };
  await finish(germination);
  assert.equal((await germination.save(entry)).status, "error");
  assert.equal((await healing.save({ ...entry, roomId: 1 })).status, "error");
  assert.equal((await cooling.save(entry)).status, "ok");
  await finish(cooling);
  assert.equal((await cooling.save(entry)).status, "error");
  assert.equal((await healing.save({ ...entry, roomId: 1 })).status, "ok");
  await finish(healing);
  for (const [actions, roomId] of [
    [germination, null],
    [cooling, null],
    [healing, 1],
  ] as const)
    assert.equal((await actions.save({ ...entry, roomId })).status, "error");
  assert.equal(f.rows("germination").length, 1);
  assert.equal(f.rows("cooling").length, 1);
  assert.equal(f.rows("healing").length, 1);
});

test("slider bounds are read from the active assignments of one order", async () => {
  const queries: unknown[] = [];
  const loader = createServerLoader({
    tbl_OrderTrayRFID: {
      aggregate: async (query: unknown) => {
        queries.push(query);
        return { _min: { TrayNo: 10 }, _max: { TrayNo: 350 } };
      },
    },
  });
  const api = loader.load(
    "@/features/healing/actions",
  ) as typeof import("../features/healing/actions");
  assert.deepEqual(await api.healingTrayBounds(3), {
    status: "ok",
    range: { from: 10, to: 350 },
  });
  assert.deepEqual(queries, [
    {
      where: {
        Status: "Assigned",
        UnassignedAt: null,
        AssignedAt: { not: null },
        OrderId: 3,
        RFID_Id: { gt: 0 },
        TrayNo: { gte: 0 },
      },
      _min: { TrayNo: true },
      _max: { TrayNo: true },
    },
  ]);
});

test("bulk selection permits completed healing exits while excluding ambiguous histories and re-entry", async () => {
  const ids = [1, 2, 3, 4, 5];
  const loader = createServerLoader({
    tbl_OrderTrayRFID: {
      findMany: async () => ids.map((ID) => ({ ID, TrayNo: ID })),
    },
    $queryRaw: async () =>
      ids.map((id) => ({
        assignmentId: id,
        phase: id === 1 ? "cooling" : "healing",
        identityValid: 1,
        activeCount: 1,
        activeId: id,
        count: id === 3 ? 2 : 1,
        recordId: id,
        firstEntry: id === 4 ? null : utc(20),
        lastExit: id === 5 || id === 4 ? null : utc(21),
        active: Number(id === 5),
        roomId: 1,
      })),
  });
  const api = loader.load(
    "@/features/healing/actions",
  ) as typeof import("../features/healing/actions");
  const q = { orderId: 3, search: "", filter: "all" };
  const entry = await api.selectHealingTrays({ ...q, kind: "entry" });
  const exit = await api.selectHealingTrays({ ...q, kind: "exit" });
  if (entry.status !== "ok" || exit.status !== "ok")
    assert.fail("selection failed");
  assert.deepEqual(entry.ids, [1, 5]);
  assert.deepEqual(exit.ids, [2, 5]);
  const completed = await api.selectHealingTrays({
    ...q,
    kind: "exit",
    filter: "observed",
  });
  if (completed.status !== "ok") assert.fail(completed.message);
  assert.deepEqual(completed.ids, [2]);
  const cards = await api.listHealingTrays({
    ...q,
    kind: "exit",
    filter: "default",
    page: 1,
    pageSize: 12,
    sortField: "number",
    sortOrder: "asc",
  });
  if (cards.status !== "ok") assert.fail(cards.message);
  assert.deepEqual(
    cards.rows.map(({ id, selectable }) => [id, selectable]),
    [
      [2, true],
      [5, true],
    ],
  );
});

test("tray cards and bounds use the same filtered assignment set", async () => {
  const scopes: unknown[] = [];
  const api = createServerLoader({
    tbl_OrderTrayRFID: {
      findMany: async ({ where }: { where: unknown }) => {
        scopes.push(where);
        return [{ ID: 20, TrayNo: 7, Tbl_RFID_Tags: { RFIDTagCode: "007" } }];
      },
    },
    $queryRaw: async () => [
      {
        assignmentId: 20,
        phase: null,
        identityValid: 1,
        activeCount: 1,
        activeId: 20,
      },
    ],
  }).load(
    "@/features/germination/actions",
  ) as typeof import("../features/germination/actions");
  const result = await api.listGerminationTrays({
    orderId: 3,
    search: "۷",
    page: 1,
    pageSize: 12,
    sortField: "number",
    sortOrder: "asc",
    kind: "entry",
  });
  if (result.status !== "ok") assert.fail(result.message);
  assert.match(JSON.stringify(scopes[0]), /"TrayNo":7/);
  assert.deepEqual(result.bounds, { from: 7, to: 7 });
  assert.equal(result.total, 1);
  assert.equal(result.selectableTotal, 1);
  assert.equal(result.rows[0].current.kind, "waiting");
});

test("healing deletion requires a session and an unchanged row and leaves other records intact", async () => {
  const second = { ...original, ID: 31, Tray_RFID_ID: 20 };
  const f = setup([original, second]);
  f.rows("cooling").push({
    ...original,
    ID: 40,
    Tray_RFID_ID: 10,
    InputDate: utc(18),
    OutputDate: utc(20),
  });
  const request = {
    id: 30,
    expected: { roomId: 1, input: "2026-12-20", output: "2026-12-22" },
  };
  assert.equal((await f.guest.deleteHealing(request)).status, "error");
  assert.equal(
    (await f.api.deleteHealing({ ...request, id: 0 })).status,
    "error",
  );
  assert.equal(
    (
      await f.api.deleteHealing({
        ...request,
        expected: { ...request.expected, output: null },
      })
    ).status,
    "error",
  );
  assert.equal(f.writes(), 0);
  assert.equal((await f.api.deleteHealing(request)).status, "ok");
  assert.deepEqual(f.rows(), [second]);
  assert.equal((await f.api.deleteHealing(request)).status, "error");
  assert.equal(f.writes(), 1);
});

test("slider range filters cards and counts before server-side pagination", async () => {
  const scopes: unknown[] = [];
  const api = createServerLoader({
    tbl_OrderTrayRFID: {
      findMany: async ({ where }: { where: unknown }) => {
        scopes.push(where);
        return [50, 51, 75].map((ID) => ({ ID, TrayNo: ID }));
      },
    },
    $queryRaw: async () =>
      [50, 51, 75].map((id) => ({
        assignmentId: id,
        phase: null,
        identityValid: 1,
        activeCount: 1,
        activeId: id,
      })),
  }).load(
    "@/features/germination/actions",
  ) as typeof import("../features/germination/actions");
  const result = await api.listGerminationTrays({
    orderId: 3,
    search: "",
    range: { from: 50, to: 75 },
    page: 2,
    pageSize: 2,
    sortField: "number",
    sortOrder: "asc",
    kind: "entry",
  });
  if (result.status !== "ok") assert.fail(result.message);
  assert.equal(result.total, 3);
  assert.deepEqual(
    result.rows.map((r) => r.id),
    [75],
  );
  assert.match(JSON.stringify(scopes[0]), /"TrayNo":\{"gte":50,"lte":75\}/);
});
test("healing saves more than 500 eligible trays in one transaction", async () => {
  const f = setup();
  const ids = Array.from({ length: 650 }, (_, i) => i + 1);
  f.rows("cooling").push(
    ...ids.map((id) => ({
      ...original,
      ID: id,
      Tray_RFID_ID: id,
      InputDate: utc(19),
      OutputDate: utc(20),
    })),
  );
  assert.equal(
    (await f.api.saveHealingBatch({ ...operation, assignmentIds: ids })).status,
    "ok",
  );
  assert.equal(f.rows().length, 650);
  assert.equal(f.transactions(), 1);
});

test("history searches all displayed fields and normalized terms before pagination", async () => {
  const calls: Array<{ strings: string[]; values: unknown[] }> = [];
  const api = createServerLoader({
    $queryRaw: async (query: (typeof calls)[number]) => {
      if (query.strings[0].includes("WITH selected AS")) return [];
      calls.push(query);
      return [
        {
          ...original,
          OrderCode: "ORD-0002",
          TrayNo: 1074,
          RFIDTagCode: "01074",
          NurseryRoomName: "اتاق یک",
          stateKey: "outside",
          total: 23,
        },
      ];
    },
  }).load(
    "@/features/healing/actions",
  ) as typeof import("../features/healing/actions");
  const input = {
    page: 2,
    pageSize: 20,
    sortField: "output",
    sortOrder: "desc",
    roomId: null,
    status: null,
  };
  const result = await api.listHealing({
    ...input,
    search: "خارج‌شده ۱۰۷۴ ۱۴۰۵/۱۰/۰۱ اتاق ORD-0002",
  });
  if (result.status !== "ok") assert.fail(result.message);
  assert.equal(result.total, 23);
  assert.equal(result.rows[0].state, "outside");
  assert.equal(result.rows[0].room, "اتاق یک");
  const sql = calls[0].strings.join("?");
  assert.match(
    sql,
    /CHARINDEX[\s\S]*ORDER BY OutputDate DESC, ID DESC\s+OFFSET/,
  );
  assert.match(sql, /FORMAT\(h.InputDate/);
  assert.match(sql, /FORMAT\(h.OutputDate/);
  for (const term of [
    "خارج",
    "شده",
    "1074",
    "1405/10/01",
    "اتاق",
    "ord-0002",
  ]) {
    assert.ok(calls[0].values.includes(term));
    assert.ok(!sql.includes(term));
  }
  await api.listHealing({
    ...input,
    search: "خارج شده 1074 1405/10/01 اتاق ord-0002",
  });
  assert.deepEqual(calls[0].values, calls[1].values);
  await api.listHealing({ ...input, search: "گیرایی و سازگاری" });
  assert.ok(calls[2].values.includes("گیرایی"));
  assert.doesNotMatch(calls[2].strings.join("?"), /FORMAT\(/);
});

for (const phase of ["germination", "cooling"] as const) {
  test(
    phase +
      " validates large batches, requires current confirmation for exits and preserves entry data",
    async () => {
      const f = setup([], phase),
        actions = f.phaseActions();
      const ids = Array.from({ length: 601 }, (_, i) => i + 1);
      if (phase === "cooling")
        f.rows("germination").push(
          ...ids.map((id) => ({
            ...original,
            ID: id,
            Tray_RFID_ID: id,
            OutputDate: utc(20),
            InputDate: utc(19),
          })),
        );
      const entry = { ...operation, roomId: null, assignmentIds: ids };
      assert.equal((await f.phaseActions(true).save(entry)).status, "error");
      for (const bad of [
        { ...entry, roomId: 1 },
        { ...entry, orderId: 2 },
        { ...entry, assignmentIds: [10, 1001] },
        { ...entry, technicianId: 8 },
        { ...entry, technicianId: 9 },
      ])
        assert.equal((await actions.save(bad)).status, "error");
      assert.equal(f.writes(), 0);
      const results = await Promise.all([
        actions.save(entry),
        actions.save(entry),
      ]);
      assert.deepEqual(results.map((r) => r.status).sort(), ["ok", "ok"]);
      assert.equal(f.rows().length, 601);
      assert.equal(f.writes(), 7);
      const exit = {
        kind: "exit",
        orderId: 3,
        assignmentIds: [10, 20],
        date: "2026-12-22",
      };
      assert.equal(
        (await actions.save({ ...exit, date: "2026-12-20" })).status,
        "error",
      );
      assert.equal(
        (await actions.save({ ...exit, technicianId: 8 })).status,
        "error",
      );
      const preview = await actions.save(exit);
      if (preview.status !== "confirm") assert.fail(preview.message);
      f.rows().find((row) => row.Tray_RFID_ID === 10)!.TechnicianID = null;
      const stale = await actions.save(exit, preview.token);
      if (stale.status !== "confirm") assert.fail(stale.message);
      assert.equal(f.writes(), 7);
      assert.equal((await actions.save(exit, stale.token)).status, "ok");
      assert.equal((await actions.save(exit)).status, "ok");
      assert.deepEqual(
        f
          .rows()
          .filter((row) => exit.assignmentIds.includes(row.Tray_RFID_ID))
          .map((row) => [row.InputDate, row.OutputDate, row.TechnicianID]),
        [
          [utc(21), utc(22), null],
          [utc(21), utc(22), 7],
        ],
      );
    },
  );
  test(
    phase +
      " ambiguous history cannot be implicitly repaired, overwritten or deleted",
    async () => {
      const seed = {
        ID: 30,
        Tray_RFID_ID: 10,
        TechnicianID: null,
        InputDate: utc(20),
        OutputDate: utc(22),
      };
      const f = setup([seed, { ...seed, ID: 31 }], phase),
        actions = f.phaseActions();
      const expected = {
        roomId: null,
        technicianId: null,
        input: "2026-12-20",
        output: "2026-12-22",
      };
      assert.equal(
        (await actions.save({ ...operation, roomId: null })).status,
        "error",
      );
      assert.equal(
        (
          await actions.edit({
            id: 30,
            technicianId: 7,
            input: expected.input,
            output: null,
            expected,
          })
        ).status,
        "error",
      );
      assert.equal(
        (await actions.remove({ id: 30, expected })).status,
        "error",
      );
      assert.equal(f.writes(), 0);
    },
  );
}

test("history queries use the selected phase, parameterize technician searches and count empty pages", async () => {
  const calls: Array<{ strings: string[]; values: unknown[] }> = [];
  const loader = createServerLoader({
    $queryRaw: async (query: (typeof calls)[number]) => {
      if (query.strings[0].includes("WITH selected AS")) return [];
      calls.push(query);
      return [
        query.values.includes(20)
          ? { ID: null, total: 2 }
          : {
              ...original,
              TechnicianID: 7,
              TechnicianName: "علی رضایی",
              stateKey: "inside",
              total: 2,
            },
      ];
    },
  });
  const { listGermination } = loader.load(
    "@/features/germination/actions",
  ) as typeof import("../features/germination/actions");
  const { listCooling } = loader.load(
    "@/features/cooling/actions",
  ) as typeof import("../features/cooling/actions");
  const query = {
    page: 1,
    pageSize: 20,
    search: "علي",
    sortField: "technician",
    sortOrder: "asc",
    roomId: null,
    status: null,
  };
  const result = await listGermination({ ...query, pageSize: 25 });
  if (result.status !== "ok") assert.fail(result.message);
  assert.equal(result.rows[0].technicianId, 7);
  assert.equal(result.rows[0].technician, "علی رضایی");
  assert.match(calls[0].strings.join("?"), /FROM Tbl_GerminationPhase h/);
  assert.match(
    calls[0].strings.join("?"),
    /ORDER BY TechnicianName ASC, ID DESC/,
  );
  assert.ok(calls[0].values.includes("علی"));
  assert.doesNotMatch(calls[0].strings.join("?"), /علی|JOIN Tbl_NurseryRoom/);
  assert.deepEqual(await listCooling({ ...query, page: 2 }), {
    status: "ok",
    rows: [],
    total: 2,
  });
  assert.match(calls[1].strings.join("?"), /FROM Tbl_CoolingPhase h/);
});

test("an open phase blocks forward and reverse entry, including a replacement RFID assignment", async () => {
  for (const source of stages) {
    const active = { ...original, Tray_RFID_ID: 1100, OutputDate: null };
    const f = setup([active], source);
    for (const target of stages.filter((stage) => stage !== source)) {
      const result = await f.phaseActions(false, target).save({
        ...operation,
        roomId: target === "healing" ? 1 : null,
      });
      assert.equal(result.status, "error");
      assert.match(
        result.message,
        new RegExp(
          {
            germination: "جوانه‌زنی",
            cooling: "اتاق سرد",
            healing: "گیرایی و سازگاری",
          }[source],
        ),
      );
      assert.equal(f.rows(target).length, 0);
    }
    assert.equal(f.writes(), 0);
  }
});

test("concurrent entries to different phases are exclusive, then exit permits moving on", async () => {
  const f = setup();
  const germination = f.phaseActions(false, "germination");
  const cooling = f.phaseActions(false, "cooling");
  const entry = { ...operation, roomId: null };
  const results = await Promise.all([
    germination.save(entry),
    cooling.save(entry),
  ]);
  assert.deepEqual(results.map(({ status }) => status).sort(), ["error", "ok"]);
  const [inside, waiting] =
    results[0].status === "ok"
      ? [germination, cooling]
      : [cooling, germination];
  const exit = {
    kind: "exit",
    orderId: 3,
    assignmentIds: [10, 20],
    date: "2026-12-22",
  };
  const preview = await inside.save(exit);
  if (preview.status !== "confirm") assert.fail("exit preview expected");
  assert.equal((await inside.save(exit, preview.token)).status, "ok");
  assert.equal(
    (await waiting.save({ ...entry, date: "2026-12-22" })).status,
    "ok",
  );
});

test("a next-phase entry after confirmation blocks stale correction and prior-stage registrations", async () => {
  const seed = { ...original, NurseryRoomID: undefined };
  const f = setup([seed], "germination"),
    target = f.phaseActions();
  const expected = { roomId: null, input: "2026-12-20", output: "2026-12-22" };
  const draft = {
    id: 30,
    roomId: null,
    technicianId: 7,
    input: expected.input,
    output: null,
    expected,
  };
  const preview = await target.edit(draft);
  if (preview.status !== "confirm") assert.fail(preview.message);
  f.rows("cooling").push({
    ...seed,
    ID: 1,
    InputDate: utc(22),
    OutputDate: null,
  });
  assert.equal((await target.edit(draft, preview.token)).status, "error");
  assert.equal(
    (await target.save({ ...operation, roomId: null })).status,
    "error",
  );
  assert.equal((await target.remove({ id: 30, expected })).status, "error");
  assert.equal(f.writes(), 0);
});

test("group selection, cards and counts share exact state across filters and phases", async () => {
  const ids = [10, 20, 30, 40, 50, 60, 70];
  const states = [
    { id: 20, phase: "germination", active: 1 },
    { id: 30, phase: "germination", active: 0 },
    { id: 40, phase: "cooling", active: 1 },
    { id: 50, phase: "cooling", active: 0 },
    { id: 60, phase: "healing", active: 1 },
    { id: 70, phase: "healing", active: 0 },
  ];
  const loader = createServerLoader({
    tbl_OrderTrayRFID: {
      findMany: async () => ids.map((ID) => ({ ID, TrayNo: ID })),
    },
    $queryRaw: async () =>
      ids.map((id) => {
        const state = states.find((r) => r.id === id);
        return {
          assignmentId: id,
          phase: state?.phase ?? null,
          active: state?.active ?? 0,
          count: 1,
          recordId: id,
          firstEntry: utc(20),
          lastExit: state?.active ? null : utc(21),
          activeCount: 1,
          activeId: id,
          identityValid: 1,
          roomId: 1,
        };
      }),
  });
  const actions = [
    loader.load(
      "@/features/germination/actions",
    ) as typeof import("../features/germination/actions"),
    loader.load(
      "@/features/cooling/actions",
    ) as typeof import("../features/cooling/actions"),
    loader.load(
      "@/features/healing/actions",
    ) as typeof import("../features/healing/actions"),
  ];
  const pagers = [actions[0], actions[1], actions[2]];
  const pairs = [
    {
      list: (pagers[0] as typeof import("../features/germination/actions"))
        .listGerminationTrays,
      select: (pagers[0] as typeof import("../features/germination/actions"))
        .selectGerminationTrays,
    },
    {
      list: (pagers[1] as typeof import("../features/cooling/actions"))
        .listCoolingTrays,
      select: (pagers[1] as typeof import("../features/cooling/actions"))
        .selectCoolingTrays,
    },
    {
      list: (pagers[2] as typeof import("../features/healing/actions"))
        .listHealingTrays,
      select: (pagers[2] as typeof import("../features/healing/actions"))
        .selectHealingTrays,
    },
  ];
  const q = {
    orderId: 3,
    search: "",
    page: 1,
    pageSize: 10,
    sortField: null,
    sortOrder: null,
  };
  for (const [i, { list, select }] of pairs.entries()) {
    const entry = await list({ ...q, kind: "entry" }),
      exit = await list({ ...q, kind: "exit" });
    if (entry.status !== "ok" || exit.status !== "ok")
      assert.fail("cards failed");
    assert.deepEqual(
      entry.rows.map((r) => r.id),
      [10 + i * 20],
    );
    assert.deepEqual(
      exit.rows.map((r) => [r.id, r.selectable]),
      [
        [20 + i * 20, true],
        [30 + i * 20, true],
      ],
    );
    const activeEntries = await list({
      ...q,
      kind: "entry",
      filter: "observed",
    });
    if (activeEntries.status !== "ok") assert.fail(activeEntries.message);
    assert.deepEqual(
      activeEntries.rows.map((row) => [row.id, row.selectable]),
      [[20 + i * 20, true]],
    );
    const entryGroup = await select({
      orderId: 3,
      search: "",
      kind: "entry",
      filter: "observed",
    });
    if (entryGroup.status !== "ok") assert.fail(entryGroup.message);
    assert.deepEqual(entryGroup.ids, [20 + i * 20]);
    const group = await select({
      orderId: 3,
      search: "",
      kind: "exit",
      filter: "all",
    });
    if (group.status !== "ok") assert.fail(group.message);
    assert.deepEqual(group.ids, [20 + i * 20, 30 + i * 20]);
  }
});

test("entries and edits require a natural-person technician, but closing a legacy record preserves its values", async () => {
  for (const stage of stages) {
    const f = setup([{ ...original, OutputDate: null }], stage);
    const actions = f.phaseActions();
    const roomId = stage === "healing" ? 1 : null;
    const inputs = { ...operation, roomId };
    assert.equal(
      (await actions.save({ ...inputs, technicianId: undefined })).status,
      "error",
    );
    assert.equal(
      (await actions.save({ ...inputs, technicianId: 8 })).status,
      "error",
    );
    const expected = { roomId, input: "2026-12-20", output: null };
    assert.equal(
      (await actions.edit({ id: original.ID, ...expected, expected })).status,
      "error",
    );
    const exit = {
      kind: "exit",
      orderId: 3,
      assignmentIds: [10],
      date: "2026-12-23",
    };
    const preview = await actions.save(exit);
    if (preview.status !== "confirm") assert.fail(preview.message);
    assert.equal((await actions.save(exit, preview.token)).status, "ok");
    assert.equal(f.rows()[0].TechnicianID, undefined);
    assert.deepEqual(f.rows()[0].InputDate, utc(20));
  }
});

test("RFID reassignment retains state and dates, duplicates fail closed; same day is allowed", async () => {
  const f = setup(
    [{ ...original, Tray_RFID_ID: 1100, OutputDate: utc(22) }],
    "germination",
  );
  const cooling = f.phaseActions(false, "cooling");
  const entry = {
    ...operation,
    assignmentIds: [10],
    roomId: null,
    date: "2026-12-21",
  };
  assert.equal((await cooling.save(entry)).status, "error");
  assert.equal(
    (await cooling.save({ ...entry, date: "2026-12-22" })).status,
    "ok",
  );
  assert.equal(
    (await f.phaseActions(false, "germination").save(entry)).status,
    "error",
  );
  const legacy = setup(
    [
      { ...original, Tray_RFID_ID: 1100 },
      { ...original, ID: 31 },
    ],
    "germination",
  );
  assert.equal(
    (
      await legacy
        .phaseActions(false, "cooling")
        .save({ ...entry, date: "2026-12-23" })
    ).status,
    "error",
  );
  assert.equal(legacy.writes(), 0);
});

test("exit and historical edit cannot overlap the next phase or reopen a completed earlier phase", async () => {
  const f = setup(
    [
      {
        ID: original.ID,
        Tray_RFID_ID: 10,
        InputDate: utc(20),
        OutputDate: utc(22),
      },
    ],
    "germination",
  );
  f.rows("healing").push({
    ...original,
    InputDate: utc(23),
    OutputDate: utc(24),
  });
  const actions = f.phaseActions();
  const exit = {
    kind: "exit",
    orderId: 3,
    assignmentIds: [10],
    date: "2026-12-24",
  };
  const late = await actions.save(exit);
  assert.equal(late.status, "error");
  assert.match(late.message, /مجاز نیست/);
  const expected = { roomId: null, input: "2026-12-20", output: "2026-12-22" };
  const edit = { id: original.ID, technicianId: 7, ...expected, expected };
  assert.equal((await actions.edit({ ...edit, output: null })).status, "error");
  assert.equal(
    (await actions.edit({ ...edit, input: "2026-12-25", output: "2026-12-25" }))
      .status,
    "error",
  );
  assert.equal(f.writes(), 0);
  assert.equal(
    (await actions.edit({ ...edit, output: "2026-12-23" })).status,
    "error",
  );
});

test("a changed prior exit after preview rejects the entire large group", async () => {
  const ids = Array.from({ length: 601 }, (_, i) => i + 1);
  const f = setup(
    ids.map((id) => ({
      ...original,
      ID: id,
      Tray_RFID_ID: id,
      InputDate: utc(22),
      OutputDate: null,
    })),
    "cooling",
  );
  f.rows("germination").push(
    ...ids.map((id) => ({
      ...original,
      ID: id,
      Tray_RFID_ID: id,
      InputDate: utc(19),
      OutputDate: utc(21),
    })),
  );
  const actions = f.phaseActions();
  const batch = {
    kind: "exit",
    orderId: 3,
    assignmentIds: ids,
    date: "2026-12-24",
  };
  const preview = await actions.save(batch);
  if (preview.status !== "confirm") assert.fail(preview.message);
  f.rows("germination")[600].OutputDate = utc(23);
  const rejected = await actions.save(batch, preview.token);
  assert.equal(rejected.status, "error");
  assert.equal(f.writes(), 0);
  assert.equal(f.rows().filter((row) => row.OutputDate !== null).length, 0);
});

test("default, active-only, and all filters use one batched history read and retain paging", async () => {
  const calls: Sql[] = [];
  const api = createServerLoader({
    tbl_OrderTrayRFID: {
      findMany: async () => [20, 21, 22].map((ID) => ({ ID, TrayNo: ID })),
    },
    $queryRaw: async (query: Sql) => {
      calls.push(query);
      return [
        {
          assignmentId: 20,
          phase: "cooling",
          active: 0,
          firstEntry: utc(12),
          lastExit: utc(20),
          count: 1,
          recordId: 1,
          activeCount: 1,
          activeId: 20,
          identityValid: 1,
        },
        {
          assignmentId: 21,
          phase: "healing",
          active: 1,
          firstEntry: utc(20),
          lastExit: null,
          count: 1,
          recordId: 2,
          activeCount: 1,
          activeId: 21,
          identityValid: 1,
          roomId: 1,
        },
        {
          assignmentId: 22,
          phase: null,
          activeCount: 1,
          activeId: 22,
          identityValid: 1,
        },
      ];
    },
  }).load(
    "@/features/healing/actions",
  ) as typeof import("../features/healing/actions");
  const q = {
    orderId: 3,
    search: "۲۰",
    kind: "entry",
    range: { from: 10, to: 30 },
  };
  const page = await api.listHealingTrays({
    ...q,
    page: 1,
    pageSize: 10,
    sortField: "code",
    sortOrder: "desc",
  });
  if (page.status !== "ok") assert.fail(page.message);
  assert.deepEqual(
    page.rows.map((r) => r.id),
    [20],
  );
  assert.equal(page.selectableTotal, 1);
  const selection = await api.selectHealingTrays({ ...q, filter: "observed" });
  if (selection.status !== "ok") assert.fail(selection.message);
  assert.deepEqual(selection.ids, [21]);
  assert.equal(calls.length, 2);
  assert.match(calls[0].strings.join("?"), /GROUP BY s.ID,d.phase/);
});

test("calendar limits action returns highest eligible preceding exit and rejects other orders", async () => {
  const dates = [10, 20].map((id) => ({
    assignmentId: id,
    phase: "germination",
    firstEntry: utc(12),
    lastExit: utc(id === 10 ? 20 : 22),
    active: 0,
    count: 1,
    recordId: id,
    activeId: id,
    activeCount: 1,
    identityValid: 1,
  }));
  const loader = createServerLoader({
    $queryRaw: async () => dates,
    tbl_OrderTrayRFID: {
      findMany: async ({
        where,
      }: {
        where: { OrderId: number; ID: { in: number[] } };
      }) => (where.OrderId === 3 ? where.ID.in.map((ID) => ({ ID })) : []),
    },
  });
  const api = loader.load(
    "@/features/tray-phases/actions",
  ) as typeof import("../features/tray-phases/actions");
  const input = {
    orderId: 3,
    assignmentIds: [10, 20],
    phase: "cooling",
    kind: "entry",
  };
  const result = await api.getPhaseDateLimits(input);
  if (result.status !== "ok") assert.fail(result.message);
  assert.deepEqual(result.limits, {
    earliestEntry: { date: "2026-12-22", phase: "germination" },
    latest: null,
    earliestExit: null,
  });
  assert.equal(
    (await api.getPhaseDateLimits({ ...input, orderId: 4 })).status,
    "error",
  );
});

test("replacement RFID can close the actual earlier phase record without resetting the identity", async () => {
  const f = setup(
    [{ ...original, Tray_RFID_ID: 1100, OutputDate: null }],
    "germination",
  );
  const actions = f.phaseActions();
  const exit = {
    kind: "exit",
    orderId: 3,
    assignmentIds: [10],
    date: "2026-12-22",
  };
  const preview = await actions.save(exit);
  if (preview.status !== "confirm") assert.fail(preview.message);
  assert.equal((await actions.save(exit, preview.token)).status, "ok");
  assert.equal(f.rows()[0].Tray_RFID_ID, 1100);
  assert.deepEqual(f.rows()[0].OutputDate, utc(22));
  assert.equal(
    (await actions.save({ ...operation, roomId: null, assignmentIds: [10] }))
      .status,
    "error",
  );
});
test("a genuinely ambiguous or sparse legacy record cannot be deleted to reset progress", async () => {
  const f = setup([original]);
  assert.equal(
    (
      await f.api.deleteHealing({
        id: 30,
        expected: { roomId: 1, input: "2026-12-20", output: "2026-12-22" },
      })
    ).status,
    "error",
  );
  assert.equal(f.writes(), 0);
});
test("group selection reads histories in bounded batches above SQL Server parameter limits", async () => {
  const ids = Array.from({ length: 2401 }, (_, i) => i + 1);
  let queries = 0;
  const loader = createServerLoader({
    tbl_OrderTrayRFID: {
      findMany: async () => ids.map((ID) => ({ ID, TrayNo: ID })),
    },
    $queryRaw: async (query: Sql) => {
      queries++;
      assert.ok(query.values.length <= 1001);
      return query.values
        .filter((id) => typeof id === "number")
        .map((id) => ({
          assignmentId: id,
          phase: null,
          activeCount: 1,
          activeId: id,
          identityValid: 1,
        }));
    },
  });
  const api = loader.load(
    "@/features/germination/actions",
  ) as typeof import("../features/germination/actions");
  const result = await api.selectGerminationTrays({
    orderId: 3,
    search: "",
    kind: "entry",
  });
  if (result.status !== "ok") assert.fail(result.message);
  assert.deepEqual(result.ids, ids);
  assert.equal(queries, 3);
});

for (const [phase, following] of [
  ["germination", "cooling"],
  ["cooling", "healing"],
] as const) {
  test(
    phase +
      " correction updates the existing exit only, rejects stale approval after next entry",
    async () => {
      const first = {
        ID: 30,
        Tray_RFID_ID: 10,
        TechnicianID: 7,
        InputDate: utc(20),
        OutputDate: utc(22),
      };
      const second = {
        ID: 31,
        Tray_RFID_ID: 20,
        TechnicianID: 7,
        InputDate: utc(20),
        OutputDate: null,
      };
      const f = setup([first, second], phase);
      const actions = f.phaseActions();
      const exit = {
        kind: "exit",
        orderId: 3,
        assignmentIds: [10, 20],
        date: "2026-12-23",
      };
      const preview = await actions.save(exit);
      if (preview.status !== "confirm") assert.fail(preview.message);
      assert.equal(preview.summary?.update, 2);
      assert.equal((await actions.save(exit, preview.token)).status, "ok");
      assert.deepEqual(f.rows(), [
        { ...first, OutputDate: utc(23) },
        { ...second, OutputDate: utc(23) },
      ]);
      const after = f.writes();
      assert.equal((await actions.save(exit)).status, "ok");
      assert.equal(f.writes(), after);
      const expected = {
        roomId: null,
        technicianId: 7,
        input: "2026-12-20",
        output: "2026-12-23",
      };
      assert.equal(
        (
          await actions.edit({
            id: 30,
            ...expected,
            output: "2026-12-24",
            expected,
          })
        ).status,
        "ok",
      );
      const revision = { ...exit, date: "2026-12-25" };
      const approval = await actions.save(revision);
      if (approval.status !== "confirm") assert.fail(approval.message);
      f.rows(following).push({
        ID: 44,
        Tray_RFID_ID: 10,
        NurseryRoomID: following === "healing" ? 1 : undefined,
        InputDate: utc(24),
        OutputDate: null,
      });
      const before = structuredClone(f.rows());
      const writes = f.writes();
      assert.equal(
        (await actions.save(revision, approval.token)).status,
        "error",
      );
      assert.deepEqual(f.rows(), before);
      assert.equal(f.writes(), writes);
      const newExpected = { ...expected, output: "2026-12-24" };
      assert.equal(
        (
          await actions.edit({
            id: 30,
            ...newExpected,
            output: "2026-12-22",
            expected: newExpected,
          })
        ).status,
        "error",
      );
      assert.equal(
        (
          await actions.save({
            ...revision,
            assignmentIds: [20],
            date: "2026-12-19",
          })
        ).status,
        "error",
      );
      assert.equal(f.writes(), writes);
    },
  );
}

for (const phase of stages) {
  test(
    phase +
      " re-entry updates an existing active record, validates dates and rejects stale preview after exit",
    async () => {
      const roomId = phase === "healing" ? 1 : null;
      const active = {
        ID: 30,
        Tray_RFID_ID: 10,
        TechnicianID: null,
        InputDate: utc(20),
        OutputDate: null,
        ...(roomId ? { NurseryRoomID: roomId } : {}),
      };
      const f = setup([active], phase),
        actions = f.phaseActions();
      if (phase !== "germination")
        f.rows(phase === "cooling" ? "germination" : "cooling").push({
          ID: 44,
          Tray_RFID_ID: 10,
          TechnicianID: 7,
          InputDate: utc(17),
          OutputDate: utc(19),
        });
      const entry = {
        ...operation,
        assignmentIds: [10],
        roomId: roomId ? 2 : null,
        date: "2026-12-22",
      };
      if (phase !== "germination")
        assert.equal(
          (await actions.save({ ...entry, date: "2026-12-18" })).status,
          "error",
        );
      assert.equal(
        (await actions.save({ ...entry, technicianId: 8 })).status,
        "error",
      );
      const preview = await actions.save(entry);
      if (preview.status !== "confirm") assert.fail(preview.message);
      assert.equal(preview.summary?.update, 1);
      assert.equal(preview.summary?.create, 0);
      assert.equal(f.writes(), 0);
      assert.equal((await actions.save(entry, preview.token)).status, "ok");
      assert.deepEqual(f.rows(), [
        {
          ...active,
          TechnicianID: 7,
          InputDate: utc(22),
          ...(roomId ? { NurseryRoomID: 2 } : {}),
        },
      ]);
      const writes = f.writes();
      assert.equal((await actions.save(entry)).status, "ok");
      assert.equal(f.writes(), writes);
      const revised = { ...entry, date: "2026-12-23" };
      const stale = await actions.save(revised);
      if (stale.status !== "confirm") assert.fail(stale.message);
      f.rows()[0].OutputDate = utc(24);
      assert.equal((await actions.save(revised, stale.token)).status, "error");
      assert.equal(f.writes(), writes);
      assert.deepEqual(f.rows()[0].OutputDate, utc(24));
    },
  );
}
