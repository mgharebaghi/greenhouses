import type {
  GraftingOperationRecord,
  GraftWorkerRecord,
} from "@/features/grafting/types/record";
import type { RecoveryRoomRecord } from "@/features/recovery-rooms/types/record";
import { z } from "zod";
import { recoveryRoomSchema } from "../schema";

export type RecoveryRoomFormData = z.infer<typeof recoveryRoomSchema>;

export type RecoveryWorkerDTO = GraftWorkerRecord & {
  // Reserved UI contract; current database has no loss column or recovery storage.
  LossPerWorker?: number | null;
  worker: {
    FirstName: string | null;
    LastName: string | null;
    NationalCode: string | null;
    PersonCode: string | null;
  } | null;
};

export type RecoveryGraftingOpDTO = GraftingOperationRecord & {
  order: {
    OrderCode: string | null;
    customer: {
      FirstName: string | null;
      LastName: string | null;
    } | null;
  } | null;
  workers: RecoveryWorkerDTO[];
};

export type RecoveryRoomListItem = RecoveryRoomRecord & {
  operation: RecoveryGraftingOpDTO | null;
};

export type * from "./record";
