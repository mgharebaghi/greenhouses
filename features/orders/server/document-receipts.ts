import { randomUUID } from "node:crypto";
import type { ActionResult } from "@/shared/contracts/action-result";

type SaveResult = ActionResult & { retryBlocked?: boolean };
type Receipt = {
  userId: number;
  orderId: number | null;
  expiresAt: number;
  pending: boolean;
  completed?: SaveResult;
};

const receipts = new Map<string, Receipt>();
const TTL = 20 * 60_000;
export function issueReceipt(
  userId: number,
  orderId: number | null,
  now = Date.now(),
) {
  let active = 0;
  for (const [key, entry] of receipts) {
    if (!entry.pending && entry.expiresAt <= now) receipts.delete(key);
    else if (entry.userId === userId) active++;
  }
  if (receipts.size >= 4096 || active >= 150) return null;
  const token = randomUUID();
  receipts.set(token, {
    userId,
    orderId,
    expiresAt: now + TTL,
    pending: false,
  });
  return token;
}
export function getReceipt(
  token: string,
  userId: number,
  orderId: number | null,
  now = Date.now(),
) {
  const entry = receipts.get(token);
  if (
    !entry ||
    entry.userId !== userId ||
    entry.orderId !== orderId ||
    entry.expiresAt <= now
  )
    return null;
  return entry;
}
