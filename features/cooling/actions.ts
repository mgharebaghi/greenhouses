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

export async function listCooling(input: unknown) {
  return listPhase("cooling", input);
}
export async function listCoolingTrays(input: unknown) {
  return listPhaseTrays("cooling", input);
}
export async function selectCoolingTrays(input: unknown) {
  return selectPhaseTrays("cooling", input);
}

export async function saveCoolingBatch(input: unknown, approval?: unknown) {
  return savePhaseBatch("cooling", input, approval);
}
export async function editCooling(input: unknown, approval?: unknown) {
  return editPhase("cooling", input, approval);
}
export async function deleteCooling(input: unknown) {
  return deletePhase("cooling", input);
}
