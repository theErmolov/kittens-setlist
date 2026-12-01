// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		/** Set while a full-screen dialog sits on its own history entry, so the phone's back button closes it. */
		interface PageState { kittenModal?: boolean; song?: string }
		// interface Platform {}
	}
}

export {};
