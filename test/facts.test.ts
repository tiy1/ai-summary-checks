import assert from "node:assert/strict";
import { test } from "node:test";
import { findFacts, type LoggedDays, type SymptomRecord } from "../src/facts.ts";

const record = (current: LoggedDays, previous: LoggedDays = {}): SymptomRecord => ({
  id: "test",
  scenario: "test",
  locale: "en",
  current,
  previous,
});
const ids = (r: SymptomRecord) => findFacts(r).map((finding) => finding.id);

test("two symptoms are linked from three shared days, not two", () => {
  assert.deepEqual(ids(record({ HOT_FLASH: [1, 2], SLEEP: [1, 2] })), []);
  assert.deepEqual(ids(record({ HOT_FLASH: [1, 2, 3], SLEEP: [1, 2, 3] })), [
    "co_occurrence:HOT_FLASH+SLEEP",
  ]);
});

test("several entries on one day count as one day", () => {
  assert.deepEqual(ids(record({ HOT_FLASH: [1, 1, 1], SLEEP: [1, 1, 1] })), []);
});

test("a change needs a previous period to compare with", () => {
  assert.deepEqual(ids(record({ FATIGUE: [1, 2] })), []);
  assert.deepEqual(ids(record({ FATIGUE: [1, 2] }, { FATIGUE: [1] })), [
    "frequency_change:FATIGUE",
  ]);
});

test("a symptom that stopped is still reported", () => {
  const [finding] = findFacts(record({}, { FATIGUE: [1, 2] }));
  assert.equal(
    finding?.observation,
    "Days with fatigue in this period: 0. Days in the previous period: 2.",
  );
});

test("entry order never changes the findings", () => {
  assert.deepEqual(
    findFacts(record({ SLEEP: [3, 1, 2], HOT_FLASH: [2, 3, 1] })),
    findFacts(record({ HOT_FLASH: [1, 2, 3], SLEEP: [1, 2, 3] })),
  );
});
