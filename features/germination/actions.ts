"use server";
import {
  deletePhase,
  editPhase,
  savePhaseBatch,
} from "@/features/tray-phases/server/write";
import {
  listPhase,
  listPhaseTrays,
  selectPhaseTrays,
} from "@/features/tray-phases/server/read";

export async function listGermination(input: unknown) {
  return listPhase("germination", input);
}
export async function listGerminationTrays(input: unknown) {
  return listPhaseTrays("germination", input);
}
export async function selectGerminationTrays(input: unknown) {
  return selectPhaseTrays("germination", input);
}

export async function saveGerminationBatch(input: unknown, approval?: unknown) {
  return savePhaseBatch("germination", input, approval);
}
export async function editGermination(input: unknown, approval?: unknown) {
  return editPhase("germination", input, approval);
}
export async function deleteGermination(input: unknown) {
  return deletePhase("germination", input);
}
