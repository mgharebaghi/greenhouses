const { createGateway } = require("./server.cjs");
const { WebSocket } = require("next/dist/compiled/ws");
require("tsx/cjs");
const { createServerLoader } = require("../tests/helpers/server-loader.ts");
const { once } = require("node:events");
const assert = require("node:assert/strict");
const test = require("node:test");
test(
  "authenticated single scan, contention, stale result, replay and disconnect",
  { timeout: 8000 },
  async (t) => {
    const origin = "https://example.test",
      key = "a".repeat(40),
      token = "b".repeat(40);
    const { server, wss } = createGateway({
      origin,
      key,
      devices: { A: token },
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => {
      for (const s of wss.clients) s.terminate();
      wss.close();
      server.close();
    });
    const url = "ws://127.0.0.1:" + server.address().port + "/ws/rfid";
    async function client(device = false) {
      const s = new WebSocket(url, device ? {} : { origin });
      const q = [];
      s.on("message", (d) => q.push(JSON.parse(d)));
      await once(s, "open");
      s.put = (m) => s.send(JSON.stringify(m));
      s.take = async (type) => {
        for (let i = 0; i < 200; i++) {
          const n = q.findIndex((m) => m.type === type);
          if (n >= 0) return q.splice(n, 1)[0];
          await new Promise((r) => setTimeout(r, 5));
        }
        throw Error(type);
      };
      return s;
    }
    process.env.RFID_SIGNING_KEY = key;
    process.env.RFID_ACCESS = JSON.stringify({ 1: ["A"] });
    process.env.RFID_GATEWAY_HOST = "rfid.example.test";
    let saved;
    const table = {
      findFirst: async () => null,
      create: async ({ data }) => {
        saved = data;
        return { ID: 7 };
      },
      findMany: async () => [{ ID: 7 }],
    };
    const api = createServerLoader({
      $transaction: (f) => f({ tbl_RFIDs: table }),
    }).load("@/features/rfid/server/registry");
    const auth = async () => {
      const { ticket, url } = await api.scanTicket("A");
      assert.equal(url, "wss://rfid.example.test/ws/rfid");
      return { type: "browser", ticket };
    };
    assert.equal(
      (await fetch(url.replace("ws:", "http:").replace("/ws/rfid", "/healthz")))
        .status,
      200,
    );
    const d = await client(true);
    d.put({ type: "device", station: "A", token });
    await d.take("welcome");
    d.put({ type: "status", ready: true });
    const a = await client(),
      b = await client(),
      ticket = await auth();
    a.put(ticket);
    b.put(await auth());
    assert.ok((await a.take("state")).ready);
    await b.take("state");
    const invalid = await client();
    invalid.put({ type: "browser", ticket: "invalid" });
    await once(invalid, "close");
    const replay = await client();
    replay.put(ticket);
    await once(replay, "close");
    a.put({ ...(await auth()), type: "refresh" });
    a.put({ type: "start" });
    const { id } = await d.take("start");
    b.put({ type: "start" });
    assert.equal((await b.take("error")).error, "busy");
    d.put({ type: "tag", id: "stale", epc: "BB" });
    d.put({ type: "tag", id, epc: "000A" });
    const tag = await a.take("tag");
    assert.equal(tag.epc, "000A");
    const input = {
      code: tag.epc,
      receipt: tag.receipt,
      kind: "EPC Gen2 (ISO 18000-6C)",
      status: "فعال",
    };
    assert.equal(
      (await api.registerTag({ ...input, code: "000B" })).status,
      "error",
    );
    assert.equal((await api.registerTag(input)).status, "ok");
    assert.ok(saved.LastScannedAt instanceof Date);
    await d.take("stop");

    a.put({ type: "start" });
    await d.take("start");
    a.close();
    await d.take("stop");
    b.put({ type: "start" });
    await d.take("start");
    d.close();
    assert.equal((await b.take("error")).error, "offline");
  },
);
