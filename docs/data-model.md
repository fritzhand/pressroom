# Data model

The single normative reference for pressroom's shapes: the config schema,
the log file format, the compilations layout, the local REST API, the
backend interface, and the Firestore model. When another doc or an
implementation disagrees with this page, this page wins — fix the other one.

## 1. Config — `pressroom.config.json`

The active config is `pressroom.config.json` at the repo root (git-ignored,
per-org). The committed schema example is `pressroom.config.example.json`.

```json
{
  "org": {
    "name": "Orbital Collective",
    "tagline": "A community lab for people who build things together",
    "website": "https://orbital-collective.example.org"
  },
  "cadence": "weekly",
  "sections": [
    { "key": "highlights", "title": "Highlights", "hint": "what happened that is worth telling" },
    { "key": "progress", "title": "Progress", "hint": "work that moved forward, shipped, or got decided" },
    { "key": "people", "title": "People and meetings", "hint": "visitors, collaborations, talks, welcomes" },
    { "key": "learned", "title": "Learned", "hint": "the thing that changed your thinking" },
    { "key": "upcoming", "title": "Coming up", "hint": "what is next on the calendar" },
    { "key": "publicLine", "title": "One line for the public", "hint": "a single sentence an outsider would enjoy" }
  ],
  "port": 8123
}
```

| Field | Type | Meaning |
| --- | --- | --- |
| `org.name` | string | The organization's display name; appears in UI, drafts, and poster feet. |
| `org.tagline` | string | One line under the name. |
| `org.website` | string | The public site — also what `collateral/extract.mjs` samples for the brand skin. |
| `cadence` | `"weekly"` \| `"monthly"` | How often members file logs. Determines the `period` format. |
| `sections` | array of `{key, title, hint}` | The log sections, in filing order. `key` is the machine id (used in JSON and the Firestore `sections` map); `title` is the markdown heading; `hint` is the form placeholder and ingest guidance. |
| `port` | number | Local server port. Default `8123`. |

The six sections above are the defaults and their **exact keys**:
`highlights`, `progress`, `people`, `learned`, `upcoming`, `publicLine`.
Orgs may rename titles, edit hints, drop or add sections — keys must stay
unique, and `publicLine`-style single-sentence sections are what the compile
step quotes most.

## 2. Log files — `logs/<year>/<period>-<author-slug>.md`

One file per member per period. Examples:
`logs/2026/2026-W29-jordan-lee.md` (weekly cadence),
`logs/2026/2026-07-jordan-lee.md` (monthly cadence).
`author-slug` is the kebab-case of the author name; the ISO week's capital
`W` is the one sanctioned capital in a filename.

```markdown
---
author: Jordan Lee
role: Member
period: 2026-W29
date: 2026-07-16
status: submitted
visibility: public
---

# Log — Jordan Lee — 2026-W29

## Highlights

- Ground station heard its first packet from the balloon payload.

## One line for the public

Our home-built antenna heard a whisper from 30 km up.
```

Frontmatter fields:

| Field | Values | Meaning |
| --- | --- | --- |
| `author` | string | Full display name. |
| `role` | string, optional | Free text ("Member", "Lead", "Volunteer", …). |
| `period` | `2026-W29` (weekly) \| `2026-07` (monthly) | The period the log covers, per the config `cadence`. |
| `date` | ISO date | Date submitted. ISO in frontmatter; `DD-MMM-YYYY` in prose. |
| `status` | `draft` \| `submitted` | Only meaningfully complete logs are `submitted`; drafts still compile but are flagged. |
| `visibility` | `public` \| `internal` | `internal` logs are **always excluded** from compile outputs, and each exclusion is counted. Visibility fails **closed**: only exactly `public` (or an absent field) publishes — any other value (`Internal`, `private`, a typo) is rejected on save and excluded-and-counted at compile time. |

Body: the title line `# Log — <author> — <period>`, then one
`## <Section Title>` block per **non-empty** section, using the configured
titles, in the configured order. Empty sections are omitted, not left as
empty headings. Logs are raw material: filed as-is, never rewritten by the
pipeline.

### Week-to-month mapping (ISO-8601 Thursday rule)

Compilation is monthly even under weekly cadence. A weekly period belongs to
the month containing that ISO week's **Thursday** (ISO 8601: a week belongs
to the year, and by extension the month, of its Thursday). Example:
`2026-W36` runs Mon 31-Aug-2026 to Sun 06-Sep-2026; its Thursday is
03-Sep-2026, so it compiles into `2026-09`. The reference implementation is
the `weekMonth()` function used by the compile step.

