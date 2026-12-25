import { evaluate, renderTable } from "./evaluate.ts";

const results = evaluate();
console.log(renderTable(results));

const unexpected = results.filter((result) => !result.asExpected);
for (const { recordId, variant, failures } of unexpected) {
  const failed = failures.map((f) => f.check).join(", ") || "nothing";
  console.error(`Unexpected: ${recordId}/${variant} failed ${failed}`);
}
process.exitCode = unexpected.length > 0 ? 1 : 0;
