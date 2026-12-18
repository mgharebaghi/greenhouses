import test from "node:test";
import assert from "node:assert/strict";
import { readerReady } from "@/features/rfid/domain/reader";

test("RFID keyboard and SDK reader readiness are independent and legacy devices remain compatible", () => {
  assert.equal(readerReady({ ready: true }, "sdk"), true);
  assert.equal(readerReady({ ready: true }, "hid"), false);
  assert.equal(readerReady({ ready: false, hidReady: true }, "hid"), true);
  assert.equal(readerReady({ ready: false, hidReady: true }, "sdk"), false);
});
