// DEV ONLY: with `VITE_DEV_MOCK=1` in `.env` the dev server also runs the real API on local data (api/dev/local-server.mjs, started from vite.config.ts)
// and `PUBLIC_API_URL` points at it. The seeded session token below makes the app log in as the local admin.
const LOCAL_TOKEN = 'dev-mock';
if (import.meta.env.DEV) {
  if (import.meta.env.VITE_DEV_MOCK === '1') localStorage.setItem('auth_token', LOCAL_TOKEN);
  // Back on the real backend: the local token would only be refused there (401 on every request), so drop it and show the login.
  else if (localStorage.getItem('auth_token') === LOCAL_TOKEN) localStorage.removeItem('auth_token');
}
