const { createServer } = require("node:http");
const { createHmac, timingSafeEqual, randomUUID } = require("node:crypto");
const { WebSocketServer } = require("next/dist/compiled/ws");
function same(a, b) {
  return (
    typeof a === "string" &&
    typeof b === "string" &&
    Buffer.byteLength(a) === Buffer.byteLength(b) &&
    timingSafeEqual(Buffer.from(a), Buffer.from(b))
  );
}
function createGateway({ origin, key, devices }) {
  if (
    !/^https:\/\/[^/]+$/.test(origin) ||
    !key ||
    key.length < 32 ||
    !devices ||
    !Object.keys(devices).length ||
    Object.values(devices).some(
      (v) => typeof v !== "string" || v.length < 32 || v === key,
    )
  )
    throw Error("Invalid RFID environment");
  const server = createServer((_req, res) => res.writeHead(404).end());
  const wss = new WebSocketServer({
    server,
    path: "/ws/rfid",
    maxPayload: 4096,
    perMessageDeflate: false,
    verifyClient: (info) => !info.origin || info.origin === origin,
  });
  const stations = new Map(),
    used = new Map();
  const mac = (b) => createHmac("sha256", key).update(b).digest("base64url");
  const send = (s, m) => {
    if (s?.readyState === 1) {
      if (s.bufferedAmount > 65536) s.terminate();
      else s.send(JSON.stringify(m));
    }
  };
  function state(a) {
    return {
      type: "state",
      online: !!a.device,
      ready: a.ready,
      detail: a.detail,
      busy: !!a.owner,
    };
  }
  function broadcast(a) {
    for (const s of a.clients) send(s, state(a));
  }
  function finish(a, error, stop = true) {
    if (!a.owner) return;
    if (stop) send(a.device, { type: "stop", id: a.id });
    if (error) send(a.owner, { type: "error", error });
    clearInterval(a.timer);
    a.owner = null;
    a.id = null;
    broadcast(a);
  }
  wss.on("connection", (s, req) => {
    let a,
      uid,
      device = false,
      budget = 40;
    s.alive = true;
    s.on("pong", () => (s.alive = true));
    s.on("error", () => s.terminate());
    const deadline = setTimeout(() => s.terminate(), 5000);
    const refill = setInterval(() => (budget = 40), 10000);
    let expiry;
    s.on("close", () => {
      clearTimeout(deadline);
      clearTimeout(expiry);
      clearInterval(refill);
      if (!a) return;
      if (a.device === s) {
        a.device = null;
        a.ready = false;
        a.detail = "";
        finish(a, "offline", false);
        broadcast(a);
      }
      a.clients.delete(s);
      if (a.owner === s) finish(a);
    });
    s.on("message", (raw, binary) => {
      try {
        if (binary || --budget < 0) throw Error();
        const m = JSON.parse(raw.toString());
        if (!a) {
          let station = m.station;
          if (
            m.type === "device" &&
            !req.headers.origin &&
            Object.hasOwn(devices, station) &&
            same(devices[station], m.token)
          ) {
            device = true;
          } else if (m.type === "browser" && req.headers.origin === origin) {
            const [body, sig, ...extra] = m.ticket.split(".");
            if (extra.length || !same(sig, mac(body))) throw Error();
            const t = JSON.parse(Buffer.from(body, "base64url"));
            if (t.scope !== "scan" || t.exp < Date.now() || used.has(t.nonce))
              throw Error();
            used.set(t.nonce, t.exp);
            station = t.station;
            uid = t.uid;
            expiry = setTimeout(() => s.close(4001), 300000);
          } else throw Error();
          if (typeof station !== "string" || !Object.hasOwn(devices, station))
            throw Error();
          if (!stations.has(station))
            stations.set(station, {
              station,
              ready: false,
              detail: "",
              clients: new Set(),
            });
          a = stations.get(station);
          clearTimeout(deadline);
          if (device) {
            if (a.device) throw Error();
            a.device = s;
            send(s, { type: "welcome" });
          } else a.clients.add(s);
          broadcast(a);
          return;
        }
        if (device) {
          if (a.device !== s) throw Error();
          if (m.type === "status") {
            a.ready = m.ready === true;
            a.detail = String(m.detail || "").slice(0, 100);
            if (!a.ready) finish(a, "reader");
            broadcast(a);
            return;
          }
          if (!a.owner || m.id !== a.id) return;
          if (m.type === "error") {
            finish(a, "reader");
            return;
          }
          if (
            m.type !== "tag" ||
            typeof m.epc !== "string" ||
            !/^(?:[0-9A-F]{2}){1,50}$/.test(m.epc)
          )
            throw Error();
          const body = Buffer.from(
            JSON.stringify({
              scope: "read",
              station: a.station,
              uid: a.owner.uid,
              epc: m.epc,
              at: Date.now(),
            }),
          ).toString("base64url");
          send(a.owner, {
            type: "tag",
            id: a.id,
            epc: m.epc,
            receipt: body + "." + mac(body),
          });
          finish(a);
          return;
        }
        if (m.type === "stop") {
          if (a.owner === s) finish(a);
          return;
        }
        if (m.type !== "start") throw Error();
        if (!a.ready || a.owner)
          return send(s, { type: "error", error: a.owner ? "busy" : "reader" });
        s.uid = uid;
        a.owner = s;
        a.id = randomUUID();
        a.timer = setInterval(() => {
          if (a.owner?.readyState === 1 && a.owner.alive)
            send(a.device, { type: "renew", id: a.id });
          else if (a.owner?.readyState !== 1) finish(a);
        }, 5000);
        send(s, { type: "started", id: a.id });
        send(a.device, { type: "start", id: a.id });
        broadcast(a);
      } catch {
        s.terminate();
      }
    });
  });
  const keepAlive = setInterval(() => {
    for (const a of stations.values())
      if (a.device) send(a.device, { type: "keepalive" });
  }, 5000);
  const heartbeat = setInterval(() => {
    for (const [k, v] of used) if (v < Date.now()) used.delete(k);
    for (const s of wss.clients) {
      if (!s.alive) s.terminate();
      else {
        s.alive = false;
        s.ping();
      }
    }
  }, 10000);
  server.on("close", () => {
    clearInterval(heartbeat);
    clearInterval(keepAlive);
  });
  return { server, wss };
}
module.exports = { createGateway };
if (require.main === module)
  createGateway({
    origin: process.env.RFID_ORIGIN,
    key: process.env.RFID_SIGNING_KEY,
    devices: JSON.parse(process.env.RFID_DEVICES || "{}"),
  }).server.listen(8787, "0.0.0.0");
