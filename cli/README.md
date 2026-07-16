# cli/ — the zero-dependency command line

Three commands, plain Node (>= 20), no npm install.

## serve — LOCAL mode

```bash
node cli/serve.mjs                 # UI at http://localhost:8123
node cli/serve.mjs --port 9000     # override the config port
```

Serves the SPA in `app/` plus `collateral/`, `logs/`, `compilations/`,
`knowledge-base/`, `docs/`, and `prompts/` as static files, and implements
the local REST API (`/api/settings`, `/api/logs`, `/api/compile`,
`/api/campaigns`). The server only writes inside `logs/`, `compilations/`,
and `collateral/` (new campaign folders).

Configuration comes from `pressroom.config.json` in the repo root; without
one, built-in defaults are used and a hint is printed. Start from
`pressroom.config.example.json`.

## compile — assemble and (optionally) draft

```bash
node cli/compile.mjs 2026-07                 # assemble compile-input.md only
node cli/compile.mjs 2026-07 --draft         # + draft outputs with anthropic
node cli/compile.mjs 2026-07 --draft --provider ollama --model llama3.3
node cli/compile.mjs 2026-07 --draft --force # overwrite existing drafts
```

Assembly concatenates the month's **public** logs into
`compilations/<month>/compile-input.md` (weekly periods map to months via
the ISO-8601 Thursday rule). `visibility: internal` logs are always
excluded and the exclusion is counted.

`--draft` sends the compile input to an AI provider
(`anthropic | openai | gemini | ollama`) with `prompts/compile-period.md`
as the system prompt and writes `newsletter.md`, `social.md`, `brief.md`,
plus a deterministic `notes.md` provenance record. Keys come from env vars
only: `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY` (ollama
needs none). Never commit a key.

## sync — bridge TEAM mode (Firebase) and git

```bash
# Pull every Firestore log down as markdown (idempotent):
node cli/sync.mjs pull --project my-project-id --creds ~/.keys/my-project-sa.json

# Or with a personal OAuth token instead of a service account:
node cli/sync.mjs pull --project my-project-id \
  --token "$(gcloud auth print-access-token --project my-project-id)"

# Push a month's drafted outputs up to the compilations/{month} doc:
node cli/sync.mjs push --project my-project-id 2026-07 --creds ~/.keys/my-project-sa.json
```

Keep the service-account key **outside the repo** (e.g. `~/.keys/`): it
bypasses the Firestore security rules entirely, so it must never be
committed or deployed. `.gitignore` and `firebase.json` both exclude
`service-account*.json` as safety nets, but a key that never enters the
repo tree needs no net.

`pull` writes each `logs/{id}` document as
`logs/<year>/<period>-<author-slug>.md` in the standard log format,
skipping files whose content is unchanged. `push` uploads
`newsletter.md` / `social.md` / `brief.md` (and `compile-input.md` as
`input`) to the `compilations/{month}` document with `status: drafted`;
it refuses to overwrite an approved compilation without `--force`.

Auth is either a Firebase service-account key (`--creds`, signed locally
with node:crypto — no SDK) or any OAuth access token (`--token`). Always
pass `--project` explicitly on every gcloud command; never set a global
default project with `gcloud config set project`.
