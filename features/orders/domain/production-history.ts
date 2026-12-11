import type {
  OrderProductionPhase,
  OrderProductionStage,
  OrderProductionVisit,
} from "../types/production-history";

const phaseOrder: Record<OrderProductionPhase, number> = {
  planting: 0,
  germination: 1,
  greenhouse: 2,
  "cold-room": 3,
  grafting: 4,
};

export function buildProductionHistory(
  visits: OrderProductionVisit[],
  today: string,
): OrderProductionStage[] {
  // SQL DATE values have no time. Use workflow order for same-day movements.
  const timeline = visits
    .flatMap((visit) => [
      { visit, date: visit.entryDate, isExit: false },
      { visit, date: visit.exitDate, isExit: true },
    ])
    .sort(
      (a, b) =>
        (b.date ?? "").localeCompare(a.date ?? "") ||
        phaseOrder[b.visit.phase] - phaseOrder[a.visit.phase] ||
        Number(b.isExit) - Number(a.isExit),
    );
  const latest = timeline.find(({ date }) => date && date <= today);
  const current = latest && !latest.isExit ? latest.visit.phase : null;

  const stages = new Map<OrderProductionPhase, OrderProductionStage>();
  for (const { visit, date, isExit } of timeline) {
    const { phase, location, seedType } = visit;
    let stage = stages.get(phase);
    if (!stage) {
      stage = {
        phase,
        locations: [],
        seeds: [],
        entryDate: null,
        exitDate: null,
        current: phase === current,
      };
      stages.set(phase, stage);
    }

    if (location && !stage.locations.includes(location)) {
      stage.locations.push(location);
    }
    // In descending date order, keep the last exit and first entry for the order.
    if (date && isExit) stage.exitDate ??= date;
    if (date && !isExit) stage.entryDate = date;

    if (seedType === undefined) continue;
    let detail = stage.seeds.find((seed) => seed.seedType === seedType);
    if (!detail) {
      detail = {
        seedType,
        locations: [],
        entryDate: null,
        exitDate: null,
      };
      stage.seeds.push(detail);
    }
    if (location && !detail.locations.includes(location))
      detail.locations.push(location);
    if (date && isExit) detail.exitDate ??= date;
    if (date && !isExit) detail.entryDate = date;
  }
  return [...stages.values()].sort(
    (a, b) => phaseOrder[a.phase] - phaseOrder[b.phase],
  );
}
