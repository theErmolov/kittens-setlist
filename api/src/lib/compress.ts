import { gzipSync } from 'node:zlib';

interface HttpResult { statusCode?: number; headers?: Record<string, string | number | boolean>; body?: string; isBase64Encoded?: boolean }

const MIN_BYTES = 1024;

/** gzip a JSON response for clients that accept it: the HTTP API does not compress, and `/setlists` + `/songs` are hundreds of KB of repetitive text. */
export function compressResponse<T>(result: T, event: { headers?: Record<string, string | undefined> }): T {
  const res = result as HttpResult | undefined;
  const accepts = /\bgzip\b/i.test(event.headers?.['accept-encoding'] ?? '');
  if (!accepts || !res || typeof res.body !== 'string' || res.isBase64Encoded || res.body.length < MIN_BYTES) return result;
  return {
    ...res,
    headers: { ...res.headers, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' },
    body: gzipSync(res.body).toString('base64'),
    isBase64Encoded: true,
  } as T;
}
