/* Pressroom TEAM mode — Firebase web config (EXAMPLE).

   To enable TEAM mode:

   1. Create a Firebase project (console.firebase.google.com); enable
      Authentication (Google provider) and Cloud Firestore.
   2. Project settings → Your apps → add a Web app → copy the config object.
   3. Copy this file to  app/firebase-config.js  and paste your values.
   4. Create your own admin document by hand in the Firestore console:
      members/<your-auth-uid> = { role: "admin", name: "...", email: "..." }
      (sign in once first so you can read your uid from Authentication).
   5. cp .firebaserc.example .firebaserc  and set your project id, then
      firebase deploy.

   app/firebase-config.js is gitignored. A Firebase web config is
   client-visible by design (it is not a secret — security lives in
   firestore.rules), but keeping it out of git keeps the repo generic.

   When app/firebase-config.js is absent, the app automatically runs in
   LOCAL mode against the zero-dependency node server (cli/serve.mjs). */

export const firebaseConfig = {
  apiKey: 'AIza...your-web-api-key',
  authDomain: 'your-project-id.firebaseapp.com',
  projectId: 'your-project-id',
  storageBucket: 'your-project-id.appspot.com',
  messagingSenderId: '000000000000',
  appId: '1:000000000000:web:0000000000000000000000',
};
