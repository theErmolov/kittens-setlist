/** Non-2xx API response; `status` lets callers (and the QueryClient) react to 401/403. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

export const isAuthError = (err: unknown): err is ApiError =>
  err instanceof ApiError && (err.status === 401 || err.status === 403);

/** The request never got an answer (no connection, DNS, timeout): `fetch` rejects with a TypeError ("Failed to fetch" in Chrome, "Load failed" in Safari, "NetworkError…" in Firefox) or a TimeoutError of an `AbortSignal.timeout`. Other TypeErrors are bugs, not connectivity. */
export const isNetworkError = (err: unknown): boolean =>
  (err instanceof TypeError && /failed to fetch|load failed|network|fetch/i.test(err.message)) || (err instanceof DOMException && err.name === 'TimeoutError');
