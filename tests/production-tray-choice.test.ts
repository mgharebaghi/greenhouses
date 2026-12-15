import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_SQL_INT,
  isProductionTrayCapacity,
  productionTrayRevision,
  selectedProductionTray,
} from "../features/tray-types/domain/production-choice";
import { createServerLoader } from "./helpers/server-loader";

const tray = {
  ID: 1,
  TrayTypeName: "Custom",
  TrayMaterial: "PP",
  TrayHoleNumber: 19,
  TrayHoleVolume: 15,
  ProducerID: null,
  producerName: null,
};

test("editing selects the recorded TrayID, as distinct from matching tray specifications", () => {
  const other = { ...tray, ID: 2 };
  assert.equal(selectedProductionTray([tray, other], 2), other);
  assert.equal(selectedProductionTray([tray], 2), undefined);
  assert.equal(selectedProductionTray([tray, other], null), undefined);
  assert.notEqual(
    productionTrayRevision(tray),
    productionTrayRevision({ ...tray, TrayHoleVolume: 20 }),
  );
});

test("capacity and calculated counts must fit SQL Server Int, without requiring optional catalog fields", () => {
  const optional = { ...tray, TrayMaterial: null, TrayHoleVolume: null };
  assert.equal(selectedProductionTray([optional], 1), optional);
  for (const TrayHoleNumber of [null, -1, 0, 2.5, MAX_SQL_INT + 1]) {
    assert.equal(isProductionTrayCapacity(TrayHoleNumber), false);
    assert.equal(
      selectedProductionTray([{ ...tray, TrayHoleNumber }], 1),
      undefined,
    );
  }
  const { load } = createServerLoader({});
  const assertCount = load("@/features/tray-types/server/production-choice")
    .assertProductionTrayCount as (count: number | null) => number;
  assert.equal(assertCount(0), 0);
  assert.equal(assertCount(MAX_SQL_INT), MAX_SQL_INT);
  assert.throws(() => assertCount(MAX_SQL_INT + 1), {
    name: "InputValidationError",
  });
});
