import assert from "node:assert/strict";
import test from "node:test";
import {
  distinctWorkerIds,
  matchesWorker,
  workerSelectionOptions,
} from "../features/grafting/domain/worker-selection";
import type { GraftingOperationWithDetails } from "../features/grafting/types";

test("grafting form IDs remain unique, positive SQL integers in selection order", () => {
  assert.deepEqual(
    distinctWorkerIds([2, 1, 2, null, undefined, 0, -1, 3.5, NaN, 2147483648]),
    [2, 1],
  );
});

test("grafting picker retains old assignments without offering other unqualified people", () => {
  const eligible = [
    {
      id: 1,
      label: "علی کریمی",
      legal: false,
      personCode: "001025",
      nationalCode: "0012345678",
    },
  ];
  const saved: GraftingOperationWithDetails["workers"] = [
    {
      ID: 19,
      GraftWorkerID: 2,
      GraftingOperationID: 3,
      person: {
        ID: 2,
        FirstName: "مریم",
        LastName: "رضایی",
        PersonCode: "02",
        NationalCode: "0023456789",
      },
    },
  ];
  assert.deepEqual(
    [...workerSelectionOptions(eligible, saved, []).keys()],
    [1],
  );
  const options = workerSelectionOptions(eligible, saved, [2]);
  assert.deepEqual([...options.keys()], [1, 2]);
  assert.equal(options.get(1)?.eligible, true);
  assert.equal(options.get(2)?.eligible, false);
  assert.equal(options.get(2)?.nationalCode, "0023456789");
  assert.equal(options.get(2)?.name, "مریم رضایی");
});

test("worker search handles names, mixed scripts, and leading zero identifiers", () => {
  const worker = {
    id: 1,
    name: "علی کریمی",
    personCode: "001025",
    nationalCode: "0012345678",
  };
  for (const query of ["كريمي", "علي", "علي  كريمي", "۰۰۱۰۲۵", "٠٠١٢٣٤٥٦٧٨"])
    assert.ok(matchesWorker(query, worker), query);
  assert.equal(matchesWorker("علی ۰۰۹", worker), false);
});
