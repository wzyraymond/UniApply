import assert from "node:assert/strict";
import { test } from "node:test";

import { compactPeople, numberWithCommas, usdRange } from "../src/lib/format.ts";

test("numberWithCommas groups thousands", () => {
  assert.equal(numberWithCommas(1234567), "1,234,567");
});

test("usdRange formats a dollar range", () => {
  assert.equal(usdRange(10000, 20000), "$10,000 - $20,000");
});

test("compactPeople uses Chinese units for large populations", () => {
  assert.equal(compactPeople(5000), "5,000");
  assert.equal(compactPeople(123456), "12.3万");
  assert.equal(compactPeople(123456789), "1.23亿");
});
