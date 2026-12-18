import { createServerLoader } from "./helpers/server-loader";
import test from "node:test";
import assert from "node:assert/strict";
const input = { kind: "EPC Gen2 (ISO 18000-6C)", code: "00ab", status: "فعال" };
test("registry refuses anonymous and duplicate writes, preserves manual dates", async () => {
  let writes = 0,
    exists = false;
  const tx = {
    tbl_RFIDs: {
      findMany: async () => [{ ID: 1 }],
      findFirst: async () => (exists ? { ID: 1 } : null),
      create: async ({ data }: { data: Record<string, unknown> }) => {
        assert.equal(data.RFIDTagCode, "00AB");
        assert.equal(data.LastScannedAt, null);
        assert.ok(data.DateAdded instanceof Date);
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
        { Status: { equals: "00ab" } },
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
