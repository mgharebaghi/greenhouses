import test from "node:test";
import assert from "node:assert/strict";
import { tagInput, types, statuses } from "../features/rfid/domain/tag";
test("RFID preserves leading zeros and rejects non-byte and oversized input", () => {
  const item = { kind: types[0], status: statuses[0], code: " 00ab " };
  assert.equal(tagInput.parse(item).code, "00AB");
  for (const code of ["", "12Z3", "001", "AB".repeat(51)])
    assert.equal(tagInput.safeParse({ ...item, code }).success, false);
  assert.equal(
    tagInput.safeParse({ ...item, status: "unknown" }).success,
    false,
  );
});
