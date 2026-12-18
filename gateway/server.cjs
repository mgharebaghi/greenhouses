const { createServer } = require("node:http");
const { createHmac, timingSafeEqual, randomUUID } = require("node:crypto");
const { createPairing, stationPattern } = require("./pairing.cjs");
const { WebSocketServer } = require("next/dist/compiled/ws");
function same(a, b) {
  return (
    typeof a === "string" &&
    typeof b === "string" &&
    Buffer.byteLength(a) === Buffer.byteLength(b) &&
    timingSafeEqual(Buffer.from(a), Buffer.from(b))
  );
}
function modeReady(station, mode) {
  return mode === "hid" ? station.hidReady : station.ready;
}
function createGateway({ origin, key, devices, log = () => {} }) {
  if (
    !/^https:\/\/[^/]+$/.test(origin) ||
    !key ||
    key.length < 32 ||
    !devices ||
    new Set(Object.values(devices)).size !== Object.keys(devices).length ||
    Object.keys(devices).some(
      (name) =>
        !/^[A-Za-z0-9_-]{1,48}$/.test(name) || stationPattern.test(name),
    ) ||
    Object.values(devices).some(
      (v) => typeof v !== "string" || v.length < 32 || v === key,
    )
  )
    throw Error("Invalid RFID environment");
  const server = createServer((req, res) =>
    res.writeHead(req.url === "/healthz" ? 200 : 404).end(),
  );
  const wss = new WebSocketServer({
    server,
    path: "/ws/rfid",
    maxPayload: 4096,
    perMessageDeflate: false,
    verifyClient: (info) =>
      wss.clients.size < 500 && (!info.origin || info.origin === origin),
  });
  const stations = new Map(),
    used = new Map();
  const mac = (b) => createHmac("sha256", key).update(b).digest("base64url");
  function verify(value) {
    if (typeof value !== "string" || value.length > 4096) throw Error();
    const [body, sig, ...extra] = value.split(".");
    if (extra.length || !same(sig, mac(body))) throw Error();
    return JSON.parse(Buffer.from(body, "base64url"));
  }
  function sign(payload) {
    const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
    return body + "." + mac(body);
  }
  function consume(value, scope = "scan") {
    const t = verify(value);
    if (
      t.scope !== scope ||
      !Number.isSafeInteger(t.exp) ||
      t.exp <= Date.now() ||
      t.exp > Date.now() + 30_000 ||
      typeof t.nonce !== "string" ||
      t.nonce.length < 1 ||
      t.nonce.length > 100 ||
      used.size >= 10_000 ||
      used.has(t.nonce) ||
      !Number.isSafeInteger(t.uid) ||
      t.uid <= 0
    )
      throw Error();
    used.set(t.nonce, t.exp);
    return t;
  }
  const send = (s, m) => {
    if (s?.readyState === 1) {
      if (s.bufferedAmount > 65536) s.terminate();
      else s.send(JSON.stringify(m));
    }
  };
  const pairing = createPairing({ stations, send, sign, verify });
  function state(a) {
    return {
      type: "state",
      online: !!a.device,
      ready: a.ready,
      hidReady: a.hidReady,
      detail: a.detail,
      busy: !!a.owner,
    };
  }
  function broadcast(a) {
    for (const s of a.clients) send(s, state(a));
    pairing.publish();
  }
  function finish(a, error, stop = true) {
    if (!a.owner) return;
    if (stop) send(a.device, { type: "stop", id: a.id });
    if (error) send(a.owner, { type: "error", error });
    clearInterval(a.timer);
    clearTimeout(a.limit);
    a.owner = null;
    a.id = null;
    a.mode = null;
    broadcast(a);
  }
  wss.on("connection", (s, req) => {
    let a,
      uid,
      device = false,
      directory = false,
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
      if (directory) pairing.removeBrowser(s);
      if (!a) return;
      if (a.device === s) {
        log("offline", a.station);
        a.device = null;
        a.ready = false;
        a.hidReady = false;
        a.detail = "";
        if (a.enrolled) stations.delete(a.station);
        pairing.settle(a, false);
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
        if (directory) {
          if (m.type === "refresh") {
            const t = consume(m.ticket, "directory");
            if (t.uid !== uid) throw Error();
            pairing.registerBrowser(s, t);
            expiry.refresh();
          } else if (m.type === "pair") pairing.request(s, m.station);
          else throw Error();
          return;
        }
        if (!a) {
          if (m.type === "directory" && req.headers.origin === origin) {
            const t = consume(m.ticket, "directory");
            uid = t.uid;
            directory = true;
            pairing.registerBrowser(s, t);
            clearTimeout(deadline);
            expiry = setTimeout(() => s.close(4001), 65000);
            return;
          }
          if (m.type === "device-enroll" && !req.headers.origin) {
            a = pairing.enroll(m, s);
            device = true;
            clearTimeout(deadline);
            log("connected", a.station);
            send(s, { type: "welcome" });
            broadcast(a);
            return;
          }
          let station = m.station;
          if (
            m.type === "device" &&
            !req.headers.origin &&
            Object.hasOwn(devices, station) &&
            same(devices[station], m.token)
          ) {
            device = true;
          } else if (m.type === "browser" && req.headers.origin === origin) {
            const t = consume(m.ticket);
            station = t.station;
            uid = t.uid;
            expiry = setTimeout(() => s.close(4001), 65000);
          } else throw Error();
          if (typeof station !== "string") throw Error();
          if (stationPattern.test(station)) {
            a = stations.get(station);
            if (device || !a?.device || !a.enrolled || a.uid !== uid)
              throw Error();
            a.clients.add(s);
            clearTimeout(deadline);
            broadcast(a);
            return;
          }
          if (!Object.hasOwn(devices, station)) throw Error();
          if (!stations.has(station))
            stations.set(station, {
              station,
              ready: false,
              hidReady: false,
              detail: "",
              clients: new Set(),
            });
          a = stations.get(station);
          clearTimeout(deadline);
          if (device) {
            if (a.device) throw Error();
            a.device = s;
            log("connected", station);
            send(s, { type: "welcome" });
          } else a.clients.add(s);
          broadcast(a);
          return;
        }
        if (device) {
          if (a.device !== s) throw Error();
          if (pairing.deviceMessage(a, s, m)) return;
          if (m.type === "status") {
            if (m.hidReady !== undefined && typeof m.hidReady !== "boolean")
              throw Error();
            if (a.ready !== (m.ready === true))
              log(m.ready === true ? "ready" : "disconnected", a.station);
            a.ready = m.ready === true;
            a.hidReady = m.hidReady === true;
            a.detail = String(m.detail || "").slice(0, 100);
            if (a.owner && !modeReady(a, a.mode)) finish(a, "reader");
            else broadcast(a);
            return;
          }
          if (
            !a.owner ||
            m.id !== a.id ||
            (m.mode !== undefined && m.mode !== a.mode)
          )
            return;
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
          send(a.owner, {
            type: "tag",
            id: a.id,
            epc: m.epc,
            receipt: sign({
              scope: "read",
              station: a.station,
              uid: a.owner.uid,
              epc: m.epc,
              at: Date.now(),
            }),
          });
          finish(a);
          return;
        }
        if (m.type === "refresh") {
          const t = consume(m.ticket);
          if (t.uid !== uid || t.station !== a.station) throw Error();
          expiry.refresh();
          return;
        }
        if (m.type === "stop") {
          if (a.owner === s) finish(a);
          return;
        }
        if (m.type !== "start") throw Error();
        const mode = m.mode === undefined ? "sdk" : m.mode;
        if (mode !== "sdk" && mode !== "hid") throw Error();
        if (!modeReady(a, mode) || a.owner)
          return send(s, { type: "error", error: a.owner ? "busy" : "reader" });
        s.uid = uid;
        a.owner = s;
        a.id = randomUUID();
        a.mode = mode;
        a.limit = setTimeout(() => finish(a, "timeout"), 60000);
        a.timer = setInterval(() => {
          if (a.owner?.readyState === 1 && a.owner.alive)
            send(a.device, { type: "renew", id: a.id, mode: a.mode });
          else if (a.owner?.readyState !== 1) finish(a);
        }, 5000);
        send(s, { type: "started", id: a.id, mode });
        send(a.device, { type: "start", id: a.id, mode });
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
    log: (event, station) =>
      console.info(
        JSON.stringify({ event, station, time: new Date().toISOString() }),
      ),
    devices: JSON.parse(process.env.RFID_DEVICES || "{}"),
  }).server.listen(8787, "0.0.0.0");
