const { createGateway } = require("./server.cjs");
const { WebSocket } = require("next/dist/compiled/ws");
const { createHmac, randomUUID } = require("node:crypto");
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
    const auth = () => {
      const b = Buffer.from(
        JSON.stringify({
          scope: "scan",
          uid: 1,
          station: "A",
          nonce: randomUUID(),
          exp: Date.now() + 30000,
        }),
      ).toString("base64url");
      return {
        type: "browser",
        ticket:
          b + "." + createHmac("sha256", key).update(b).digest("base64url"),
      };
    };
    const d = await client(true);
    d.put({ type: "device", station: "A", token });
    await d.take("welcome");
    d.put({ type: "status", ready: true });
    const a = await client(),
      b = await client(),
      ticket = auth();
    a.put(ticket);
    b.put(auth());
    assert.ok((await a.take("state")).ready);
    await b.take("state");
    const replay = await client();
    replay.put(ticket);
    await once(replay, "close");
    a.put({ type: "start" });
    const { id } = await d.take("start");
    b.put({ type: "start" });
    assert.equal((await b.take("error")).error, "busy");
    d.put({ type: "tag", id: "stale", epc: "BB" });
    d.put({ type: "tag", id, epc: "000A" });
    assert.equal((await a.take("tag")).epc, "000A");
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
