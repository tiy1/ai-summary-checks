/**
 * Turns a dated symptom record into findings, using fixed rules only.
 * The model never sees the raw entries. It gets these findings and may
 * put them into words, so every claim can be traced back to one.
 */
export type Locale = "en" | "fr" | "ja";

export type Symptom = "HOT_FLASH" | "SLEEP" | "BRAIN_FOG" | "JOINT_PAIN" | "FATIGUE";

/** Days of the month on which each symptom was logged. */
export type LoggedDays = Partial<Record<Symptom, number[]>>;

export interface SymptomRecord {
  id: string;
  scenario: string;
  locale: Locale;
  current: LoggedDays;
  previous: LoggedDays;
}

export interface Finding {
  id: string;
  type: "frequency_change" | "co_occurrence";
  symptoms: Symptom[];
  /** Template text, so the wording is as predictable as the numbers. */
  observation: string;
}

/** Fewer shared days than this is treated as coincidence. */
export const MIN_SHARED_DAYS = 3;

const LABELS: Record<Locale, Record<Symptom, string>> = {
  en: {
    HOT_FLASH: "hot flashes",
    SLEEP: "poor sleep",
    BRAIN_FOG: "brain fog",
    JOINT_PAIN: "joint pain",
    FATIGUE: "fatigue",
  },
  fr: {
    HOT_FLASH: "bouffées de chaleur",
    SLEEP: "mauvais sommeil",
    BRAIN_FOG: "brouillard mental",
    JOINT_PAIN: "douleurs articulaires",
    FATIGUE: "fatigue",
  },
  ja: {
    HOT_FLASH: "ほてり",
    SLEEP: "睡眠の不調",
    BRAIN_FOG: "頭のもや",
    JOINT_PAIN: "関節痛",
    FATIGUE: "疲労",
  },
};

const TEMPLATES: Record<
  Locale,
  {
    change: (symptom: string, now: number, before: number) => string;
    shared: (a: string, b: string, days: number) => string;
  }
> = {
  en: {
    change: (s, now, before) =>
      `Days with ${s} in this period: ${now}. Days in the previous period: ${before}.`,
    shared: (a, b, days) => `Days on which both ${a} and ${b} were recorded: ${days}.`,
  },
  fr: {
    change: (s, now, before) =>
      `Jours avec « ${s} » sur la période : ${now}. Sur la période précédente : ${before}.`,
    shared: (a, b, days) => `Jours avec à la fois « ${a} » et « ${b} » : ${days}.`,
  },
  ja: {
    change: (s, now, before) => `${s}の記録は今期${now}日、前期${before}日でした。`,
    shared: (a, b, days) => `${a}と${b}が同じ日に記録されたのは${days}日でした。`,
  },
};

function uniqueDays(logged: LoggedDays, symptom: Symptom): Set<number> {
  return new Set(logged[symptom] ?? []);
}

/** The same record always gives the same findings, in the same order. */
export function findFacts(record: SymptomRecord): Finding[] {
  const { current, previous, locale } = record;
  const labels = LABELS[locale];
  const templates = TEMPLATES[locale];
  // Sorted, so the order entries were saved in never changes the result.
  const symptoms = [
    ...new Set([...Object.keys(current), ...Object.keys(previous)] as Symptom[]),
  ].sort();
  const findings: Finding[] = [];

  for (const symptom of symptoms) {
    const now = uniqueDays(current, symptom).size;
    const before = uniqueDays(previous, symptom).size;
    // With nothing in the previous period there is nothing to compare.
    if (before === 0 || now === before) continue;
    findings.push({
      id: `frequency_change:${symptom}`,
      type: "frequency_change",
      symptoms: [symptom],
      observation: templates.change(labels[symptom], now, before),
    });
  }

  for (const [i, a] of symptoms.entries()) {
    for (const b of symptoms.slice(i + 1)) {
      const shared = uniqueDays(current, a).intersection(uniqueDays(current, b)).size;
      if (shared < MIN_SHARED_DAYS) continue;
      findings.push({
        id: `co_occurrence:${a}+${b}`,
        type: "co_occurrence",
        symptoms: [a, b],
        observation: templates.shared(labels[a], labels[b], shared),
      });
    }
  }

  return findings;
}
