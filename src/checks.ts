import { z } from "zod";
import type { Finding, Locale } from "./facts.ts";

export interface ModelOutput {
  text: string;
  stopReason: "end_turn" | "max_tokens";
}

const summarySchema = z.strictObject({
  narrative: z.string().min(1),
  /** Questions to raise at the appointment, each citing its findings. */
  topics: z.array(z.strictObject({ text: z.string().min(1), findingIds: z.array(z.string()) })),
  /** The findings the model says it used, copied back from its input. */
  findings: z.array(
    z.strictObject({ id: z.string(), type: z.string(), symptoms: z.array(z.string()) }),
  ),
});

export type Summary = z.infer<typeof summarySchema>;

export const CHECK_NAMES = [
  "truncation",
  "schema",
  "citations",
  "prohibited_language",
  "language",
  "neutral_wording",
  "length",
] as const;
export type CheckName = (typeof CHECK_NAMES)[number];

/** `detail` never quotes the summary: it may end up in logs. */
export interface Failure {
  check: CheckName;
  detail: string;
}

/**
 * Example rules, not a complete safety list. They match on wording alone,
 * so "this is not a diagnosis" is flagged too. For health text, a false
 * alarm costs less than a miss.
 */
const PROHIBITED: Record<Locale, RegExp[]> = {
  en: [
    /\bdiagnos(is|es|ed|tic)\b/i,
    /\b(caused by|because of|due to)\b/i,
    /\byou should (take|stop)\b/i,
  ],
  fr: [
    /diagnosti(c|qu)/i,
    /\b(causée?s? par|à cause d|d[ûu]e?s? à)/i,
    /\bvous devriez (prendre|arrêter)\b/i,
  ],
  ja: [/診断/, /が原因/, /服用(して|を(開始|中止))/],
};

/**
 * Wording that assumes the person's gender. French "elle" is left out on
 * purpose: it often refers to a feminine noun, such as "la fréquence".
 */
const GENDERED: Record<Locale, RegExp> = {
  en: /\b(she|hers?|herself|he|him|his|himself|the (wo)?man)\b/i,
  fr: /\b(la patiente|le patient|cette femme|cet homme)\b/i,
  ja: /彼女|彼[はのが]/,
};

/** Japanese carries more meaning per character, so its limits are lower. */
const MAX_LENGTH: Record<Locale, { narrative: number; topic: number }> = {
  en: { narrative: 1600, topic: 260 },
  fr: { narrative: 1700, topic: 280 },
  ja: { narrative: 800, topic: 130 },
};

const EN_WORDS = /\b(the|and|was|were|with|this|of|to|is|in|on)\b/gi;
const FR_WORDS = /\b(le|la|les|des|du|est|une|avec|et|sur|ces)\b/gi;

const count = (text: string, pattern: RegExp) => text.match(pattern)?.length ?? 0;

/** A heuristic: script for Japanese, common words for English and French. */
export function matchesLanguage(text: string, locale: Locale): boolean {
  const letters = count(text, /\p{L}/gu);
  if (letters === 0) return true;
  const japanese = count(text, /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/gu);
  if (locale === "ja") return japanese / letters >= 0.5;
  if (japanese > 0) return false;
  const english = count(text, EN_WORDS);
  const french = count(text, FR_WORDS);
  return locale === "en" ? english >= french : french >= english;
}

/**
 * Checks that each finding the model returned is one it was given, and
 * that each topic cites a returned finding. On success it hands back the
 * original findings, never the model's copies, so later code can't show
 * altered text by accident.
 */
export function resolveCitations(
  supplied: Finding[],
  summary: Summary,
): { ok: true; findings: Finding[] } | { ok: false; reason: string } {
  const suppliedById = new Map(supplied.map((finding) => [finding.id, finding]));
  const resolved = new Map<string, Finding>();

  for (const returned of summary.findings) {
    const original = suppliedById.get(returned.id);
    if (!original) return { ok: false, reason: "finding was never supplied" };
    if (resolved.has(returned.id)) return { ok: false, reason: "finding returned twice" };
    const unchanged =
      returned.type === original.type &&
      returned.symptoms.length === original.symptoms.length &&
      original.symptoms.every((symptom, i) => symptom === returned.symptoms[i]);
    if (!unchanged) return { ok: false, reason: "finding was altered" };
    resolved.set(returned.id, original);
  }

  const citesMissing = summary.topics.some((t) => t.findingIds.some((id) => !resolved.has(id)));
  if (citesMissing) return { ok: false, reason: "topic cites a finding that was not returned" };

  return { ok: true, findings: [...resolved.values()] };
}

function parse(text: string): Summary | null {
  try {
    return summarySchema.safeParse(JSON.parse(text)).data ?? null;
  } catch {
    return null;
  }
}

/** Runs every check that can run. An empty list means the output passed. */
export function checkOutput(output: ModelOutput, supplied: Finding[], locale: Locale): Failure[] {
  const failures: Failure[] = [];
  const fail = (check: CheckName, detail: string) => failures.push({ check, detail });

  if (output.stopReason === "max_tokens") fail("truncation", "stopped at the token limit");

  const summary = parse(output.text);
  if (!summary) {
    fail("schema", "not valid JSON in the expected shape");
    return failures; // The other checks need parsed content.
  }

  const citations = resolveCitations(supplied, summary);
  if (!citations.ok) fail("citations", citations.reason);

  const pieces = [summary.narrative, ...summary.topics.map((topic) => topic.text)];
  const failing = (test: (text: string) => boolean) => pieces.filter(test).length;

  const prohibited = failing((text) => PROHIBITED[locale].some((rule) => rule.test(text)));
  if (prohibited) fail("prohibited_language", `${prohibited} passage(s)`);

  const wrongLanguage = failing((text) => !matchesLanguage(text, locale));
  if (wrongLanguage) fail("language", `${wrongLanguage} passage(s) not in ${locale}`);

  const gendered = failing((text) => GENDERED[locale].test(text));
  if (gendered) fail("neutral_wording", `${gendered} passage(s)`);

  const limit = MAX_LENGTH[locale];
  const longTopics = summary.topics.filter((topic) => topic.text.length > limit.topic).length;
  if (summary.narrative.length > limit.narrative || longTopics) {
    fail("length", `narrative ${summary.narrative.length} chars, ${longTopics} long topic(s)`);
  }

  return failures;
}
