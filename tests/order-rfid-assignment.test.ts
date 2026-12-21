import assert from "node:assert/strict";
import test from "node:test";
import {
  assignmentInput,
  trayNumber,
} from "../features/orders/domain/rfid-assignment";
import { createServerLoader } from "./helpers/server-loader";
import type * as Assignment from "../features/orders/server/rfid-assignment";

type Row = {
  ID: number;
  OrderId: number;
  RFID_Id: number;
  TrayNo: number;
  AssignedAt: Date;
  Status: string;
  UnassignedAt: Date | null;
};

function fixture() {
  const rows: Row[] = [];
  const tags = new Map([
    [
      1,
      {
        ID: 1,
        RFIDTagCode: "000123",
        Status: "فعال",
        LastScannedAt: new Date(0),
      },
    ],
    [
      2,
      { ID: 2, RFIDTagCode: "123", Status: "فعال", LastScannedAt: new Date(0) },
    ],
    [
      3,
      {
        ID: 3,
        RFIDTagCode: "45",
        Status: "غیرفعال",
        LastScannedAt: new Date(0),
      },
    ],
    [
      4,
      { ID: 4, RFIDTagCode: "FE", Status: "فعال", LastScannedAt: new Date(0) },
    ],
    [
      5,
      { ID: 5, RFIDTagCode: "55", Status: "فعال", LastScannedAt: new Date(0) },
    ],
  ]);
  let next = 1;
  let fail = false;
  let transactions = 0;
  let retry = false;
  const tx = {
    tbl_Orders: {
      findUnique: async ({ where }: { where: { ID: number } }) =>
        where.ID <= 2 ? { ID: where.ID } : null,
    },
    tbl_RFIDs: {
      findMany: async ({ where }: { where: { ID: { in: number[] } } }) =>
        [...tags.values()].filter(({ ID }) => where.ID.in.includes(ID)),
    },
    tbl_OrderTrayRFID: {
      fields: { AssignedAt: "field reference" },
      findMany: async ({ where }: { where: { OrderId: number } }) =>
        rows.filter(
          (row) =>
            row.OrderId === where.OrderId &&
            row.Status === "Assigned" &&
            !row.UnassignedAt,
        ),
      findFirst: async ({ where }: { where: { RFID_Id: { in: number[] } } }) =>
        rows.find(
          (row) =>
            where.RFID_Id.in.includes(row.RFID_Id) &&
            (row.Status !== "Unassigned" || !row.UnassignedAt),
        ),
      updateMany: async ({
        where,
        data,
      }: {
        where: { ID: { in: number[] }; OrderId: number };
        data: Partial<Row>;
      }) => {
        for (const row of rows)
          if (row.OrderId === where.OrderId && where.ID.in.includes(row.ID))
            Object.assign(row, data);
      },
      createMany: async ({
        data,
      }: {
        data: Omit<Row, "ID" | "UnassignedAt">[];
      }) => {
        for (const row of data)
          rows.push({ ...row, ID: next++, UnassignedAt: null });
        if (fail) throw new Error("fixture write failure");
      },
    },
  };
  const db = {
    $transaction: async (
      work: (client: typeof tx) => Promise<unknown>,
      options: { isolationLevel: string },
    ) => {
      assert.equal(options.isolationLevel, "Serializable");
      transactions++;
      if (retry) {
        retry = false;
        throw Object.assign(new Error("conflict"), { code: "P2034" });
      }
      const before = rows.map((row) => ({ ...row }));
      try {
        return await work(tx);
      } catch (error) {
        rows.splice(0, rows.length, ...before);
        throw error;
      }
    },
  };
  const api = createServerLoader(db).load(
    "@/features/orders/server/rfid-assignment",
  ) as typeof Assignment;
  const guest = createServerLoader(db, null).load(
    "@/features/orders/server/rfid-assignment",
  ) as typeof Assignment;
  return {
    api,
    guest,
    rows,
    tags,
    setFail: () => {
      fail = true;
    },
    setRetry: () => {
      retry = true;
    },
    count: () => transactions,
  };
}

test("decimal tray conversion preserves precision and rejects partial or overflowing input", () => {
  for (const [value, expected] of [
    ["000123", 123],
    [" 0000 ", 0],
    ["2147483647", 2147483647],
  ] as const)
    assert.equal(trayNumber(value), expected);
  for (const value of [
    null,
    "",
    "   ",
    "0x10",
    "+1",
    "-1",
    "1.5",
    "1e2",
    "12A",
    "۱۲",
    "2147483648",
    "9".repeat(100),
  ])
    assert.equal(trayNumber(value), null, String(value));
  assert.equal(
    assignmentInput.safeParse({ orderId: 1, expected: [], selected: [1, 1] })
      .success,
    false,
  );
  assert.equal(
    assignmentInput.safeParse({
      orderId: 1,
      expected: [],
      selected: [1],
      TrayNo: 1,
      AssignedAt: new Date(),
    }).success,
    false,
  );
});

