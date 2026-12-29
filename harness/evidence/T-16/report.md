## Try 1

An AI reads one-time events and the business from the yearly report (DECISIONS D39). Runs of `rebuild-engine-exam`.

| Check | Saw | Result |
|---|---|---|
| Coca-Cola's two payments without a rule for Coca-Cola (runs 52542311661, 52548224746, 52556938420) | $6.0 billion to the IRS in 2024 and $6.1 billion for fairlife in 2025 found in each of them | pass |
| The exam, 60 companies (run 52556938420) | 53 of 66 events found as written in the answers, 10 more in parts or under another amount, 3 not found | see below |
| Every sentence and amount stands in the report | checked by code, not by the AI; the 184 other finds of run 52542311661 read one by one: none invented | pass |
| Reports that are hard to read: Cal-Maine (laid out like a PDF), Bridgford (lines cut in the source), AT&T (amounts without "million") | all three read | pass |
| Price | $0.387 for 60 reports, 0.65 US cents each; a Deep Dive reads up to three: about 2 cents | measured per report |
| The runner's step: AI silent, answer refused, no document, no years, switched off | no reading, the Deep Dive goes on | pass |

- **Not found:** Amazon's $15.2 billion on paper (only its Anthropic part of 7.2), Duke's loss of 2023 on a sold business,
  Tesla's tax allowance of 2023. Found in parts: Dow, Ford, Freeport, Kraft Heinz, Realty Income, Pfizer, Shopify, AT&T.
- The model does not answer the same way twice: Amazon's event was found in one run and not in the next. So a Deep Dive may
  say "the report names this", never "there was nothing else".
- Not measured yet: older reports (three and six years back) and a whole Deep Dive with the reader on. That is part of T-17.
- AI spent on building and testing so far: $1.42 of $10.
