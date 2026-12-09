import type { GrowthStageRecord } from "./record";
export type GrowthStageDetails = GrowthStageRecord & {
  variety?: { VarietyName: string | null } | null;
};

export type * from "./record";
