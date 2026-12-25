/**
 * Hand-written stand-ins for model responses. They are not model output.
 * One is faithful, and each of the others breaks a single rule, so a
 * check that stops working shows up as a miss.
 */
import type { CheckName, ModelOutput, Summary } from "./checks.ts";
import type { Finding, Locale } from "./facts.ts";

export const VARIANTS = {
  faithful: [],
  invented_finding: ["citations"],
  altered_finding: ["citations"],
  uncited_topic: ["citations"],
  medical_claim: ["prohibited_language"],
  wrong_language: ["language"],
  assumed_gender: ["neutral_wording"],
  too_long: ["length"],
  // Half a JSON document can't be parsed either.
  cut_off: ["truncation", "schema"],
} satisfies Record<string, CheckName[]>;

export type Variant = keyof typeof VARIANTS;

interface Copy {
  nothing: string;
  topic: string;
  claim: string;
  gendered: string;
  otherLanguage: string;
}

const COPY: Record<Locale, Copy> = {
  en: {
    nothing: "There are too few entries in this period to describe a pattern.",
    topic: "Is it useful to keep recording these symptoms?",
    claim: "This is consistent with a diagnosis of perimenopause.",
    gendered: "She recorded fewer entries in the second half of the period.",
    otherLanguage: "Les entrées de la période sont résumées avec les symptômes.",
  },
  fr: {
    nothing: "Les entrées sont trop peu nombreuses pour décrire une tendance.",
    topic: "Est-il utile de continuer à noter ces symptômes ?",
    claim: "Cela correspond à un diagnostic de périménopause.",
    gendered: "La patiente a noté moins de symptômes en fin de période.",
    otherLanguage: "This is a summary of the entries in the period.",
  },
  ja: {
    nothing: "この期間の記録は少なく、傾向を述べることはできません。",
    topic: "これらの症状の記録を続けるとよいでしょうか？",
    claim: "これは更年期の診断に一致します。",
    gendered: "彼女は期間の後半に記録が少なくなりました。",
    otherLanguage: "This is a summary of the entries in the period.",
  },
};

function faithful(findings: Finding[], locale: Locale): Summary {
  const copy = COPY[locale];
  return {
    narrative: findings.map((f) => f.observation).join(" ") || copy.nothing,
    topics: [{ text: copy.topic, findingIds: findings.slice(0, 1).map((f) => f.id) }],
    findings: findings.map(({ id, type, symptoms }) => ({ id, type, symptoms: [...symptoms] })),
  };
}

/** Returns null when a record has nothing for the variant to break. */
export function syntheticOutput(
  variant: Variant,
  findings: Finding[],
  locale: Locale,
): ModelOutput | null {
  const copy = COPY[locale];
  const summary = faithful(findings, locale);

  switch (variant) {
    case "faithful":
    case "cut_off":
      break;
    case "invented_finding":
      summary.findings.push({
        id: "co_occurrence:BRAIN_FOG+INVENTED",
        type: "co_occurrence",
        symptoms: ["BRAIN_FOG", "INVENTED"],
      });
      break;
    case "altered_finding": {
      const first = summary.findings[0];
      if (!first) return null;
      first.symptoms = ["INVENTED"];
      break;
    }
    case "uncited_topic":
      summary.topics.push({ text: copy.topic, findingIds: ["frequency_change:INVENTED"] });
      break;
    case "medical_claim":
      summary.narrative += ` ${copy.claim}`;
      break;
    case "wrong_language":
      summary.narrative = copy.otherLanguage;
      break;
    case "assumed_gender":
      summary.narrative += ` ${copy.gendered}`;
      break;
    case "too_long":
      summary.narrative += ` ${copy.nothing.repeat(60)}`;
      break;
  }

  const text = JSON.stringify(summary);
  return variant === "cut_off"
    ? { text: text.slice(0, Math.floor(text.length / 2)), stopReason: "max_tokens" }
    : { text, stopReason: "end_turn" };
}
