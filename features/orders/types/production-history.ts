export type OrderProductionPhase =
  "planting" | "germination" | "greenhouse" | "cold-room" | "grafting";

export type OrderProductionVisit = {
  phase: OrderProductionPhase;
  seedType?: boolean | null;
  location: string | null;
  entryDate: string | null;
  exitDate: string | null;
};

type ProductionDates = Pick<OrderProductionVisit, "entryDate" | "exitDate">;

export type OrderProductionSeedDetail = ProductionDates & {
  seedType: boolean | null;
  locations: string[];
};

export type OrderProductionStage = ProductionDates & {
  phase: OrderProductionPhase;
  locations: string[];
  seeds: OrderProductionSeedDetail[];
  current: boolean;
};
