# Team mode — Firebase setup

LOCAL mode needs nothing but node and git. TEAM mode adds Google sign-in, a
Firestore database, and a hosted dashboard, so members file logs from a URL
instead of a clone. Budget about twenty minutes; the free (Spark) tier is
sufficient for a typical org.

Everything below uses an explicit project id. Pick one — `your-project-id`
in the examples — and pass it on **every** command.

> **Never run `gcloud config set project` (or rely on a default project).**
> It silently changes the global default for every terminal and repo on the
> machine. Always pass `--project=your-project-id` explicitly.

## 0. Prerequisites

- Node >= 20 and this repo cloned.
- The Firebase CLI: `npm install -g firebase-tools`, then `firebase login`.
- A Google account that will own the project.

## 1. Create the Firebase project

1. Open the [Firebase console](https://console.firebase.google.com) and
   choose **Add project**.
2. Name it (the id it generates — e.g. `your-project-id` — is what every
   command below needs). Google Analytics is not required; disable it.

## 2. Register the web app and copy its config

1. In the console: **Project settings → Your apps → Add app → Web**.
2. Name it `pressroom`; Firebase Hosting can be ticked here or set up in
   step 5 — either works.
3. Firebase shows a `firebaseConfig` object. Copy the example file and paste
   the values in:

```bash
cp app/firebase-config.example.js app/firebase-config.js
# edit app/firebase-config.js and fill in the firebaseConfig values
```

`app/firebase-config.js` is git-ignored on purpose: its presence is what
switches the SPA into TEAM mode (`app/backend.js` tries to import it and
falls back to the local REST adapter when it is absent). Never commit it.

## 3. Enable Google sign-in

1. Console: **Build → Authentication → Get started**.
2. **Sign-in method → Google → Enable**; set the support email; save.
3. Under **Settings → Authorized domains**, confirm your
   `your-project-id.web.app` domain is listed (it is by default). Add a
   custom domain here later if you serve from one.

## 4. Create Firestore and deploy the security rules

1. Console: **Build → Firestore Database → Create database**. Choose
   **production mode** (the repo's rules replace the locked defaults) and a
   region close to your members.
2. Deploy the rules that ship in this repo — `firestore.rules` is the single
   source of truth, and `firebase.json` already points at it:

```bash
firebase deploy --only firestore:rules --project=your-project-id
```

(If you prefer the console, open the **Rules** tab and paste the contents of
`firestore.rules` **verbatim**, then Publish. Do not retype or simplify
them: they carry a privacy-critical detail — `visibility: internal` logs are
readable only by their author and admins, which the app's UI promises.)

Note what these rules imply: only admins can write `members/*` docs — so the
very first admin cannot be created through the app. That is why step 7 is
manual, by design. Also: members can read all *public* logs, but a member's
`visibility: internal` logs are visible only to that member and to admins,
and a log's `uid` can never be changed after creation (authorship is not
transferable).

## 5. Name your project for Hosting

Copy the committed example and edit the project id:

```bash
cp .firebaserc.example .firebaserc
# edit .firebaserc: replace the placeholder with your-project-id
```

`.firebaserc` is git-ignored (it names your real project); the committed
`.firebaserc.example` documents the shape.

**Do not run `firebase init hosting`** — it would regenerate `firebase.json`
and destroy the committed hosting config, which is deliberate and
privacy-critical. The committed config serves the **repo root** (so the SPA
can load `/app/*`, `/collateral/brand/tokens.css`, the campaign boards, and
`/prompts/*` at their real paths) and carries an explicit ignore list that
keeps everything private off the internet: `logs/`, `compilations/`,
`knowledge-base/`, `cli/`, all markdown, `service-account*.json`, and
`collateral/brand/fonts/`. An init-generated config would lose that list.

**What actually gets deployed:** the repo root **minus** the ignore list
above — concretely `app/`, `collateral/` (without font binaries and
generated exports), `docs/`, and `prompts/`.

**Licensed fonts warning:** Hosting serves everything it deploys to the open
internet. Font binaries in `collateral/brand/fonts/` are excluded by
`firebase.json`'s ignore list, so the hosted boards fall back to the
system-font stacks in `tokens.css` (the `@font-face` references 404
harmlessly). If your skin uses licensed fonts, keep them in
`collateral/brand/fonts/` only, never in `app/` or
`collateral/brand/assets/` — and re-check `firebase.json`'s ignore list
before any deploy if you have moved brand files around.

## 6. Deploy

```bash
firebase deploy --only hosting --project=your-project-id
```

The CLI prints the hosting URL (`https://your-project-id.web.app`).

## 7. Bootstrap the first admin — by hand, in the console

1. Open the hosted URL and **sign in with Google**. The app shows the
   pending-membership screen — expected — including the exact
   `members/<uid>` document id it needs.
2. Copy the UID from that screen (or from Console: **Authentication →
   Users**).
3. Console: **Firestore Database → Start collection** (or open the existing
   one): collection id `members`, **document id = your UID exactly**, with
   fields:

   | Field | Type | Value |
   | --- | --- | --- |
   | `role` | string | `admin` |
   | `name` | string | your name |
   | `email` | string | your Google account email |

4. Reload the app — you are now the admin.

## 8. Save the org settings

Signed in as admin, open the app's **Settings** panel and save the org name,
tagline, website, cadence, and sections (they default from
`pressroom.config.example.json`). Saving writes the `settings/org` document
that members read. You can also create it by hand in the console with the
same fields — see [data-model.md](data-model.md).

## 9. Invite members

1. Send members the hosting URL; each signs in with Google once (this
   creates their Authentication record and shows their UID under
   **Authentication → Users**).
2. Create their `members/{uid}` document — from the app's **Members** panel
   (as admin), or by hand in the console with `role: "member"`, `name`, and
   `email` fields.
3. Until the member doc exists, a signed-in user sees only the pending
   screen (which shows the exact `members/{uid}` doc id an admin must
   create) — that is the rules working.

## 10. Optional: mirror Firestore into the repo

TEAM mode keeps logs and compilations in Firestore. To keep a plain-files
mirror (for git history, offline reading, or migrating back to LOCAL mode):

```bash
# pull every Firestore log down as markdown files under logs/
node cli/sync.mjs pull --project=your-project-id --creds ~/.keys/your-project-sa.json

# push a month's drafted outputs up to the compilations/{month} document
node cli/sync.mjs push --project=your-project-id 2026-07 --creds ~/.keys/your-project-sa.json
```

Auth is either `--creds path/to/service-account.json` (a Firebase service
account key) or
`--token $(gcloud auth print-access-token --project=your-project-id)`.

**Keep the service-account key OUTSIDE the repo** (e.g. `~/.keys/`). A
service-account key bypasses the security rules entirely — full database
read/write — so it must never be committed *and* never deployed.
`.gitignore` and `firebase.json`'s hosting ignore list both exclude
`service-account*.json` as safety nets, but a key that never enters the
repo tree needs no net.

Files land in the same formats LOCAL mode uses — see
[data-model.md](data-model.md) for both shapes.

## Troubleshooting

- **"Missing or insufficient permissions"** — the signed-in user has no
  `members/{uid}` doc, or the doc id does not exactly match the UID.
- **The app starts in LOCAL mode on the hosted URL** — `app/firebase-config.js`
  was not deployed (it must exist in `app/` at deploy time even though it is
  git-ignored) or contains placeholder values.
- **A member's writes are rejected** — check the log doc's `uid` field: the
  rules require it to equal the author's auth UID on create.
