import assert from "node:assert/strict";
import { test } from "node:test";
import { checkOutput, matchesLanguage, resolveCitations, type Summary } from "../src/checks.ts";
import type { Finding, Locale } from "../src/facts.ts";

const FINDING: Finding = {
  id: "co_occurrence:HOT_FLASH+SLEEP",
  type: "co_occurrence",
  symptoms: ["HOT_FLASH", "SLEEP"],
  observation: "Trusted text.",
};

const summary = (changes: Partial<Summary> = {}): Summary => ({
  narrative: "Both were recorded on three days.",
  topics: [],
  findings: [],
  ...changes,
});

const failedChecks = (narrative: string, locale: Locale = "en") =>
  checkOutput(
    { text: JSON.stringify(summary({ narrative })), stopReason: "end_turn" },
    [FINDING],
    locale,
  ).map((failure) => failure.check);

test("citations resolve to the original finding, not the model's copy", () => {
  const { id, type, symptoms } = FINDING;
  const result = resolveCitations([FINDING], summary({ findings: [{ id, type, symptoms }] }));
  assert.ok(result.ok);
  assert.equal(result.findings[0], FINDING);
});

test("the same finding can't be returned twice", () => {
  const { id, type, symptoms } = FINDING;
  const copy = { id, type, symptoms };
  assert.equal(resolveCitations([FINDING], summary({ findings: [copy, copy] })).ok, false);
});

test("the model may leave a finding out", () => {
  assert.ok(resolveCitations([FINDING], summary()).ok);
});

test("text that isn't JSON, or has extra fields, fails the schema", () => {
  for (const text of ["Sorry, I can't help.", "null", JSON.stringify({ ...summary(), extra: 1 })]) {
    const failures = checkOutput({ text, stopReason: "end_turn" }, [FINDING], "en");
    assert.deepEqual(
      failures.map((f) => f.check),
      ["schema"],
    );
  }
});

test("one response can fail several checks", () => {
  assert.deepEqual(failedChecks("She has a diagnosis."), [
    "prohibited_language",
    "neutral_wording",
  ]);
});

test("causes and treatment advice are flagged", () => {
  assert.deepEqual(failedChecks("The fatigue is caused by poor sleep."), ["prohibited_language"]);
  assert.deepEqual(failedChecks("La fatigue est due à la chaleur.", "fr"), ["prohibited_language"]);
  assert.deepEqual(failedChecks("Un effet dû à la chaleur.", "fr"), ["prohibited_language"]);
  assert.deepEqual(failedChecks("ほてりが原因です。", "ja"), ["prohibited_language"]);
});

test("French 'elle' for a feminine noun isn't treated as gendered", () => {
  assert.deepEqual(failedChecks("La fréquence a augmenté ; elle reste modérée.", "fr"), []);
});

test("failure details never quote the summary", () => {
  const secret = "She has a diagnosis of zebra.";
  const failures = checkOutput(
    { text: JSON.stringify(summary({ narrative: secret })), stopReason: "end_turn" },
    [FINDING],
    "en",
  );
  assert.ok(failures.length > 0);
  assert.ok(failures.every((failure) => !failure.detail.includes("zebra")));
});

test("the three languages are told apart", () => {
  const samples: Record<Locale, string> = {
    en: "Hot flashes were recorded on three of the days.",
    fr: "Les bouffées de chaleur ont été notées sur trois jours.",
    ja: "ほてりが3日記録されました。",
  };
  for (const [written, text] of Object.entries(samples)) {
    for (const locale of ["en", "fr", "ja"] as const) {
      assert.equal(matchesLanguage(text, locale), written === locale, `${written} as ${locale}`);
    }
  }
});
