# CLAUDE.md — working in pressroom

This repo turns short periodic member logs into monthly publication drafts
(newsletter, social post, brief) and branded social collateral. Three layers:
raw logs (never synthesized in place), an optional verified knowledge base,
and generated outputs (compilations + posters) that always regenerate from
source — never hand-patched. Two operating modes: LOCAL (zero-dependency
node server + git) and TEAM (Firebase Auth + Firestore + Hosting). The demo
org is "Orbital Collective", a fictional community lab.

## Session start

- `docs/data-model.md` is the single normative reference for the config
  schema, log file format, REST API, backend interface, and Firestore model.
  Read it before touching any of those.
- If `CHANGELOG.md` or `TODOS.md` exist, read their top entries first.
- The active org config is `pressroom.config.json` (git-ignored); the
  committed schema example is `pressroom.config.example.json`.

## Commands

```bash
node cli/serve.mjs                       # UI + REST API at http://localhost:8123
node cli/compile.mjs 2026-07             # assemble a month's compile-input.md (same as POST /api/compile)
node cli/compile.mjs 2026-07 --draft --provider ollama   # + AI-draft the outputs (keys from env vars)
node newsletter/build.mjs 2026-07        # newsletter.md + brand tokens -> email-safe newsletter.html (--force to rebuild, --sample for the fictional demo issue)
node collateral/extract.mjs https://your-org.example     # sample a website into collateral/brand/tokens.css
node cli/sync.mjs pull --project <id>    # TEAM mode: mirror Firestore logs into logs/ files
node cli/sync.mjs push --project <id> 2026-07   # TEAM mode: push a month's drafted outputs up
node collateral/build.mjs [campaign]     # standalone HTML (zero deps)
node collateral/export.mjs <campaign> [--scale 2] [--pdf]   # needs the optional playwright install
node docs/build-site.mjs                 # regenerate docs/demo/ (the GitHub Pages demo) from app + brand + starter + sample; commit the result
```

`npm run serve|compile|newsletter|extract|sync|build|export` alias the same
scripts.

## File ownership — what you edit, what you never touch

| Path | Rule |
| --- | --- |
| `logs/**` | Raw material, filed **as-is**. Fix typos only on the author's ask; never summarize or rewrite in place. `visibility: internal` content never leaves the repo. |
| `knowledge-base/**` | Edit freely with evidence. Flip `[NEEDS VERIFICATION]` → `[SOURCE OF TRUTH]` only when confirmed; bump `last-updated`; keep each fact in exactly ONE file (figure drift across files is the known failure mode). |
| `compilations/<month>/compile-input.md` | **GENERATED** — regenerate via the UI, `POST /api/compile`, or `cli/compile.mjs`; never edit. |
| `compilations/<month>/*.md` (outputs) | Draft per `prompts/compile-period.md`. Corrections go to logs/KB first, then re-draft. |
| `compilations/<month>/newsletter.html` | **GENERATED — git-ignored.** The email-safe branded render of `newsletter.md`. Rebuild via the app, `POST /api/newsletter`, or `node newsletter/build.mjs <month>`; never edit, never commit. |
| `newsletter/render.mjs`, `newsletter/build.mjs` | The newsletter engine. `render.mjs` is runtime-agnostic string building (no DOM, no `node:fs`, no `Date`) — it must keep running unchanged in node AND in the browser adapters. Contract: `docs/data-model.md` section 8. |
| `newsletter/sample.md` | The fictional Orbital Collective sample issue (`--sample`). Keep it fictional — no real claims, no real URLs. |
| `collateral/<campaign>/index.html` | The posters. Edit freely from the component vocabulary. |
| `collateral/brand/tokens.css` | The org skin. Resolve `TODO(spot-check)` with evidence (see `prompts/refine-skin.md`). |
| `collateral/shared/*` | The engine. Brand-neutral — zero colour/font/radius literals; extend only for a genuinely missing component. |
| `collateral/*/*-standalone.html`, `png/`, `*.pdf` | **GENERATED — never edit** (git-ignored). |
| `docs/index.html` | The GitHub Pages landing page. Self-contained (inline CSS, system fonts, no external assets); edit freely, but link only to files under `docs/` and to the GitHub repo — no fabricated URLs or claims. |
| `docs/build-site.mjs` | The Pages site builder: regenerates `docs/demo/` from `app/`, `newsletter/render.mjs`, the brand, the starter board, and the sample newsletter. |
| `docs/demo/**` | **GENERATED — but committed** (GitHub Pages serves `/docs` verbatim, no build step). Never edit by hand: edit the sources, re-run `node docs/build-site.mjs`, commit the result. |
| `pressroom.config.json`, `app/firebase-config.js`, `.firebaserc` | Local, git-ignored, per-org. Never commit; change the committed `*.example` files only when the schema itself changes. |
| `cli/*.mjs`, `app/**`, `collateral/{build,export,extract}.mjs` | Tooling. Don't modify while doing content work. |

