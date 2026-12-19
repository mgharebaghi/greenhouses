import { createServerLoader } from "./helpers/server-loader";
import test from "node:test";
import assert from "node:assert/strict";
const input = { kind: "EPC Gen2 (ISO 18000-6C)", code: "00ab", status: "فعال" };
test("registry stamps new tags and refuses anonymous and duplicate writes", async () => {
  let writes = 0,
    exists = false;
  const tx = {
    tbl_RFIDs: {
      findMany: async () => [{ ID: 1 }],
      findFirst: async () => (exists ? { ID: 1 } : null),
      create: async ({ data }: { data: Record<string, unknown> }) => {
        assert.equal(data.RFIDTagCode, "00AB");
        assert.ok(data.DateAdded instanceof Date);
        assert.equal(data.LastScannedAt, data.DateAdded);
        writes++;
        return { ID: 1 };
      },
    },
  };
  const db = {
    $transaction: async (f: (t: typeof tx) => Promise<boolean>) => f(tx),
  };
  function load(auth: boolean) {
    return createServerLoader(db, auth ? { status: "ok", id: 1 } : null).load(
      "@/features/rfid/server/registry",
    ) as typeof import("../features/rfid/server/registry");
  }
  assert.equal((await load(false).registerTag(input)).status, "error");
  assert.equal(writes, 0);
  const api = load(true);
  assert.equal((await api.registerTag(input)).status, "ok");
  exists = true;
  assert.match((await api.registerTag(input)).message, /قبلاً/);
  assert.equal(writes, 1);
  await assert.rejects(api.scanTicket("unauthorized"));
});

test("RFID page and export are bounded and require a session", async () => {
  const calls: unknown[] = [];
  const db = {
    tbl_RFIDs: {
      findMany: async (q: unknown) => {
        calls.push(q);
        return [];
      },
      count: async () => 117,
      findFirst: async () => ({ ID: 7 }),
    },
  };
  const api = createServerLoader(db).load(
    "@/features/rfid/server/registry",
  ) as typeof import("../features/rfid/server/registry");
  const page = await api.registry(2, "00ab");
  assert.equal(page.total, 117);
  assert.deepEqual(calls[0], {
    where: {
      OR: [
        { RFIDTagCode: { contains: "00AB" } },
        { RFIDType: { contains: "00ab" } },
        { Status: { contains: "00ab" } },
      ],
    },
    skip: 50,
    take: 50,
    orderBy: { ID: "desc" },
    select: {
      ID: true,
      RFIDTagCode: true,
      RFIDType: true,
      Status: true,
      DateAdded: true,
      LastScannedAt: true,
    },
  });
  await api.exportTags(35);
  assert.deepEqual((calls[1] as { where: unknown }).where, { ID: { lt: 35 } });
  assert.equal(await api.tagExists("00AB"), true);
  await assert.rejects(api.tagExists("00G1"));
  const guest = createServerLoader(db, null).load(
    "@/features/rfid/server/registry",
  ) as typeof api;
  await assert.rejects(guest.exportTags());
  await assert.rejects(guest.tagExists("00AB"));
  assert.equal(calls.length, 2);
  await api.registry(3, "۰۰ab", 10, "last", "asc");
  const sorted = calls[2] as {
    orderBy: unknown;
    skip: number;
    take: number;
    where: { OR: { RFIDTagCode: { contains: string } }[] };
  };
  assert.equal(sorted.skip, 20);
  assert.equal(sorted.take, 10);
  assert.equal(sorted.where.OR[0].RFIDTagCode.contains, "00AB");
  assert.deepEqual(sorted.orderBy, [{ LastScannedAt: "asc" }, { ID: "desc" }]);
  await assert.rejects(api.registry(1, "", 1000));
  await assert.rejects(api.registry(1, "", 20, "__proto__", "desc"));
  assert.equal(calls.length, 3);
});
test("RFID falls back one page when deleting the last row on a page", async () => {
  const offsets: number[] = [];
  const db = {
    tbl_RFIDs: {
      count: async () => 20,
      findMany: async ({ skip }: { skip: number }) => {
        offsets.push(skip);
        return [];
      },
    },
  };
  const api = createServerLoader(db).load(
    "@/features/rfid/server/registry",
  ) as typeof import("../features/rfid/server/registry");
  const result = await api.registry(3, "فعال", 10, "code", "asc");
  assert.equal(result.page, 2);
  assert.equal(result.total, 20);
  assert.deepEqual(offsets, [20, 10]);
});

test("RFID does not report success if verification after insert detects two rows", async () => {
  const table = {
    findFirst: async () => null,
    create: async () => ({ ID: 1 }),
    findMany: async () => [{ ID: 1 }, { ID: 2 }],
  };
  let rolledBack = false;
  const db = {
    $transaction: async (
      f: (tx: { tbl_RFIDs: typeof table }) => Promise<unknown>,
    ) => {
      try {
        return await f({ tbl_RFIDs: table });
      } catch (e) {
        rolledBack = true;
        throw e;
      }
    },
  };
  const api = createServerLoader(db).load(
    "@/features/rfid/server/registry",
  ) as typeof import("../features/rfid/server/registry");
  assert.equal((await api.registerTag(input)).status, "error");
  assert.ok(rolledBack);
});

test("direct RFID reads stamp server time without changing ordinary edits", async () => {
  const updates: Record<string, unknown>[] = [];
  let attached = false;
  const tx = {
    tbl_OrderTrayRFID: {
      fields: { AssignedAt: "AssignedAt" },
      findFirst: async () => (attached ? { ID: 2 } : null),
    },
    tbl_RFIDs: {
      findFirst: async () => null,
      findUniqueOrThrow: async () => ({
        RFIDTagCode: "00AB",
        RFIDType: input.kind,
      }),
      update: async ({ data }: { data: Record<string, unknown> }) => {
        updates.push(data);
        return { ID: 1 };
      },
      findMany: async () => [{ ID: 1 }],
    },
  };
  const api = createServerLoader({
    $transaction: async (f: (t: typeof tx) => Promise<boolean>) => f(tx),
  }).load(
    "@/features/rfid/server/registry",
  ) as typeof import("../features/rfid/server/registry");

  assert.equal((await api.updateTag(1, input)).status, "ok");
  assert.equal(Object.hasOwn(updates[0], "LastScannedAt"), false);

  const before = Date.now();
  assert.equal(
    (await api.updateTag(1, { ...input, directScan: true })).status,
    "ok",
  );
  const saved = updates[1].LastScannedAt;
  assert.ok(saved instanceof Date);
  assert.ok(saved.getTime() >= before && saved.getTime() <= Date.now());

  assert.equal(
    (await api.updateTag(1, { ...input, code: "00CD" })).status,
    "ok",
  );
  assert.equal(updates[2].LastScannedAt, null);
  assert.equal(
    (await api.updateTag(1, { ...input, directScan: "true" })).status,
    "error",
  );
  assert.equal(
    (await api.updateTag(1, { ...input, directScan: true, receipt: "invalid" }))
      .status,
    "error",
  );
  assert.equal(
    (await api.updateTag(1, { ...input, LastScannedAt: new Date(0) })).status,
    "error",
  );
  assert.equal(updates.length, 3);
  attached = true;
  const blocked = await api.updateTag(1, { ...input, code: "00CD" });
  assert.equal(blocked.status, "error");
  assert.match(blocked.message, /تخصیص فعال/);
  assert.equal(updates.length, 3);
});
