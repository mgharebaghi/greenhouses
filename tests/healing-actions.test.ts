import assert from "node:assert/strict";
import { test } from "node:test";
import { createServerLoader } from "./helpers/server-loader";

type RecordData = {
  Tray_RFID_ID: number;
  NurseryRoomID: number;
  InputDate: Date;
  OutputDate: Date | null;
};
type Row = RecordData & { ID: number };
const utc = (day: number) => new Date(Date.UTC(2026, 11, day));

function setup(seed: Row[] = []) {
  let rows = structuredClone(seed);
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
    tbl_Healing: {
      findMany: async ({
        where,
      }: {
        where: { Tray_RFID_ID: { in: number[] } };
      }) =>
        rows.filter((row) => where.Tray_RFID_ID.in.includes(row.Tray_RFID_ID)),
      findUnique: async ({ where }: { where: { ID: number } }) =>
        rows.find((row) => row.ID === where.ID),
      delete: async ({ where }: { where: { ID: number } }) => {
        writes++;
        rows = rows.filter((row) => row.ID !== where.ID);
      },
      createMany: async ({ data }: { data: RecordData[] }) => {
        assert.ok(data.length <= 100);
        writes++;
        for (const item of data)
          rows.push({
            ...item,
            ID: Math.max(0, ...rows.map((row) => row.ID)) + 1,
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
        const found = rows.filter((row) => where.ID.in.includes(row.ID));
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
        const row = rows.find((row) => row.ID === where.ID);
        assert.ok(row);
        Object.assign(row, data);
        return row;
      },
    },
  };
  const db = {
    $transaction(
      work: (client: typeof tx) => Promise<unknown>,
      options: { isolationLevel: string },
    ) {
      assert.equal(options.isolationLevel, "Serializable");
      transactions++;
      const workResult = queue.then(async () => {
        const restore = structuredClone(rows);
        try {
          return await work(tx);
        } catch (error) {
          rows = restore;
          throw error;
        }
      });
      queue = workResult.catch(() => undefined);
      return workResult;
    },
  };
  function load(guest = false) {
    return createServerLoader(db, guest ? null : { status: "ok", id: 12 }).load(
      "@/features/healing/server/write",
    ) as typeof import("../features/healing/server/write");
  }
  return {
    api: load(),
    guest: load(true),
    rows: () => rows,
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
  assert.equal((await f.api.saveHealingBatch(operation)).status, "ok");
  assert.deepEqual(
    f.rows().map((row) => row.Tray_RFID_ID),
    [10, 20],
  );
});

test("re-registration needs a current preview and replaces old entry and exit values", async () => {
  const f = setup([original]);
  const preview = await f.api.saveHealingBatch(operation);
  assert.equal(preview.status, "confirm");
  assert.equal(f.writes(), 0);
  if (preview.status !== "confirm") return;
  assert.equal(preview.summary?.create, 1);
  assert.equal(preview.summary?.update, 1);
  f.rows()[0].OutputDate = utc(23);
  const stale = await f.api.saveHealingBatch(operation, preview.token);
  assert.equal(stale.status, "confirm");
  assert.equal(f.writes(), 0);
  if (stale.status !== "confirm") return;
  assert.equal(
    (await f.api.saveHealingBatch(operation, stale.token)).status,
    "ok",
  );
  assert.equal(stale.summary?.clearedOutput, 1);
  assert.deepEqual(f.rows()[0], {
    ...original,
    InputDate: utc(21),
    OutputDate: null,
  });
  assert.equal((await f.api.saveHealingBatch(operation)).status, "ok");
  assert.equal(f.writes(), 2);
});

test("a partial group failure rolls back and queued repeats do not duplicate allocations", async () => {
  const f = setup([original]);
  const preview = await f.api.saveHealingBatch(operation);
  if (preview.status !== "confirm") assert.fail("preview expected");
  f.failUpdate();
  assert.equal(
    (await f.api.saveHealingBatch(operation, preview.token)).status,
    "error",
  );
  assert.deepEqual(f.rows(), [original]);
  const fresh = setup();
  const batch = {
    ...operation,
    assignmentIds: Array.from({ length: 251 }, (_, i) => i + 1),
  };
  const results = await Promise.all([
    fresh.api.saveHealingBatch(batch),
    fresh.api.saveHealingBatch(batch),
  ]);
  assert.ok(results.every((result) => result.status === "ok"));
  assert.equal(fresh.rows().length, 251);
  assert.equal(fresh.writes(), 3);
});

test("edit clears exit only after confirmation and preserves the assignment and other rows", async () => {
  const other = { ...original, ID: 31, Tray_RFID_ID: 20 };
  const f = setup([original, other]);
  const draft = {
    id: original.ID,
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
    { ...original, NurseryRoomID: 2, OutputDate: null },
    other,
  ]);
});