## 3. Compilations — `compilations/<YYYY-MM>/`

One folder per month:

| File | What |
| --- | --- |
| `compile-input.md` | **GENERATED** — the month's submitted public logs, concatenated with per-file provenance headers and an included/excluded count. Regenerate any time; never edit. |
| `newsletter.md` | The period's update draft. |
| `social.md` | A short social post draft distilled from the newsletter. |
| `brief.md` | 3-5 poster concepts, each mapped to a format and a component recipe. |
| `notes.md` | Exclusions (counted, not reproduced), unverified figures, open questions, and the approval record. |
| `newsletter.html` | **GENERATED, git-ignored** — the email-safe branded render of `newsletter.md` (section 8). Rebuild via the app's "Build branded newsletter" action, `POST /api/newsletter`, or `node newsletter/build.mjs <month>`; never edit, never commit. |

Drafting rules live in [prompts/compile-period.md](../prompts/compile-period.md).
Status progression (mirrored by the Firestore doc): `assembled` (input
exists) → `drafted` (outputs written) → `approved` (sign-off recorded).

## 4. Local REST API — `cli/serve.mjs`, default port 8123

| Method + path | Body | Returns |
| --- | --- | --- |
| `GET /api/settings` | — | the config (org, cadence, sections, port). |
| `GET /api/logs` | — | `[{path, ...frontmatter}]` for every log on disk. |
| `POST /api/logs` | `{author, role?, period, visibility, status?, sections: {key: text}, overwrite?}` | writes the log file. If the file exists and `overwrite` is not true, returns `{exists: true, path}` and writes nothing — no silent overwrites. |
| `POST /api/compile` | `{month: "YYYY-MM"}` | assembles `compilations/<month>/compile-input.md` from that month's public logs (weekly periods map in via the Thursday rule); returns the path, included list, and excluded count. |
| `POST /api/newsletter` | `{month: "YYYY-MM"}` | builds `compilations/<month>/newsletter.html` from the saved `newsletter.md` plus `collateral/brand/tokens.css`, by importing `newsletter/build.mjs` (never duplicating it). Always regenerates — the file is GENERATED output, like `compile-input.md`. Returns `{path, bytes}`. |
| `GET /api/campaigns` | — | `[{name, posters}]` for each campaign under `collateral/`. |
| `POST /api/campaigns` | `{name}` | scaffolds `collateral/<name>/` from `collateral/starter/`. |

Static serving: `app/`, `collateral/`, `logs/`, `compilations/`,
`knowledge-base/`, `docs/`, `newsletter/` (so `/newsletter/render.mjs`
resolves for client-side rendering), and `prompts/`, with a path-traversal
guard.
There is no auth in LOCAL mode — the server binds locally and git is the
collaboration layer.

## 5. Backend interface — `app/backend.js`

The SPA is backend-agnostic. `app/backend.js` tries
`import("./firebase-config.js")`; on success it wires the Firebase adapter
(`app/backends/firebase.js`), on failure it falls back to the local REST
adapter (`app/backends/local.js`). Both adapters implement:

| Member | Semantics |
| --- | --- |
| `mode` | `"local"` or `"firebase"`. |
| `init()` | boots the adapter; returns `{user, settings}`. |
| `signIn()` / `signOut()` | Google sign-in in TEAM mode; no-ops locally (the author is typed manually). |
| `getSettings()` / `saveSettings(s)` | the org settings (config locally; `settings/org` in Firestore). |
| `listLogs()` | all logs visible to the caller. |
| `saveLog(log, {overwrite})` | writes a log; must surface the exists/overwrite refusal. |
| `listMembers()` / `setMemberRole(uid, role)` | member administration; no-ops locally. |
| `listCompilations()` | the known compilation periods and their statuses. |
| `compile(month)` | assemble the month's compile input. |
| `saveCompilationOutputs(month, outputs)` | store `{newsletter, social, brief}` drafts. |
| `approveCompilation(month)` | record sign-off. |
| `buildNewsletter(month)` | render the month's branded newsletter; returns `{html}` (the local adapter also returns `path` and `bytes`). Local: `POST /api/newsletter`, then fetch the generated file back. Firebase and demo: render client-side by importing `/newsletter/render.mjs` with the compilation doc's `outputs.newsletter` and the deployed `tokens.css` (section 8). |

