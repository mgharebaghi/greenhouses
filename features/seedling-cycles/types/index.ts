import type { ActionResult } from "@/shared/contracts/action-result";
import type { SeedVariety } from "@/shared/contracts/seed-variety";

export type CycleGreenhouseOption = { value: number; label: string | null };
export interface StartSeedlingCycle {
  ID: number;
  OrderID?: number | null;
  SeedType?: boolean | null;
  GerminationRoomExitDate?: string | Date | null;
  NumberOfLostSeedlingFromGermination?: number | null;
  GreenhouseEntryDate?: string | Date | null;
  NumberOfTrays?: number | null;
  GreenhouseID?: number | null;
  SalonName?: string | null;
  GreenhouseExitDate?: string | Date | null;
  NumberOfLostSeedlingFromGreenhouse?: number | null;
  // Relations
  order?: {
    OrderCode?: string | null;
    customerName?: string | null;
    rootstockPackage?: {
      variety?: SeedVariety | null;
    } | null;
    scionPackage?: {
      variety?: SeedVariety | null;
    } | null;
  } | null;
  greenhouse?: {
    GreenhouseName?: string | null;
  } | null;
}

export interface StartSeedlingCycleInput {
  OrderID: number;
  SeedType: boolean;
  GerminationRoomExitDate: Date;
  NumberOfLostSeedlingFromGermination?: number;
  GreenhouseEntryDate: Date;
  NumberOfTrays?: number;
  GreenhouseID: number;
  SalonName?: string;
  GreenhouseExitDate?: Date;
  NumberOfLostSeedlingFromGreenhouse?: number;
}

export type StartSeedlingCycleCreateRes = ActionResult & { id?: number };

export type * from "./record";
