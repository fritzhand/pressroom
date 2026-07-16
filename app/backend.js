/* Pressroom backend selector.

   The SPA is backend-agnostic: it talks only to the adapter exported here.
   If window.PRESSROOM_DEMO is truthy (the GitHub Pages demo sets it) the
   in-memory demo adapter is wired before anything else is attempted. If
   app/firebase-config.js exists (TEAM mode) the Firebase adapter is
   wired; otherwise we fall back to the local REST adapter against
   cli/serve.mjs (LOCAL mode). All implement the same interface:

     mode                                  'local' | 'firebase' | 'demo'
     init()                                → { user, settings }
     signIn() / signOut()
     getSettings() / saveSettings(s)
     listLogs() / saveLog(log, {overwrite})
     listMembers() / setMemberRole(uid, role)
     listCompilations() / compile(month)
     saveCompilationOutputs(month, outputs) / approveCompilation(month)
     buildNewsletter(month)                → { html }

   The local adapter additionally exposes listCampaigns()/createCampaign()
   (the collateral scaffolder is a filesystem feature; on Firebase hosting
   campaigns are authored locally and deployed). */

let backend;

if (typeof window !== 'undefined' && window.PRESSROOM_DEMO) {
  // DEMO mode — in-memory adapter over fictional seed data; writes last
  // until reload. No server, no Firebase.
  const { createBackend } = await import('./backends/demo.js');
  backend = createBackend();
} else {
  try {
    const { firebaseConfig } = await import('./firebase-config.js');
    if (!firebaseConfig || !firebaseConfig.projectId) throw new Error('firebase-config.js has no projectId');
    const { createBackend } = await import('./backends/firebase.js');
    backend = createBackend(firebaseConfig);
  } catch (e) {
    // No firebase-config.js (or it failed to load) → LOCAL mode.
    const { createBackend } = await import('./backends/local.js');
    backend = createBackend();
  }
}

export default backend;
