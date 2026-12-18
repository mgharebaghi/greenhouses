import { createServerLoader } from "./helpers/server-loader";
import test from "node:test";
import assert from "node:assert/strict";
const input = { kind: "EPC Gen2 (ISO 18000-6C)", code: "00ab", status: "فعال" };
test("registry refuses anonymous and duplicate writes, preserves manual dates", async () => {
  let writes = 0,
    exists = false;
  const tx = {
    tbl_RFIDs: {
      findFirst: async () => (exists ? { ID: 1 } : null),
      create: async ({ data }: { data: Record<string, unknown> }) => {
        assert.equal(data.RFIDTagCode, "00AB");
        assert.equal(data.LastScannedAt, null);
        assert.ok(data.DateAdded instanceof Date);
        writes++;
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