## 6. Firestore model (TEAM mode)

Single org per Firebase project. Security rules and bootstrap steps:
[firebase-setup.md](firebase-setup.md).

| Collection / doc | Fields | Access |
| --- | --- | --- |
| `settings/org` | `{ org: { name, tagline, website }, cadence, sections }` — the **nested** config shape, exactly as `pressroom.config.json` minus `port` (the adapter's `normalizeSettings` reads `org.name` etc.; a flat doc is silently ignored and the app falls back to defaults) | member-read, admin-write |
| `members/{uid}` | `role: "member"` \| `"admin"`, `name`, `email` | member-list requires membership; any signed-in user may `get` their **own** doc (the pending screen depends on it); admin-write. **Bootstrap:** the first admin doc is created by hand in the console — the rules make this unavoidable, by design. |
| `logs/{id}` | `uid`, `author`, `role`, `period`, `date`, `status`, `visibility`, `sections: {key: text}`, `createdAt` | public logs are member-read; `visibility: internal` logs are readable **only by their author and admins**; create by the author (`uid` must match); update/delete by the author or an admin — and `uid` is immutable on update (authorship is not transferable) |
| `compilations/{month}` | `status: "assembled"` \| `"drafted"` \| `"approved"`, `input` (assembled markdown), `outputs: {newsletter, social, brief}`, `includedCount`, `excludedCount`, `approvedBy?`, `updatedAt` | member-read, admin-write |

`cli/sync.mjs` bridges Firestore and the file formats of sections 2 and 3:
`pull` writes every Firestore log as a markdown file under `logs/`, and
`push <month>` uploads a month's drafted outputs to the `compilations/{month}`
document — so a TEAM org keeps a plain-files history and can move back to
LOCAL mode at any time.

## 7. Knowledge base — `knowledge-base/**`

Slow-moving verified facts about the org (people, programs, figures) that
the compile step may cite. Conventions: every fact is tagged
`[SOURCE OF TRUTH]` (usable as-is) or `[NEEDS VERIFICATION]` (must be
flagged in `notes.md` if used); each file carries a `last-updated` date; and
each fact lives in exactly **one** file — duplicated figures drift, and
drifted figures are the known failure mode.

## 8. Newsletter render API — `newsletter/render.mjs`

Runtime-agnostic ESM (string building only — no DOM, no `node:fs`), so the
same module runs in the local CLI, in the browser adapters, and in the demo
build. One export:

```js
export async function render({ markdown, tokensCss, org, month, issueLabel })
// → the complete newsletter HTML as a string
```

| Input | Meaning |
| --- | --- |
| `markdown` | The `newsletter.md` draft (the markdown subset below). |
| `tokensCss` | The text of `collateral/brand/tokens.css`. The renderer resolves the token **values** out of it and inlines them — email clients do not support CSS custom properties. |
| `org` | `{name, tagline, website}`, straight from the config / settings doc. |
| `month` | `YYYY-MM`; shown on the masthead issue line. |
| `issueLabel` | Optional display label for the issue; the renderer supplies a default from `month` when absent. |

Output contract — **email-safe** HTML: table-based single-column layout at
max-width 640px, inline styles only, no flexbox/grid/position, no external
references, dark-on-light, degrades in Outlook and Gmail. Structure:
masthead (org name + tagline + issue/month line), sections from the
markdown, footer (org website, a "compiled from N happenings" line when the
markdown header comment provides it, and the approval credit if present).
Deterministic: no `Date` calls — everything comes from the inputs.

The markdown subset (parsed inside `render.mjs`, dependency-free):
`##` → section header, `###` → sub-header, paragraphs, `ul`/`ol` lists,
`**strong**`/`*em*`/links, `>` blockquote → pull-quote block, `---` →
divider, and `[TBD]` stays loud amber so a draft can never quietly pass as
final.

`newsletter/build.mjs` is the node CLI over this renderer
(`node newsletter/build.mjs <month> [--force]`, plus `--sample` to render
`newsletter/sample.md`, the fictional Orbital Collective issue). It also
exports `buildNewsletterFile(root, month, {force})` — which
`POST /api/newsletter` imports with `force: true`, so the build logic lives
in exactly one place — and `renderSampleNewsletter(root)` for the demo
site build.
