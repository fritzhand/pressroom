# logs/ — periodic member logs

Raw material, filed **as-is** — no analysis or summarization is applied to
files in this folder. The compile step (see `compilations/README.md`) reads
them; corrections happen here first, then compilations regenerate. Fix a
typo only when the author asks; never rewrite someone's log in place.

## Filing conventions

- One file per person per period: `logs/<year>/<period>-<author-slug>.md`
  — e.g. `logs/2026/2026-W29-priya-raman.md` (weekly cadence) or
  `logs/2026/2026-07-priya-raman.md` (monthly cadence).
- Weekly periods are ISO weeks (`2026-W29`); monthly periods are months
  (`2026-07`). The cadence is set in `pressroom.config.json`.
- Kebab-case, no spaces or parentheses in filenames — ever.
- Start from [TEMPLATE.md](TEMPLATE.md) (the UI's **Log** tab does this for
  you), with one `## Section` block per non-empty section from your org's
  configured sections.
- YAML frontmatter is machine-parsed by the compile step — keep the keys:
  `author`, `role`, `period`, `date`, `status`, `visibility`.
- `status: draft` means the author is still writing; `submitted` means it
  is ready to compile. Drafts are still included in compiles but flagged.
- Dates: ISO (`2026-07-16`) in frontmatter, `DD-MMM-YYYY` in prose.

## Privacy

`visibility: internal` keeps a log out of every compilation and collateral
output — the compile step counts each exclusion but never quotes the
content. Personal or sensitive content in a `public` log should be marked
`[CONFIDENTIAL]` inline — the compile prompt excludes it and documents the
exclusion in the month's `notes.md`. When in doubt, mark it.
