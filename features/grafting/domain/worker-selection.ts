import { matchesPersonOption } from "@/features/people/domain/options";
import type { GraftingFormData, GraftingOperationWithDetails } from "../types";

export type WorkerCardData = {
  id: number;
  name: string;
  personCode?: string | null;
  nationalCode?: string | null;
};

export type WorkerSelectionOption = WorkerCardData & { eligible: boolean };

function validWorkerId(id: number | null | undefined): id is number {
  return (
    typeof id === "number" && Number.isInteger(id) && id > 0 && id <= 2147483647
  );
}

export function distinctWorkerIds(ids: readonly (number | null | undefined)[]) {
  return [...new Set(ids.filter(validWorkerId))];
}

export function workerSelectionOptions(
  people: GraftingFormData["workers"],
  saved: GraftingOperationWithDetails["workers"],
  selectedIds: readonly number[],
) {
  const options = new Map<number, WorkerSelectionOption>();
  const selected = new Set(selectedIds);

  for (const { id, label, personCode, nationalCode } of people) {
    if (validWorkerId(id))
      options.set(id, {
        id,
        name: label,
        personCode,
        nationalCode,
        eligible: true,
      });
  }

  // An old assignment may no longer be eligible, but is editable while in the form.
  for (const { GraftWorkerID: id, person } of saved) {
    if (id == null || !selected.has(id) || options.has(id)) continue;
    options.set(id, {
      id,
      name: [person?.FirstName, person?.LastName].filter(Boolean).join(" "),
      personCode: person?.PersonCode,
      nationalCode: person?.NationalCode,
      eligible: false,
    });
  }

  return options;
}

export function matchesWorker(search: string, worker: WorkerCardData) {
  return matchesPersonOption(
    search,
    [worker.name, worker.personCode, worker.nationalCode]
      .filter(Boolean)
      .join(" "),
  );
}
