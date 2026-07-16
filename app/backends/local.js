/* Pressroom LOCAL adapter — talks to the zero-dependency node server
   (cli/serve.mjs) over its REST API. There is no auth in local mode: the
   author name is typed by hand; signIn/signOut and member management are
   no-ops. Files land in logs/ and compilations/ inside the repo and are
   committed with git. */

import { normalizeSettings } from '../lib/defaults.js';
import { periodMonth } from '../lib/period.js';

async function api(url, method = 'GET', body) {
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    throw new Error(`cannot reach the local server (${e.message}). Start it with: node cli/serve.mjs`);
  }
  let data = null;
  try { data = await res.json(); } catch { /* non-JSON */ }
  if (!res.ok) {
    const err = new Error((data && data.error) || `${res.status} ${res.statusText}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export function createBackend() {
  return {
    mode: 'local',

    async init() {
      const settings = await this.getSettings();
      // No auth locally — a null user means "type your name on the form".
      return { user: null, settings };
    },

    async signIn() { return null; },
    async signOut() { /* no-op */ },

    async getSettings() {
      return normalizeSettings(await api('/api/settings'));
    },

    async saveSettings() {
      throw new Error('Local mode: settings live in pressroom.config.json — edit the file and restart the server.');
    },

    async listLogs() {
      const logs = await api('/api/logs');
      return (logs || []).map((l) => ({ ...l, month: periodMonth(l.period) }));
    },

    /* saveLog({author, role, period, date?, status, visibility, sections}, {overwrite})
       Returns {saved:true, path} or {exists:true, path} when the file is
       already there and overwrite was not set (never silently overwrites). */
    async saveLog(log, { overwrite = false } = {}) {
      return api('/api/logs', 'POST', { ...log, overwrite });
    },

    /* No members in local mode; the status board derives authors from logs. */
    async listMembers() { return []; },
    async setMemberRole() {
      throw new Error('Local mode has no members — roles apply to TEAM mode only.');
    },

    async listCompilations() {
      // Optional endpoint; older/minimal servers may not have it.
      try { return (await api('/api/compilations')) || []; }
      catch (e) { if (e.status === 404) return []; throw e; }
    },

    /* compile("2026-07") → assembles compilations/<month>/compile-input.md
       from public logs on disk, then fetches the assembled text back so the
       UI can hand it to the AI drafting step. */
    async compile(month) {
      const r = await api('/api/compile', 'POST', { month });
      let input = '';
      try {
        const res = await fetch(`/compilations/${month}/compile-input.md`);
        if (res.ok) input = await res.text();
      } catch { /* input stays empty; the UI copes */ }
      return {
        month,
        status: 'assembled',
        input,
        path: r.path,
        includedCount: (r.included && r.included.length) || r.includedCount || 0,
        excludedCount: r.excludedCount || 0,
        drafts: r.drafts || [],
      };
    },

    async saveCompilationOutputs(month, outputs) {
      try {
        return await api('/api/compilations', 'POST', { month, outputs });
      } catch (e) {
        if (e.status === 404) {
          throw new Error('This server has no /api/compilations endpoint — copy the drafts into compilations/'
            + month + '/ by hand (newsletter.md, social.md, brief.md).');
        }
        throw e;
      }
    },

    async approveCompilation(month) {
      const approvedBy = (typeof localStorage !== 'undefined' && localStorage.getItem('pressroom.author')) || 'local admin';
      try {
        return await api('/api/compilations', 'POST', { month, approve: true, approvedBy });
      } catch (e) {
        if (e.status === 404) {
          throw new Error('This server has no /api/compilations endpoint — record the approval in compilations/'
            + month + '/notes.md.');
        }
        throw e;
      }
    },

    /* buildNewsletter("2026-07") → { html, path, bytes }. The server runs
       newsletter/build.mjs (compilations/<month>/newsletter.md + the brand
       tokens → compilations/<month>/newsletter.html), then we fetch the
       generated file back so the UI can preview and download it. */
    async buildNewsletter(month) {
      let r;
      try {
        r = await api('/api/newsletter', 'POST', { month });
      } catch (e) {
        if (e.status === 404) {
          throw new Error('This server has no /api/newsletter endpoint — restart it on the current code, or build from the CLI: node newsletter/build.mjs ' + month);
        }
        throw e;
      }
      const res = await fetch(`/${r.path}`);
      if (!res.ok) throw new Error(`built ${r.path} but could not fetch it back (${res.status})`);
      return { html: await res.text(), path: r.path, bytes: r.bytes };
    },

    /* Local-only extras used by the Collateral view. */
    async listCampaigns() {
      return (await api('/api/campaigns')) || [];
    },
    async createCampaign(name) {
      return api('/api/campaigns', 'POST', { name });
    },
  };
}
