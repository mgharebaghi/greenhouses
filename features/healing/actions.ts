"use server";
import {
  listPhase,
  listPhaseTrays,
  selectPhaseTrays,
  listHealingRooms as readRooms,
  healingTrayBounds as readBounds,
} from "@/features/tray-phases/server/read";

export async function listHealing(input: unknown) {
  return listPhase("healing", input);
}
export async function listHealingTrays(input: unknown) {
  return listPhaseTrays("healing", input);
}
export async function selectHealingTrays(input: unknown) {
  return selectPhaseTrays("healing", input);
}

export async function listHealingRooms() {
  return readRooms();
}
export async function healingTrayBounds(input: unknown) {
  return readBounds(input);
}

import {
  deletePhase,
  editPhase,
  savePhaseBatch,
} from "@/features/tray-phases/server/write";

export async function saveHealingBatch(input: unknown, approval?: unknown) {
  return savePhaseBatch("healing", input, approval);
}
export async function editHealing(input: unknown, approval?: unknown) {
  return editPhase("healing", input, approval);
}
export async function deleteHealing(input: unknown) {
  return deletePhase("healing", input);
}