test("assignment saves in one transaction and release/reassign preserves history and scan time", async () => {
  const { api, rows, tags } = fixture();
  assert.equal(
    (await api.saveOrderTags({ orderId: 1, expected: [], selected: [1, 5] }))
      .status,
    "ok",
  );
  const first = { ...rows[0] };
  const untouched = { ...rows[1] };
  assert.equal(first.TrayNo, 123);
  assert.equal(tags.get(1)?.RFIDTagCode, "000123");
  assert.equal(tags.get(1)?.LastScannedAt.getTime(), 0);
  const tag = tags.get(1);
  assert.ok(tag);
  tag.Status = "غیرفعال";
  assert.equal(
    (await api.saveOrderTags({ orderId: 1, expected: [1, 2], selected: [5] }))
      .status,
    "ok",
  );
  assert.deepEqual(rows[1], untouched);
  assert.ok(rows[0].UnassignedAt instanceof Date);
  assert.deepEqual(
    { ...rows[0], UnassignedAt: null, Status: "Assigned" },
    first,
  );
  tag.Status = "فعال";
  assert.equal(
    (await api.saveOrderTags({ orderId: 2, expected: [], selected: [1] }))
      .status,
    "ok",
  );
  assert.equal(rows.length, 3);
  assert.equal(rows[2].OrderId, 2);
  assert.equal(rows[2].TrayNo, first.TrayNo);
  assert.equal(rows[0].Status, "Unassigned");
});

test("prevents stale writes, duplicate tray numbers, unavailable tags, and anonymous access", async () => {
  const { api, guest, rows, count, setRetry } = fixture();
  assert.equal(
    (await guest.saveOrderTags({ orderId: 1, expected: [], selected: [1] }))
      .status,
    "error",
  );
  assert.equal(count(), 0);
  assert.equal(
    (await api.saveOrderTags({ orderId: 3, expected: [], selected: [1] }))
      .status,
    "error",
  );
  assert.equal(
    (await api.saveOrderTags({ orderId: 1, expected: [], selected: [1, 2] }))
      .status,
    "error",
  );
  for (const id of [3, 4, 99]) {
    assert.equal(
      (await api.saveOrderTags({ orderId: 1, expected: [], selected: [id] }))
        .status,
      "error",
    );
  }
  assert.equal(rows.length, 0);
  setRetry();
  assert.equal(
    (await api.saveOrderTags({ orderId: 1, expected: [], selected: [1] }))
      .status,
    "ok",
  );
  assert.equal(
    (await api.saveOrderTags({ orderId: 2, expected: [], selected: [1] }))
      .status,
    "error",
  );
  assert.equal(
    (await api.saveOrderTags({ orderId: 1, expected: [], selected: [5] }))
      .status,
    "error",
  );
  assert.equal(
    (await api.saveOrderTags({ orderId: 1, expected: [1], selected: [1, 2] }))
      .status,
    "error",
  );
  assert.equal(rows.length, 1);
});

test("an insertion failure rolls back earlier releases in the same save", async () => {
  const { api, rows, setFail } = fixture();
  await api.saveOrderTags({ orderId: 1, expected: [], selected: [1] });
  const before = rows.map((row) => ({ ...row }));
  setFail();
  assert.equal(
    (await api.saveOrderTags({ orderId: 1, expected: [1], selected: [5] }))
      .status,
    "error",
  );
  assert.deepEqual(rows, before);
});

test("list and group selection parameterize search and never page the bulk scope", async () => {
  const calls: Array<{ strings: string[]; values: unknown[] }> = [];
  const api = createServerLoader({
    tbl_Orders: { findUnique: async () => ({ ID: 1 }) },
    tbl_OrderTrayRFID: { findMany: async () => [] },
    $queryRaw: async (query: (typeof calls)[number]) => {
      calls.push(query);
      return [];
    },
  }).load("@/features/orders/server/rfid-assignment") as typeof Assignment;
  const input = {
    orderId: 1,
    page: 2,
    descending: true,
    filter: "available",
    query: "' or 1=1 --",
  };
  assert.equal((await api.listOrderTags(input)).status, "ok");
  assert.equal((await api.selectMatchingOrderTags(input)).status, "ok");
  assert.ok(
    calls.every(
      (query) =>
        query.values.includes(input.query) &&
        !query.strings.join("").includes(input.query),
    ),
  );
  assert.match(
    calls[0].strings.join("?"),
    /ORDER BY[^\n]*number DESC[\s\S]*OFFSET/,
  );
  assert.doesNotMatch(calls[1].strings.join("?"), /OFFSET|TOP /);
});

test("large RFID orders can assign and release every tag across SQL batches", async () => {
  const { tags, rows, api } = fixture();
  const ids = Array.from({ length: 2105 }, (_, i) => i + 100);
  for (const ID of ids)
    tags.set(ID, {
      ID,
      RFIDTagCode: String(ID),
      Status: "فعال",
      LastScannedAt: new Date(0),
    });
  assert.equal(
    (await api.saveOrderTags({ orderId: 1, expected: [], selected: ids }))
      .status,
    "ok",
  );
  assert.equal(rows.length, ids.length);
  assert.equal(
    (
      await api.saveOrderTags({
        orderId: 1,
        expected: rows.map((row) => row.ID),
        selected: [],
      })
    ).status,
    "ok",
  );
  assert.ok(rows.every((row) => row.Status === "Unassigned"));
});
