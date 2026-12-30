import type {
  listPhase,
  listPhaseTrays,
  selectPhaseTrays,
} from "./server/read";
import type { deletePhase, editPhase, savePhaseBatch } from "./server/write";

export type TrayPhaseActions = {
  list: (input: unknown) => ReturnType<typeof listPhase>;
  trays: (input: unknown) => ReturnType<typeof listPhaseTrays>;
  select: (input: unknown) => ReturnType<typeof selectPhaseTrays>;
  save: (
    input: unknown,
    approval?: unknown,
  ) => ReturnType<typeof savePhaseBatch>;
  edit: (input: unknown, approval?: unknown) => ReturnType<typeof editPhase>;
  remove: (input: unknown) => ReturnType<typeof deletePhase>;
};
export type PhaseListing = Awaited<ReturnType<TrayPhaseActions["list"]>>;
export type PhaseRow = Extract<PhaseListing, { status: "ok" }>["rows"][number];
