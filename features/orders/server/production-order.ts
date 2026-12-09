import "server-only";
import { InputValidationError } from "@/shared/validation/input";

export function assertUnchangedOrder(
  savedOrderId: number | null,
  submittedOrderId: number,
) {
  if (savedOrderId !== submittedOrderId) {
    throw new InputValidationError({
      OrderID: ["تغییر سفارش این رکورد در زمان ویرایش مجاز نیست."],
    });
  }
}
