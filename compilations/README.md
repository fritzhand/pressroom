# compilations/ — compiled publication drafts

One folder per month: `compilations/<YYYY-MM>/`. The **Compile** tab of the
UI (`POST /api/compile`) or `node cli/compile.mjs <month>` assembles that
month's public logs into `compile-input.md`; an AI session (or
`cli/compile.mjs --draft`) then drafts the outputs following
[prompts/compile-period.md](../prompts/compile-period.md). On a weekly
cadence, weeks map to months by the ISO-8601 rule: a week belongs to the
month of its Thursday.

## Per-month contents

| File | What it is |
| --- | --- |
| `compile-input.md` | GENERATED — every public log for the month, concatenated with per-file source headers. Regenerate any time; **never edit**. |
| `newsletter.md` | The periodic update (email / long-form newsletter draft). |
| `social.md` | A short social post draft distilled from the newsletter. |
| `brief.md` | Poster concepts for the collateral maker, each mapped to a format and a component recipe. |
| `notes.md` | Compile notes: what was excluded and why, unverified figures, open questions for the approver, and the approval record. |

## Rules

1. **Logs are the source of truth.** Every claim in an output traces to a
   log (or the knowledge base). Corrections go into the log/KB first, then
   the compilation is regenerated — two conflicting versions must never
   exist. Never hand-patch a generated file.
2. **No invented numbers.** Anything not in a log or the KB is `[TBD]` in
   drafts and `<span class="tbd">` in collateral.
3. **Privacy filter.** `visibility: internal` logs and `[CONFIDENTIAL]`
   sections never enter outputs; exclusions are noted in `notes.md`.
4. **One approver.** Nothing publishes before the org lead (or a named
   delegate) signs off. Record approval in `notes.md` — and in TEAM mode
   the dashboard's approve action sets `status: approved` on the
   `compilations/{month}` document.
