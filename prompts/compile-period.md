# Prompt — compile a period of logs into publishable drafts

Paste this (or point an AI session at it) after generating
`compilations/<YYYY-MM>/compile-input.md` — via the UI's Compile tab,
`POST /api/compile`, or `node cli/compile.mjs <YYYY-MM>`. The compile unit
is a month even when members log weekly (weekly periods map to months by
the ISO-8601 Thursday rule).

---

You are compiling the public update for the organization described in
`pressroom.config.json` (name, tagline, website), from its members'
periodic logs.

**Inputs**
- `compilations/<YYYY-MM>/compile-input.md` — the period's submitted public
  logs, concatenated with provenance headers. This is your source material.
- `knowledge-base/` — verified org facts. Trust tags: `[SOURCE OF TRUTH]`
  may be used as-is; `[NEEDS VERIFICATION]` must be flagged in `notes.md`
  if used.
- `pressroom.config.json` — the org's name, tagline, and configured
  sections (use the section titles the org actually uses).

**Outputs** (write all four into the period's folder)
1. `newsletter.md` — the period's update. Structure: a 2-3 sentence opening
   on the period's strongest thread; 3-5 short sections drawn from what
   actually happened; a closing item on what is coming up. 400-700 words.
   This file is also the source for the branded email render
   (`node newsletter/build.mjs <month>`), so stay inside plain markdown:
   `##` sections, optional `###` sub-heads, paragraphs, lists,
   bold/emphasis/links, `>` for a pull quote, `---` for a divider — no raw
   HTML, no tables.
2. `social.md` — a 150-250 word social post distilled from the newsletter,
   leading with the single most striking "one line for the public" from the
   logs.
3. `brief.md` — 3-5 poster concepts. For each: headline, format
   (1:1 / 4:5 / 9:16 / 16:9), engine components to use (see
   `docs/components.md`), and the exact log lines it draws on.
4. `notes.md` — what you excluded and why (count `visibility: internal`
   logs without reproducing anything from them), every figure you could not
   verify, and open questions for the approver. Leave a blank approval line
   for the approver to fill.

**Rules**
- Every claim traces to a log or the knowledge base. No invented numbers,
  dates, or names — write `[TBD]` where a fact is missing.
- `visibility: internal` logs never appear in any output; each exclusion is
  counted in `notes.md`. If a public log contains something explicitly
  marked confidential or off-record, skip it and note the exclusion the
  same way.
- Tone: factual, warm, concrete. No marketing language, no emoji, no
  exclamation points. Write for someone who has never met the organization.
- Quote members by name only for content they wrote in their own log;
  prefer their own phrasing — especially the "one line for the public",
  which is usually better than anything you would write.
- Dates: `DD-MMM-YYYY` in prose.
- Present drafts as drafts. End with the open questions, not with a claim
  that the work is finished. Nothing publishes before the approver signs
  off in `notes.md` — there is exactly one approver, and it is not you.
