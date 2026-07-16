/* Pressroom AI providers — bring-your-own-key, pluggable.

   Runtime-agnostic ESM: no window/DOM references, fetch only, so this module
   works identically in the browser (log tidy, compile drafting) and in node
   (cli scripts). Keys are passed in by the caller — the browser reads them
   from localStorage, node from ANTHROPIC_API_KEY / OPENAI_API_KEY /
   GEMINI_API_KEY. Keys are NEVER stored in Firestore or committed to git. */

export const PROVIDERS = {
  anthropic: {
    label: 'Anthropic',
    defaultModel: 'claude-sonnet-5',
    needsKey: true,
  },
  openai: {
    label: 'OpenAI',
    defaultModel: 'gpt-5.2',
    needsKey: true,
  },
  gemini: {
    label: 'Google Gemini',
    defaultModel: 'gemini-3-flash',
    needsKey: true,
  },
  ollama: {
    label: 'Ollama (local)',
    defaultModel: 'llama3.3',
    needsKey: false,
    defaultBaseUrl: 'http://localhost:11434',
  },
};

const MAX_TOKENS = 8192;

async function post(url, headers, body) {
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
  } catch (e) {
    throw new Error(`request to ${new URL(url).host} failed: ${e.message}`);
  }
  const text = await res.text();
  if (!res.ok) {
    let detail = text.slice(0, 400);
    try { detail = JSON.parse(text).error?.message || detail; } catch { /* raw */ }
    throw new Error(`${res.status} ${res.statusText}: ${detail}`);
  }
  try { return JSON.parse(text); }
  catch { throw new Error(`provider returned non-JSON response: ${text.slice(0, 200)}`); }
}

/* draft({ provider, apiKey, model, baseUrl, system, user }) → string
   One-shot completion: a system prompt plus a single user message,
   returning the assistant text. Throws with a readable message on any
   provider error. */
export async function draft({ provider, apiKey, model, baseUrl, system, user }) {
  const spec = PROVIDERS[provider];
  if (!spec) throw new Error(`unknown provider "${provider}" (use ${Object.keys(PROVIDERS).join(' | ')})`);
  if (spec.needsKey && !apiKey) throw new Error(`${spec.label} needs an API key`);
  if (!user || !String(user).trim()) throw new Error('nothing to draft: the user message is empty');
  const m = model || spec.defaultModel;
  const sys = system || '';

  if (provider === 'anthropic') {
    const data = await post('https://api.anthropic.com/v1/messages', {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      // Required for direct browser calls; harmless in node.
      'anthropic-dangerous-direct-browser-access': 'true',
    }, {
      model: m,
      max_tokens: MAX_TOKENS,
      system: sys,
      messages: [{ role: 'user', content: user }],
    });
    return (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  }

  if (provider === 'openai') {
    const data = await post('https://api.openai.com/v1/chat/completions', {
      authorization: `Bearer ${apiKey}`,
    }, {
      model: m,
      messages: [
        ...(sys ? [{ role: 'system', content: sys }] : []),
        { role: 'user', content: user },
      ],
    });
    return data.choices?.[0]?.message?.content || '';
  }

  if (provider === 'gemini') {
    // Key goes in the x-goog-api-key HEADER, never the URL — query-string
    // keys end up in proxy and server logs.
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`;
    const data = await post(url, { 'x-goog-api-key': apiKey }, {
      ...(sys ? { systemInstruction: { parts: [{ text: sys }] } } : {}),
      contents: [{ role: 'user', parts: [{ text: user }] }],
    });
    const parts = data.candidates?.[0]?.content?.parts || [];
    return parts.map((p) => p.text || '').join('');
  }

  if (provider === 'ollama') {
    const base = (baseUrl || spec.defaultBaseUrl).replace(/\/$/, '');
    const data = await post(`${base}/api/chat`, {}, {
      model: m,
      stream: false,
      messages: [
        ...(sys ? [{ role: 'system', content: sys }] : []),
        { role: 'user', content: user },
      ],
    });
    return data.message?.content || '';
  }

  throw new Error(`provider "${provider}" not implemented`);
}
