// node --test lib/rules.test.mjs   (unit tests of the rules against problems/01_roadcount.md and the central rules)
import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateStatus, validateBatch, retryAfterSeconds, reasonLength, okRateTenths, formatOkRate, isRed,
} from "./rules.mjs";

const a = (car, bus, truck) => ({ car, bus, truck });

test("R1–R3 boundary table (640x640)", () => {
  const cases = [
    [a(15, 0, 0), "OK"], [a(16, 0, 0), "WARN"], [a(17, 0, 0), "WARN"],
    [a(30, 0, 0), "WARN"], [a(31, 0, 0), "ALERT"], [a(32, 0, 0), "ALERT"],
    [a(7, 3, 0), "OK"], [a(6, 4, 0), "OK"], [a(5, 5, 0), "WARN"],
    [a(9, 0, 7), "WARN"], [a(8, 0, 8), "ALERT"], [a(7, 0, 9), "ALERT"],
    [a(0, 0, 0), "OK"],
  ];
  for (const [ans, want] of cases) assert.equal(evaluateStatus(ans, 640, 640, false), want, JSON.stringify(ans));
});

test("R4 short side 319/320/321 and G7 priority", () => {
  assert.equal(evaluateStatus(a(5, 0, 0), 640, 319, false), "INVALID");
  assert.equal(evaluateStatus(a(5, 0, 0), 640, 320, false), "OK");
  assert.equal(evaluateStatus(a(5, 0, 0), 640, 321, false), "OK");
  assert.equal(evaluateStatus(a(5, 0, 0), 319, 640, false), "INVALID");
  assert.equal(evaluateStatus(a(2, 0, 8), 640, 319, false), "INVALID");
});

test("G1 / G3 batch size", () => {
  assert.ok(validateBatch(0, false, false));
  assert.equal(validateBatch(1, false, false), null);
  assert.equal(validateBatch(30, false, false), null);
  assert.ok(validateBatch(31, false, false));
  assert.equal(validateBatch(5, true, false), null);
  assert.ok(validateBatch(6, true, false));
});

test("G6 Retry-After", () => {
  assert.equal(retryAfterSeconds(198, 1), null); // 199
  assert.equal(retryAfterSeconds(199, 1), null); // 200
  assert.equal(retryAfterSeconds(200, 1), 60); // 201
  assert.equal(retryAfterSeconds(200, 30), 240); // over 30 -> ceil(30/8)=4 -> 240
});

test("G8 reason length in code points after trim", () => {
  assert.equal(reasonLength("  รถติดหนัก  "), 9);
  assert.equal(reasonLength("รถติดหนักม"), 10);
  assert.equal(reasonLength("รถติดหนักมา"), 11);
});

test("G9 / G10 ok rate and red", () => {
  assert.equal(formatOkRate(okRateTenths(2, 1, 0)), "66.7");
  assert.equal(formatOkRate(okRateTenths(7, 3, 0)), "70.0");
  assert.equal(formatOkRate(okRateTenths(0, 0, 0)), "NA");
  assert.equal(formatOkRate(okRateTenths(51, 22, 0)), "69.9");
  assert.equal(formatOkRate(okRateTenths(54, 23, 0)), "70.1");
  assert.equal(isRed(okRateTenths(51, 22, 0)), true);
  assert.equal(isRed(okRateTenths(7, 3, 0)), false);
  assert.equal(isRed(okRateTenths(54, 23, 0)), false);
  assert.equal(isRed(null), false);
  // half-up at exactly .x5: 1/8 = 12.5% -> 125 tenths
  assert.equal(formatOkRate(okRateTenths(1, 7, 0)), "12.5");
  // 1/16 = 6.25 -> 6.3 (half-up)
  assert.equal(formatOkRate(okRateTenths(1, 15, 0)), "6.3");
});

test("BUG_MODE=1 breaks exactly the 3 documented boundaries", () => {
  assert.equal(evaluateStatus(a(6, 4, 0), 640, 640, true), "WARN"); // BUG-1
  assert.equal(evaluateStatus(a(7, 3, 0), 640, 640, true), "OK");
  assert.equal(evaluateStatus(a(5, 0, 0), 640, 320, true), "INVALID"); // BUG-2
  assert.equal(evaluateStatus(a(5, 0, 0), 640, 321, true), "OK");
  assert.equal(validateBatch(6, true, true), null); // BUG-3
  assert.ok(validateBatch(7, true, true));
});
