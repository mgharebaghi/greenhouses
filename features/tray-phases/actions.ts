"use server";
import {
  listHealingRooms,
  listPhaseTechnicians,
  readPhaseDateLimits,
} from "./server/read";

export async function listTechnicians() {
  return listPhaseTechnicians();
}

export async function listRecoveryRooms() {
  return listHealingRooms();
}

export async function getPhaseDateLimits(input: unknown) {
  return readPhaseDateLimits(input);
}