test("range is inclusive and scoped to the selected order, without page or search leakage", async () => {
  const queries: unknown[] = [];
  const api = createServerLoader({
    tbl_OrderTrayRFID: {
      findMany: async (query: unknown) => {
        queries.push(query);
        return [{ ID: 14 }, { ID: 21 }];
      },
    },
  }).load(
    "@/features/healing/server/read",
  ) as typeof import("../features/healing/server/read");
  const selection = await api.selectHealingTrays({
    orderId: 3,
    search: "unrelated result",
    range: { from: 100, to: 150 },
  });
  assert.deepEqual(selection, { status: "ok", ids: [14, 21] });
  assert.deepEqual(queries, [
    {
      where: {
        AND: [
          {
            Status: "Assigned",
            UnassignedAt: null,
            AssignedAt: { not: null },
            OrderId: 3,
            RFID_Id: { gt: 0 },
            TrayNo: { gte: 0 },
          },
          { TrayNo: { gte: 100, lte: 150 } },
        ],
      },
      select: { ID: true },
      orderBy: { ID: "asc" },
    },
  ]);
});

test("historical grid keeps the original assignment and marks missing tray links as incomplete", async () => {
  const queries: unknown[] = [];
  const api = createServerLoader({
    tbl_Healing: {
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
    "@/features/healing/server/read",
  ) as typeof import("../features/healing/server/read");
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

test("re-registers entry and exit for the same allocation, and never inserts a duplicate", async () => {
  const fixture = setup([original]);
  const entry = {
    ...operation,
    assignmentIds: [10],
    roomId: 2,
    output: "2026-12-24",
  };
  const preview = await fixture.api.saveHealingBatch(entry);
  if (preview.status !== "confirm") assert.fail("replacement preview expected");
  assert.equal(
    (await fixture.api.saveHealingBatch(entry, preview.token)).status,
    "ok",
  );
  assert.deepEqual(fixture.rows(), [
    { ...original, NurseryRoomID: 2, InputDate: utc(21), OutputDate: utc(24) },
  ]);
  const exit = {
    kind: "exit",
    orderId: 3,
    assignmentIds: [10],
    date: "2026-12-25",
  };
  const exitPreview = await fixture.api.saveHealingBatch(exit);
  if (exitPreview.status !== "confirm")
    assert.fail("exit replacement preview expected");
  assert.equal(
    (await fixture.api.saveHealingBatch(exit, exitPreview.token)).status,
    "ok",
  );
  assert.deepEqual(fixture.rows(), [
    { ...original, NurseryRoomID: 2, InputDate: utc(21), OutputDate: utc(25) },
  ]);
  assert.equal(
    (await fixture.api.saveHealingBatch({ ...entry, output: "2026-12-20" }))
      .status,
    "error",
  );
  assert.equal(fixture.writes(), 2);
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
    "@/features/healing/server/read",
  ) as typeof import("../features/healing/server/read");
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

test("bulk selection excludes conflicting trays and requires a valid entry for exits", async () => {
  const api = createServerLoader({
    tbl_OrderTrayRFID: {
      findMany: async () => [
        { ID: 1, Tbl_Healing: [] },
        { ID: 2, Tbl_Healing: [original] },
        { ID: 3, Tbl_Healing: [original, original] },
        { ID: 4, Tbl_Healing: [{ ...original, InputDate: null }] },
        { ID: 5, Tbl_Healing: [{ ...original, OutputDate: null }] },
      ],
    },
  }).load(
    "@/features/healing/server/read",
  ) as typeof import("../features/healing/server/read");
  const query = { orderId: 3, search: "" };
  assert.deepEqual(await api.selectHealingTrays({ ...query, kind: "entry" }), {
    status: "ok",
    ids: [1, 2, 4, 5],
    skipped: 1,
  });
  assert.deepEqual(await api.selectHealingTrays({ ...query, kind: "exit" }), {
    status: "ok",
    ids: [2, 5],
    skipped: 3,
  });
});

test("tray cards and bounds use the same filtered assignment set", async () => {
  const scopes: unknown[] = [];
  const api = createServerLoader({
    tbl_OrderTrayRFID: {
      findMany: async ({ where }: { where: unknown }) => {
        scopes.push(where);
        return [
          {
            ID: 20,
            TrayNo: 7,
            Tbl_Healing: [],
            Tbl_RFID_Tags: { RFIDTagCode: "007" },
          },
        ];
      },
      aggregate: async ({ where }: { where: unknown }) => {
        scopes.push(where);
        return { _min: { TrayNo: 7 }, _max: { TrayNo: 7 }, _count: 1 };
      },
    },
  }).load(
    "@/features/healing/server/read",
  ) as typeof import("../features/healing/server/read");
  const result = await api.listHealingTrays({
    orderId: 3,
    search: "۷",
    page: 1,
    pageSize: 12,
    sortField: "number",
    sortOrder: "asc",
  });
  if (result.status !== "ok") assert.fail(result.message);
  assert.deepEqual(scopes[0], scopes[1]);
  assert.deepEqual(result.bounds, { from: 7, to: 7 });
  assert.equal(result.rows[0].state, "new");
  assert.equal(result.total, 1);
});

test("healing deletion requires a session and an unchanged row and leaves other records intact", async () => {
  const second = { ...original, ID: 31, Tray_RFID_ID: 20 };
  const f = setup([original, second]);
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

test("a slider range filters cards and pagination totals inclusively before paging", async () => {
  const scopes: unknown[] = [];
  const api = createServerLoader({
    tbl_OrderTrayRFID: {
      findMany: async ({ where }: { where: unknown }) => {
        scopes.push(where);
        return [];
      },
      aggregate: async ({ where }: { where: unknown }) => {
        scopes.push(where);
        return { _min: { TrayNo: null }, _max: { TrayNo: null }, _count: 0 };
      },
    },
  }).load(
    "@/features/healing/server/read",
  ) as typeof import("../features/healing/server/read");
  const result = await api.listHealingTrays({
    orderId: 3,
    search: "",
    range: { from: 50, to: 75 },
    page: 1,
    pageSize: 12,
    sortField: "number",
    sortOrder: "asc",
  });
  assert.equal(result.status, "ok");
  assert.deepEqual(scopes[0], scopes[1]);
  assert.match(JSON.stringify(scopes[0]), /"TrayNo":\{"gte":50,"lte":75\}/);
});
test("healing saves more than 500 trays in one transaction", async () => {
  const f = setup();
  const ids = Array.from({ length: 650 }, (_, i) => i + 1);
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
    "@/features/healing/server/read",
  ) as typeof import("../features/healing/server/read");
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
  assert.match(sql, /CHARINDEX[\s\S]*ORDER BY OutputDate DESC, ID DESC OFFSET/);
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
  await api.listHealing({ ...input, search: "در حال ريكاوري" });
  assert.ok(calls[2].values.includes("ریکاوری"));
  assert.doesNotMatch(calls[2].strings.join("?"), /FORMAT\(/);
});
