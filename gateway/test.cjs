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
    const legacyState = await a.take("state");
    assert.equal(legacyState.ready, true);
    assert.equal(legacyState.hidReady, false);
    await b.take("state");
    a.put({ type: "start", mode: "hid" });
    assert.equal((await a.take("error")).error, "reader");
    const invalid = await client();
    invalid.put({ type: "browser", ticket: "invalid" });
    await once(invalid, "close");
    const replay = await client();
    replay.put(ticket);
    await once(replay, "close");
    a.put({ ...(await auth()), type: "refresh" });
    a.put({ type: "start" });
    const { id, mode } = await d.take("start");
    assert.equal(mode, "sdk");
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

test(
  "Windows pairing binds a persisted grant to one user and permits only their scans",
  { timeout: 8000 },
  async (t) => {
    const { createHash, randomUUID } = require("node:crypto");
    const origin = "https://example.test";
    const key = "test-only-key-" + "a".repeat(40);
    const token = "77".repeat(32);
    const station =
      "win-" + createHash("sha256").update(token).digest("hex").slice(0, 32);
    const { server, wss } = createGateway({ origin, key, devices: {} });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => {
      for (const s of wss.clients) s.terminate();
      wss.close();
      server.close();
    });
    const url = "ws://127.0.0.1:" + server.address().port + "/ws/rfid";
    process.env.RFID_SIGNING_KEY = key;
    process.env.RFID_ACCESS = "{}";
    process.env.RFID_GATEWAY_HOST = "rfid.example.test";
    let saved;
    const db = {
      $transaction: (fn) =>
        fn({
          tbl_RFIDs: {
            findFirst: async () => null,
            create: async ({ data }) => {
              saved = data;
              return { ID: 7 };
            },
            findMany: async () => [{ ID: 7 }],
          },
        }),
    };
    const api = (uid) =>
      createServerLoader(
        db,
        uid ? { status: "ok", id: uid, username: "User " + uid } : null,
      ).load("@/features/rfid/server/registry");
    const guest = api(null);
    await assert.rejects(guest.stationDirectoryTicket());
    await assert.rejects(guest.scanTicket(station));
    async function client(device = false) {
      const s = new WebSocket(url, device ? {} : { origin });
      const queue = [];
      s.on("message", (value) => queue.push(JSON.parse(value)));
      await once(s, "open");
      s.put = (m) => s.send(JSON.stringify(m));
      s.take = async (type, match = () => true) => {
        for (let i = 0; i < 200; i++) {
          const n = queue.findIndex((m) => m.type === type && match(m));
          if (n >= 0) return queue.splice(n, 1)[0];
          await new Promise((resolve) => setTimeout(resolve, 5));
        }
        throw Error(type);
      };
      return s;
    }
    async function directory(uid) {
      const s = await client();
      s.put({
        type: "directory",
        ticket: (await api(uid).stationDirectoryTicket()).ticket,
      });
      return s;
    }
    async function scan(uid) {
      const s = await client();
      s.put({
        type: "browser",
        ticket: (await api(uid).scanTicket(station)).ticket,
      });
      return s;
    }
    const hello = {
      type: "device-enroll",
      token,
      station,
      name: "GREENHOUSE-01",
    };
    const forgery = await client(true);
    const forgeryClosed = once(forgery, "close");
    forgery.put({ ...hello, token: "88".repeat(32) });
    await forgeryClosed;
    const badGrant = await client(true);
    const badGrantClosed = once(badGrant, "close");
    badGrant.put({ ...hello, grant: "not-signed" });
    await badGrantClosed;
    const d = await client(true);
    d.put(hello);
    await d.take("welcome");
    d.put({ type: "status", ready: true });
    const a = await directory(1);
    const b = await directory(2);
    const pending = await a.take("directory-state", (m) => m.devices[0]?.ready);
    assert.deepEqual(pending.devices[0], {
      station,
      name: "GREENHOUSE-01",
      ready: true,
      hidReady: false,
      busy: false,
      paired: false,
    });
    await b.take("directory-state");
    await once(await scan(1), "close");
    a.put({ type: "pair", station });
    const req = await d.take("pair-request");
    assert.equal(req.user, "User 1");
    assert.ok(req.expiresAt > Date.now());
    b.put({ type: "pair", station });
    assert.equal((await b.take("pair-result")).ok, false);
    d.put({ type: "pair-response", id: randomUUID(), approved: true });
    d.put({ type: "pair-stored", id: req.id });
    await once(await scan(1), "close");
    d.put({ type: "pair-response", id: req.id, approved: true });
    const { grant } = await d.take("pair-grant");
    await once(await scan(1), "close");
    d.put({ type: "pair-stored", id: req.id });
    assert.equal((await a.take("pair-result")).ok, true);
    await a.take("directory-state", (m) => m.devices[0]?.paired);
    await b.take("directory-state", (m) => m.devices.length === 0);
    await once(await scan(2), "close");
    const owner = await scan(1);
    await owner.take("state", (m) => m.ready);
    owner.put({ type: "start" });
    const { id } = await d.take("start");
    d.put({ type: "tag", epc: "0012", id });
    const read = await owner.take("tag");
    assert.equal(read.epc, "0012");
    const receipt = JSON.parse(
      Buffer.from(read.receipt.split(".")[0], "base64url").toString(),
    );
    assert.equal(receipt.uid, 1);
    assert.equal(receipt.station, station);
    const input = {
      code: "0012",
      kind: "EPC Gen2 (ISO 18000-6C)",
      status: "فعال",
      receipt: read.receipt,
    };
    assert.equal((await api(2).registerTag(input)).status, "error");
    assert.equal((await api(1).registerTag(input)).status, "ok");
    assert.ok(saved.LastScannedAt instanceof Date);
    await d.take("stop", (m) => m.id === id);
    owner.put({ type: "start" });
    const second = await d.take("start");
    owner.put({ type: "stop" });
    await d.take("stop", (m) => m.id === second.id);

    d.put({ type: "status", ready: false, hidReady: true });
    await owner.take("state", (m) => m.hidReady && !m.ready);
    const hidDirectory = await a.take(
      "directory-state",
      (m) => m.devices[0]?.hidReady,
    );
    assert.equal(hidDirectory.devices[0].ready, false);
    owner.put({ type: "start" });
    assert.equal((await owner.take("error")).error, "reader");
    owner.put({ type: "start", mode: "hid" });
    const hid = await d.take("start");
    assert.equal(hid.mode, "hid");
    assert.equal(
      (await owner.take("started", (m) => m.id === hid.id)).mode,
      "hid",
    );
    d.put({ type: "status", ready: true, hidReady: true });
    d.put({ type: "status", ready: false, hidReady: true });
    await owner.take("state", (m) => m.hidReady && !m.ready && m.busy);
    d.put({ type: "tag", id: hid.id, mode: "sdk", epc: "00FF" });
    d.put({ type: "tag", id: hid.id, mode: "hid", epc: "00A1" });
    assert.equal((await owner.take("tag", (m) => m.id === hid.id)).epc, "00A1");
    await d.take("stop", (m) => m.id === hid.id);

    owner.put({ type: "start", mode: "hid" });
    const lostHid = await d.take("start");
    d.put({ type: "status", ready: true, hidReady: false });
    assert.equal((await owner.take("error")).error, "reader");
    await d.take("stop", (m) => m.id === lostHid.id);
    owner.put({ type: "start", mode: "sdk" });
    const sdk = await d.take("start");
    d.put({ type: "status", ready: true, hidReady: true });
    d.put({ type: "status", ready: true, hidReady: false });
    await owner.take("state", (m) => m.ready && !m.hidReady && m.busy);
    owner.put({ type: "stop" });
    await d.take("stop", (m) => m.id === sdk.id);
    const invalidMode = await scan(1);
    await invalidMode.take("state");
    const invalidClosed = once(invalidMode, "close");
    invalidMode.put({ type: "start", mode: "unknown" });
    await invalidClosed;

    d.close();
    await a.take("directory-state", (m) => m.devices.length === 0);
    const reconnect = await client(true);
    reconnect.put({ ...hello, grant });
    await reconnect.take("welcome");
    await a.take("directory-state", (m) => m.devices[0]?.paired);
    await once(await scan(2), "close");
    const wrongRefresh = once(a, "close");
    a.put({
      type: "refresh",
      ticket: (await api(1).scanTicket(station)).ticket,
    });
    await wrongRefresh;
  },
);
