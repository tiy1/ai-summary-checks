import { checkOutput, type CheckName, type Failure } from "./checks.ts";
import { findFacts } from "./facts.ts";
import { RECORDS } from "./records.ts";
import { syntheticOutput, VARIANTS, type Variant } from "./synthetic.ts";

export interface Result {
  recordId: string;
  variant: Variant;
  failures: Failure[];
  /** True only if exactly the intended checks failed: no misses, no extras. */
  asExpected: boolean;
}

export function evaluate(): Result[] {
  const results: Result[] = [];
  for (const record of RECORDS) {
    const findings = findFacts(record);
    for (const [name, expected] of Object.entries(VARIANTS)) {
      const variant = name as Variant;
      const output = syntheticOutput(variant, findings, record.locale);
      if (!output) continue;
      const failures = checkOutput(output, findings, record.locale);
      results.push({
        recordId: record.id,
        variant,
        failures,
        asExpected: sameChecks(expected, failures),
      });
    }
  }
  return results;
}

function sameChecks(expected: CheckName[], failures: Failure[]): boolean {
  return expected.length === failures.length && failures.every((f) => expected.includes(f.check));
}

/** One row per kind of response. */
export function renderTable(results: Result[]): string {
  const rows = Object.entries(VARIANTS).map(([variant, expected]) => {
    const own = results.filter((result) => result.variant === variant);
    const correct = own.filter((result) => result.asExpected).length;
    return `| ${variant} | ${expected.join(", ") || "none"} | ${correct}/${own.length} |`;
  });
  return ["| Response | Should fail | As expected |", "| --- | --- | --- |", ...rows].join("\n");
}
