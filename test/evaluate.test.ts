import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { evaluate, renderTable } from "../src/evaluate.ts";
import { RECORDS } from "../src/records.ts";
import { VARIANTS } from "../src/synthetic.ts";

const results = evaluate();

test("each bad response fails exactly the intended checks, and faithful ones pass", () => {
  const unexpected = results.filter((result) => !result.asExpected);
  assert.deepEqual(unexpected, []);
});

test("every kind of response is tried in every language", () => {
  assert.equal(new Set(RECORDS.map((record) => record.id)).size, 15);
  for (const variant of Object.keys(VARIANTS)) {
    const languages = results
      .filter((result) => result.variant === variant)
      .map((result) => result.recordId.slice(0, 2));
    assert.deepEqual([...new Set(languages)].sort(), ["en", "fr", "ja"], variant);
  }
});

test("the results table in the README is current", () => {
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  assert.ok(readme.includes(renderTable(results)), "run `npm run evaluate` and update the README");
});
