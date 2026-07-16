# newsletter/ — email-safe newsletter rendering

Turns a month's drafted `compilations/<YYYY-MM>/newsletter.md` into a single
email-safe HTML file, skinned from the same `collateral/brand/tokens.css`
the posters use. One renderer, three callers: the CLI here, the local API
(`POST /api/newsletter` in `cli/serve.mjs`), and the browser backends
(firebase and demo render client-side by importing `render.mjs` directly).

| File | What |
| --- | --- |
| `render.mjs` | The renderer. Runtime-agnostic ESM — string building only, no DOM, no fs, no `node:` imports; imports cleanly in node and the browser. |
| `build.mjs` | Node CLI wrapper: month build and `--sample`. Also exports the build logic for `cli/serve.mjs` and `docs/build-site.mjs` to import. |
| `sample.md` | A complete fictional Orbital Collective issue exercising every supported markdown feature. All names, dates, and figures in it are invented for demonstration. |
| `compilations/<m>/newsletter.html` | **GENERATED — never edit** (written by the build, see below). |

## The render API

```js
import { render } from './render.mjs';

const html = await render({
  markdown,          // the newsletter.md text (string, required)
  tokensCss,         // the collateral/brand/tokens.css text (string)
  org,               // { name, tagline, website } — the config org shape
  month,             // "YYYY-MM" — rendered as "June 2026" in the masthead
  issueLabel,        // optional label, e.g. "Issue 4" — joins the month line
});                  // -> complete html document as a string
```

Deterministic: no `Date` calls — everything comes from the inputs, so the
same inputs always produce the same bytes.

Output structure: a masthead (org name, tagline, issue/month line), the
markdown body as sections, and a footer (org website link, a
"Compiled from N happenings." line, and an approval credit when the
markdown's header comment provides them — see the meta convention below).

### The markdown subset

The parser lives inside `render.mjs`, small and dependency-free:

| Markdown | Renders as |
| --- | --- |
| `# Title` | the issue headline under the masthead |
| `## Section` | section header with a rule |
| `### Sub` | small tracked-uppercase sub-label (the `--font-mono` label face) |
| paragraphs, `**strong**`, `*em*`, `[text](url)` | body text; links only for `http(s)`, `mailto:`, `#`, and `/` targets |
| `- item` / `1. item` | unordered / ordered lists |
| `> quote` (a `> — Name` line becomes the attribution) | pull-quote block on the surface color with a primary rule |
| `---` on its own line | divider |
| `[TBD ...]` | stays loud — amber marker in the warning color |

A leading YAML frontmatter block is stripped. HTML comments are stripped
after meta harvesting. Anything fancier (tables, images, nested lists, code)
is out of scope on purpose: newsletters are prose, and every extra construct
is another way to break an email client.

### The meta header comment

`newsletter.md` may open with an HTML comment carrying provenance, one key
per line:

```markdown
<!-- pressroom-meta
     compiled-from: 7
     approved-by: Priya Raman, 03-Jul-2026 -->
```

`compiled-from: N` produces the footer line "Compiled from N happenings.";
`approved-by: ...` produces "Approved by ...". Both are optional; absent
keys simply omit their footer line.

## Why the output looks the way it does (email safety)

Email clients are the most hostile rendering targets in common use, and the
constraints below are each a response to a specific failure:

- **Token values are resolved and inlined.** Email clients do not support
  CSS custom properties, so `var(--color-primary)` would silently render as
  nothing. `render.mjs` parses the token *values* out of the `tokensCss`
  text (following `var()` references) and writes literal colors and font
  stacks into every `style` attribute.
- **Inline styles only, no `<style>` block.** Gmail clips or strips style
  blocks in enough contexts that nothing structural may depend on one.
- **Table-based single column, max-width 640px.** Outlook desktop renders
  with the Word engine: no flexbox, no grid, no `position`, unreliable
  `max-width`. The column is a `width="640"` table (the attribute is what
  Outlook honors) with `width:100%;max-width:640px` for everyone else.
- **rgba is composited to solid hex.** The Word engine ignores `rgba()`
  entirely, so translucent token values (borders, muted text) are pre-baked
  over the page background into flat hex.
- **No external references.** No `<link>`, no remote images, no webfont
  loading; the only URLs in the output are explicit anchors from the
  markdown and the org website in the footer. `@font-face` never reaches an
  email client, so brand font stacks are guaranteed a generic fallback —
  a custom display face degrades to Georgia/serif, not to a blank.
- **Dark on light, always.** Dark-mode email transforms are client-specific
  and destructive; a light page with dark ink survives them best.

## Regenerate, never hand-patch

`compilations/<m>/newsletter.html` is **GENERATED** (it says so in its
header comment). If something in it is wrong, the fix goes upstream:
correct the logs or knowledge base, re-draft `newsletter.md` per
`prompts/compile-period.md`, then rebuild:

```bash
node newsletter/build.mjs 2026-07            # refuses if newsletter.html exists
node newsletter/build.mjs 2026-07 --force    # overwrite — safe, it is generated
node newsletter/build.mjs --sample           # fictional demo issue to stdout
node newsletter/build.mjs --sample --out /tmp/sample.html
```

Editing the HTML directly creates two conflicting versions of the truth, and
the next rebuild silently destroys the edit — the exact failure mode this
repo exists to prevent.

## For tooling authors

`build.mjs` is importable without side effects (the CLI runs only when the
file is executed directly):

- `buildNewsletterFile(root, month, { force })` -> `{ path, bytes }` on
  success, `{ exists: true, path }` when refusing to overwrite without
  `force`. `POST /api/newsletter` reuses this with `force: true` — the file
  is generated, so regenerating is always safe.
- `renderSampleNewsletter(root)` -> the sample issue as an html string
  (used by `docs/build-site.mjs` for the Pages demo).
