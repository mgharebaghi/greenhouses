import type { RecoveryGraftingOpDTO } from "../types";

export function recoveryCustomerName(
  order: RecoveryGraftingOpDTO["order"] | undefined,
) {
  return [order?.customer?.FirstName, order?.customer?.LastName]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" ");
}
