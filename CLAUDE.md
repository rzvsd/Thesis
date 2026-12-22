# Thesis

Before you change anything, read `docs/rebuild/AGENTS.md`. Its rules always apply.

## How to work with the owner (2026-12-22)
`docs/rebuild/AGENTS.md` wins where the two differ.

- Reply in English.
- Be honest when an idea is bad. Say why, and offer a better one.
- Checking: for a small change, do one quick check. For normal work, test what changed, then run the full test
  suite once. For money, data, servers or releases, check as much as needed.
- Merging: commit, push and merge into `rebuild` yourself when the checks pass. A merge into `rebuild`
  can go live, so check it well. Never merge into `main`. Workflow files still need the owner's review.
- If something is unclear, pick the option that is easy to undo, say so, and continue. Stop and ask only before
  something that is hard to undo.
- Models: Opus 5.6 at medium effort, for the orchestrator and the workers.

### How to write to the owner
The owner works long hours on many projects. Write so that a tired person who knows nothing about the topic can
follow it easily.
- Start with the project name and what happened, in one or two sentences.
- Use everyday words. If a technical word is needed, explain it right there.
- Give a real example for anything that is not obvious.
- Say only what is needed now. Offer the details, don't add them.
- End with what the owner needs to do, or say "Nothing needed from you".
