import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv, type Plugin } from 'vite';

declare const process: { env: Record<string, string | undefined>; cwd: () => string }; // (no node types in this project)

const LOCAL_API = `http://localhost:${process.env.LOCAL_API_PORT ?? 8787}`;

/** `VITE_DEV_MOCK=1` (in `.env`): start the real API on local data next to the dev server (see api/dev/local-server.mjs) and point the app at it. */
function localApi(): Plugin {
	return {
		name: 'kittens-local-api',
		apply: 'serve',
		async configureServer(server) {
			const script = `file://${process.cwd()}/api/dev/local-server.mjs`; // (a variable: not type-checked with the app)
			const { startLocalApi } = await import(/* @vite-ignore */ script);
			const api = await startLocalApi({ log: (message: string) => server.config.logger.info(message) });
			server.httpServer?.once('close', () => { void api.close(); });
		}
	};
}

export default defineConfig(({ command, mode }) => {
	const mock = command === 'serve' && (process.env.VITE_DEV_MOCK ?? loadEnv(mode, process.cwd(), '').VITE_DEV_MOCK) === '1';
	if (mock) {
		process.env.PUBLIC_API_URL = LOCAL_API; // wins over `.env`
		process.env.VITE_DEV_MOCK = '1';
	}
	return { plugins: [tailwindcss(), sveltekit(), ...(mock ? [localApi()] : [])] };
});
