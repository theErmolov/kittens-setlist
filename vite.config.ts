import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	// Changes on every dev-server start: the dev mock API (src/lib/dev/mockApi.ts) drops its saved data when it differs.
	define: { __DEV_SERVER_ID__: JSON.stringify(String(Date.now())) },
	plugins: [tailwindcss(), sveltekit()]
});
