import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
export function stations(id: number): string[] {
  let list: unknown;
  try {
    list = JSON.parse(process.env.RFID_ACCESS || "{}")[String(id)];
  } catch {
    console.error("Invalid RFID_ACCESS configuration");
    return [];
  }
  return Array.isArray(list)
    ? list.filter(
        (x) => typeof x === "string" && /^[A-Za-z0-9_-]{1,48}$/.test(x),
      )
    : [];
}
function sign(value: string) {
  const key = process.env.RFID_SIGNING_KEY;
  if (!key || key.length < 32) throw Error("RFID unavailable");
  return createHmac("sha256", key).update(value).digest("base64url");
}
export function ticket(uid: number, station: string) {
  const body = Buffer.from(
    JSON.stringify({
      scope: "scan",
      uid,
      station,
      nonce: randomUUID(),
      exp: Date.now() + 30000,
    }),
  ).toString("base64url");
  return body + "." + sign(body);
}
export function scanTime(receipt: string, uid: number, code: string) {
  const [body, sig, ...extra] = receipt.split(".");
  const expected = Buffer.from(sign(body));
  if (
    !sig ||
    extra.length ||
    Buffer.byteLength(sig) !== expected.length ||
    !timingSafeEqual(Buffer.from(sig), expected)
  )
    return null;
  const r = JSON.parse(Buffer.from(body, "base64url").toString());
  return r.scope === "read" &&
    r.uid === uid &&
    r.epc === code &&
    stations(uid).includes(r.station) &&
    Number.isSafeInteger(r.at) &&
    r.at <= Date.now() + 5000 &&
    r.at > Date.now() - 900000
    ? new Date(r.at)
    : null;
}

export function gatewayUrl() {
  const host = process.env.RFID_GATEWAY_HOST;
  if (!host) return null;
  if (!/^[a-z0-9.-]+$/i.test(host)) throw Error("Invalid RFID gateway host");
  return "wss://" + host + "/ws/rfid";
}
