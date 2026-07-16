# AI providers — bring your own key

pressroom uses AI for two judgment passes: turning a member's pasted notes
into structured log sections ([prompts/ingest.md](../prompts/ingest.md)) and
drafting the period's publications from the compile input
([prompts/compile-period.md](../prompts/compile-period.md)). Both run
through one small adapter, `app/lib/providers.js`, and both are strictly
**bring-your-own-key**: pressroom ships no key, proxies nothing, and stores
nothing server-side. If you configure no provider, everything still works —
you just do the drafting yourself (or paste the prompts into any AI chat).

## The four providers

| Provider | Endpoint | Default model | Auth |
| --- | --- | --- | --- |
| `anthropic` | `POST https://api.anthropic.com/v1/messages` | `claude-sonnet-5` | `x-api-key` header, plus `anthropic-version: 2023-06-01` and `anthropic-dangerous-direct-browser-access: true` |
| `openai` | `POST https://api.openai.com/v1/chat/completions` | `gpt-5.2` | `Authorization: Bearer <key>` |
| `gemini` | `POST https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent` | `gemini-3-flash` | `x-goog-api-key` header (never a URL query parameter — those land in proxy logs) |
| `ollama` | `POST http://localhost:11434/api/chat` | `llama3.3` | none — local |

Model and endpoint are overridable per call (`model`, `baseUrl`), so a
self-hosted OpenAI-compatible gateway or a different Ollama host is a
config change, not a code change.

## Where keys live

- **Browser (the app):** in that browser profile's `localStorage`, entered
  through the app's AI settings panel. Keys never leave the device except
  in the direct request to the provider you chose.
- **Node (CLI / CI):** environment variables — `ANTHROPIC_API_KEY`,
  `OPENAI_API_KEY`, `GEMINI_API_KEY`. Ollama needs none.
- **Never** in Firestore, never in `pressroom.config.json`, never in git.
  Nothing in the data model has a field for a key, deliberately.

## The threat model, honestly

Calling a provider **directly from the browser** means the key is present in
that browser profile: readable by anyone at the keyboard, by browser
extensions with page access, and by any script that ever gets to run on the
app's origin. Anthropic makes you send a header literally named
`anthropic-dangerous-direct-browser-access` — treat the name as the
documentation. This is the standing trade for having no backend of your own.

Practical guidance:

- **Use a dedicated, spend-capped key** for pressroom, not your main one,
  and rotate it if a machine changes hands.
- **The paranoid option is Ollama**: the model runs on your machine, there
  is no key, and nothing crosses the network at all.
- **For CI or shared machines, use the CLI path** with env vars — the key
  lives in your CI secret store, not in a browser profile.
- In TEAM mode, each member configures their own key in their own browser;
  keys are per-person and never shared through the app.

## Adding a provider

`app/lib/providers.js` is runtime-agnostic ESM — no `window`, no DOM, no
node-specific APIs, `fetch` only — so the same file works in the browser and
in node. It exports one function:

```js
export async function draft({ provider, apiKey, model, baseUrl, system, user })
// -> string: the drafted text
```

To add a provider, extend the internal provider table with an entry that
supplies:

1. **Defaults** — a default `model` and base URL (used when the caller
   passes neither).
2. **A request builder** — turn `{apiKey, model, baseUrl, system, user}`
   into the provider's `fetch` URL, headers, and JSON body. Keep the
   `system`/`user` split if the API supports it; otherwise prepend the
   system text to the user message.
3. **A response parser** — extract the drafted text from the provider's
   response shape and return it as a plain string.
4. **Loud errors** — on a non-OK response, throw an `Error` naming the
   provider, the HTTP status, and the response body text. Never swallow a
   provider error into an empty draft.

Then document it in the table above, and state where its key comes from
(localStorage entry in the browser, env var in node). The contract is the
whole interface: if `draft()` returns the text and throws on failure, the
app and the CLI need no other changes.
