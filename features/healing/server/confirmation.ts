import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// No external dependency or new environment setting. A process restart invalidates outstanding previews.
const key = randomBytes(32);
const timeout = 5 * 60 * 1000;

function signature(
  sessionId: number,
  operation: string,
  state: unknown,
  until: number,
) {
  return createHmac("sha256", key)
    .update(JSON.stringify([sessionId, operation, until, state]))
    .digest();
}

export function issueConfirmation(
  sessionId: number,
  operation: string,
  state: unknown,
) {
  const until = Date.now() + timeout;
  return `${until}.${signature(sessionId, operation, state, until).toString("base64url")}`;
}

export function verifiesConfirmation(
  token: string | undefined,
  sessionId: number,
  operation: string,
  state: unknown,
) {
  if (!token || !/^\d{13}\.[A-Za-z0-9_-]{43}$/.test(token)) return false;
  const [time, mac] = token.split(".");
  const until = Number(time);
  if (until < Date.now()) return false;
  const actual = Buffer.from(mac, "base64url");
  const expected = signature(sessionId, operation, state, until);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
