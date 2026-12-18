const { createHash, randomUUID } = require("node:crypto");

const stationPattern = /^win-[0-9a-f]{32}$/;
const tokenPattern = /^[0-9a-f]{64}$/;
const legacyPattern = /^[A-Za-z0-9_-]{1,48}$/;
const maxUnpaired = 40;
const maxWindows = 200;
const pairTime = 60_000;
const safeLabel = (value) =>
  typeof value === "string"
    ? value
        .replace(/[\p{Cc}\p{Cf}]/gu, "")
        .trim()
        .slice(0, 64)
    : "";

function createPairing({ stations, send, sign, verify }) {
  const directories = new Map();

  function directoryMessage({ uid, legacyStations }) {
    const devices = [];
    for (const a of stations.values()) {
      if (!a.device) continue;
      if (
        a.enrolled
          ? a.uid != null && a.uid !== uid
          : !legacyStations.has(a.station)
      )
        continue;
      devices.push({
        station: a.station,
        name: a.name ?? a.station,
        ready: a.ready,
        hidReady: a.hidReady,
        busy: !!(a.owner || a.pair),
        paired: !a.enrolled || a.uid != null,
      });
    }
    return { type: "directory-state", devices };
  }

  let queued = false;
  function publish() {
    if (queued || !directories.size) return;
    queued = true;
    setTimeout(() => {
      queued = false;
      for (const [s, browser] of directories) updateBrowser(s, browser);
    }, 40).unref();
  }

  function updateBrowser(s, browser) {
    const message = directoryMessage(browser);
    const snapshot = JSON.stringify(message.devices);
    if (snapshot === browser.snapshot) return;
    browser.snapshot = snapshot;
    send(s, message);
  }

  function settle(a, ok) {
    const pending = a.pair;
    if (!pending) return;
    clearTimeout(pending.timer);
    if (ok) a.uid = pending.uid;
    a.pair = null;
    send(pending.browser, { type: "pair-result", station: a.station, ok });
    if (!ok) send(a.device, { type: "pair-cancel", id: pending.id });
    publish();
  }

  function registerBrowser(s, ticket) {
    if (
      !Array.isArray(ticket.legacyStations) ||
      ticket.legacyStations.length > 200 ||
      ticket.legacyStations.some(
        (station) =>
          typeof station !== "string" || !legacyPattern.test(station),
      )
    )
      throw Error();
    const browser = {
      uid: ticket.uid,
      name: safeLabel(ticket.name) || String(ticket.uid),
      legacyStations: new Set(ticket.legacyStations),
      lastPair: directories.get(s)?.lastPair ?? 0,
    };
    directories.set(s, browser);
    updateBrowser(s, browser);
  }

  function removeBrowser(s) {
    if (!directories.delete(s)) return;
    for (const a of stations.values())
      if (a.pair?.browser === s && !a.pair.granted) settle(a, false);
  }

  function request(s, station) {
    const browser = directories.get(s);
    const a = stations.get(station);
    const now = Date.now();
    if (
      !browser ||
      typeof station !== "string" ||
      !stationPattern.test(station) ||
      now - browser.lastPair < 2_000 ||
      !a?.device ||
      !a.enrolled ||
      a.uid != null ||
      a.pair ||
      [...stations.values()].some((entry) => entry.pair?.uid === browser.uid)
    ) {
      if (typeof station === "string" && stationPattern.test(station))
        send(s, { type: "pair-result", station, ok: false });
      return;
    }
    browser.lastPair = now;
    const id = randomUUID();
    const expiresAt = now + pairTime;
    a.pair = {
      id,
      uid: browser.uid,
      browser: s,
      device: a.device,
      expiresAt,
      granted: false,
      timer: setTimeout(() => settle(a, false), pairTime),
    };
    send(a.device, { type: "pair-request", id, user: browser.name, expiresAt });
    publish();
  }

  function enroll(m, s) {
    if (
      typeof m.token !== "string" ||
      !tokenPattern.test(m.token) ||
      typeof m.station !== "string" ||
      !stationPattern.test(m.station) ||
      m.station !==
        "win-" +
          createHash("sha256").update(m.token).digest("hex").slice(0, 32) ||
      stations.has(m.station)
    )
      throw Error();
    let uid;
    if (m.grant !== undefined) {
      const grant = verify(m.grant);
      if (
        grant.scope !== "device-grant" ||
        grant.station !== m.station ||
        !Number.isSafeInteger(grant.uid) ||
        grant.uid <= 0
      )
        throw Error();
      uid = grant.uid;
    }
    const online = [...stations.values()].filter((a) => a.enrolled);
    if (
      online.length >= maxWindows ||
      (uid == null && online.filter((a) => a.uid == null).length >= maxUnpaired)
    )
      throw Error();
    const a = {
      station: m.station,
      name: safeLabel(m.name) || m.station,
      enrolled: true,
      uid,
      ready: false,
      hidReady: false,
      detail: "",
      clients: new Set(),
      device: s,
      pair: null,
    };
    stations.set(a.station, a);
    return a;
  }

  function deviceMessage(a, s, m) {
    if (!a.enrolled || !["pair-response", "pair-stored"].includes(m.type))
      return false;
    const pending = a.pair;
    if (
      !pending ||
      pending.device !== s ||
      pending.id !== m.id ||
      pending.expiresAt <= Date.now()
    )
      return true;
    if (m.type === "pair-response") {
      if (pending.granted || typeof m.approved !== "boolean") return true;
      if (!m.approved || pending.browser.readyState !== 1) settle(a, false);
      else {
        pending.granted = true;
        send(s, {
          type: "pair-grant",
          id: pending.id,
          grant: sign({
            scope: "device-grant",
            station: a.station,
            uid: pending.uid,
          }),
        });
      }
    } else if (pending.granted) settle(a, true);
    return true;
  }

  return {
    publish,
    settle,
    registerBrowser,
    removeBrowser,
    request,
    enroll,
    deviceMessage,
  };
}

module.exports = { createPairing, stationPattern };
