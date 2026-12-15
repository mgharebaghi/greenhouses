import type { TrayTypeRecord } from "@/features/tray-types/types/record";

// Plain transport contracts. No ORM or framework dependencies.
export type GraftingOperationRecord = {
  ID: number;
  OrderID: number | null;
  ColdRoomExitDate: Date | string | null;
  GraftingDate: Date | string | null;
  TrayNumber: number | null;
  TrayID: number | null;
  tray: TrayTypeRecord | null;
  PlantingBed: string | null;
  PlantingBedRatio: number | null;
  GraftingClamp: string | null;
  GraftingStick: string | null;
  GraftingTechnicianID: number | null;
};

export type GraftWorkerRecord = {
  ID: number;
  GraftingOperationID: number | null;
  GraftWorkerID: number | null;
};