## The tokens contract

`collateral/brand/tokens.css` must define **all** of:
`--color-background/surface/border/border-strong/text/text-muted/text-faint`,
`--color-primary(/-light/-tint)`, `--color-warning`, `--accent`,
`--accent-2/3/4`, `--dark-bg/text/muted/border`, `--font-display/body/mono`,
`--weight-display`, `--radius-sm/md/lg`, `--dot-radius`, `--stage-bg/fg`,
`--grid-line` — plus any `@font-face` blocks for self-hosted fonts. A missing
var breaks a component **silently** (transparent chip dot, invisible accent)
— walk the starter board after any skin change.

`--font-mono` is a **label face** (tracked uppercase), not necessarily a
monospace: if the brand has no mono, point it at the face the site uses for
small uppercase labels.

## Authoring rules

- **Component vocabulary first** — read `docs/components.md` before writing
  a poster. Four formats: default 4:5, `.sq` 1:1, `.story` 9:16, `.wide`
  16:9. Fixed px type scale — never add responsive units to posters; per-
  poster tuning via inline styles, never new px font sizes.
- **No invented numbers.** Facts come from logs, the knowledge base, or the
  user. Everything else is `<span class="tbd">TBD …</span>` in posters and
  `[TBD]` in markdown. Grep for `class="tbd"` before anything ships.
- **No emoji** (anywhere — code, docs, UI, posters), **no gradients on type,
  no decorative shadows**. Depth from borders and the dark register.
- **Dates**: ISO in frontmatter and data (`2026-07-16`), `DD-MMM-YYYY` in
  prose.
- **Filenames**: kebab-case, no spaces or parentheses, ever. (The one
  sanctioned capital is the `W` in ISO week periods, e.g.
  `2026-W29-jordan-lee.md`.)
- **Assets stay in-repo** (`collateral/brand/assets|fonts`), recompressed
  (~1600px, quality ~70); the build fails loudly on unresolved references.
- **Privacy**: `visibility: internal` logs are excluded from every output,
  and each exclusion is counted and noted in the month's `notes.md`.
- **Secrets**: AI keys live in browser localStorage or env vars
  (`ANTHROPIC_API_KEY` / `OPENAI_API_KEY` / `GEMINI_API_KEY`) — never in
  Firestore, never in git, never in config files.

## The visual spot-check loop

1. Open the campaign board (server or `file://`); walk every poster, click
   to 100%: headline collisions, scrim legibility, card overflow, the
   primary colour against the live org site side by side.
2. Check all four formats — `.wide` (1920px) wants fewer, bigger blocks.
3. `node collateral/build.mjs <campaign>`; open the standalone once to
   confirm fonts/images survived inlining.
4. Export PNGs only after the set is approved.

## Runbook — a new campaign

1. Collateral tab → "Create from starter" (or copy `collateral/starter/`).
2. Write posters from the vocabulary; facts from the KB/logs; `.tbd` the rest.
3. Spot-check loop → approver sign-off → export.

## Runbook — onboarding a new org

1. **Extract** — `node collateral/extract.mjs https://the-org.example`
   seeds `collateral/brand/tokens.css` and assets from the live site.
2. **Refine** — resolve every `TODO(spot-check)` with evidence per
   `prompts/refine-skin.md`; replace placeholder assets; walk the starter
   board and check all four formats.
3. **Configure** — copy `pressroom.config.example.json` →
   `pressroom.config.json`; set org name, tagline, website, cadence, and
   sections (defaults are fine for most orgs).
4. **Author** — members start filing logs; first compile at the end of the
   period; first campaign from the starter. TEAM mode when needed:
   `docs/firebase-setup.md`.
