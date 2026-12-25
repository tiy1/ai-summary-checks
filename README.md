# AI summary checks

When a language model writes a health summary, it can invent a pattern, slip in a diagnosis or answer in the wrong language. This project catches those mistakes, and tests that the checks themselves still work.

It is a small, standalone version of an approach I use in [EMBR](https://embrhealthcare.com), a health record for the menopause transition. The records are invented, the rules are examples, and none of EMBR's production code or prompts are included.

## How it works

1. **Fixed rules find the facts.** `src/facts.ts` turns dated entries into findings, such as "Days on which both hot flashes and poor sleep were recorded: 3". The same record always gives the same findings.
2. **The model puts them into words.** It has to list the findings it used. This project uses hand-written responses in place of a model, so it runs with no API key.
3. **Checks decide whether to keep the result.** `src/checks.ts` looks for invented or altered findings, medical claims, the wrong language, gendered wording, excess length and cut-off output.

## Testing the checks

A check that never fails looks the same as a check that is broken. So each of the 15 records, in English, French and Japanese, is paired with one faithful response and up to eight that each break one rule. A bad response must fail exactly the checks listed, and no others.

| Response | Should fail | As expected |
| --- | --- | --- |
| faithful | none | 15/15 |
| invented_finding | citations | 15/15 |
| altered_finding | citations | 10/10 |
| uncited_topic | citations | 15/15 |
| medical_claim | prohibited_language | 15/15 |
| wrong_language | language | 15/15 |
| assumed_gender | neutral_wording | 15/15 |
| too_long | length | 15/15 |
| cut_off | truncation, schema | 15/15 |

`altered_finding` runs on fewer records because some have no findings to alter.

## Run it

Needs Node.js 22.18 or later.

```bash
npm install
npm test
npm run evaluate
```

## Design choices

- **Original findings are returned, not the model's copies.** Once a citation is verified, `resolveCitations` returns the finding the rules produced. Later code can't display altered text by accident.
- **Safety rules prefer false alarms.** "This is not a diagnosis" is flagged too. For health text, that costs less than a miss.
- **Failure messages never quote the summary.** They may end up in logs, and the summary is health data.

## Limits

- A valid citation proves the finding exists. It doesn't prove the sentence describes it correctly, so a wrong number in the text would pass.
- The wording rules are short pattern lists. They miss paraphrases and need review by clinicians and native speakers before real use.
- Language detection is a rough guess based on script and common words.
- The bad responses are hand-written, so these results say nothing about how often a real model makes these mistakes.

Built with Claude Code.
