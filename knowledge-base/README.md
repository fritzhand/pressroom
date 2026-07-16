# knowledge-base/ — verified org facts

The layer between raw logs and published outputs: names, dates, program
descriptions, headline figures — anything an output states as fact more
than once. Drafts cite the knowledge base; the knowledge base cites its
evidence (a log, a document, the org lead).

## Rules

1. **One fact, one file.** Each fact lives in exactly ONE file. The known
   failure mode is figure drift: the same number stated in two files,
   updated in one, and published from the other. If a fact is needed
   elsewhere, link to the file that owns it — never restate it.
2. **Trust tags.** Every fact is tagged:
   - `[SOURCE OF TRUTH]` — confirmed against evidence; outputs may use it
     as-is.
   - `[NEEDS VERIFICATION]` — recorded but unconfirmed; if a draft uses
     it, flag it in the month's `notes.md`.
   Flip `[NEEDS VERIFICATION]` to `[SOURCE OF TRUTH]` only when you have
   confirmed the fact against evidence, and say what the evidence was.
3. **Bump `last-updated`.** Every file carries a `last-updated` date in
   its frontmatter (ISO, e.g. `2026-07-16`); bump it with every edit so
   stale facts are visible.
4. **Edit freely — with evidence.** Unlike `logs/` (filed as-is), this
   folder is meant to be maintained. But every change needs a source; a
   knowledge base entry without evidence is just a rumor with frontmatter.

## Suggested layout

Group files by topic (`org/`, `people/`, `programs/`, `figures/` — whatever
fits), kebab-case filenames, one topic per file, small files over big ones.
