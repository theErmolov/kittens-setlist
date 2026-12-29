import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { ok, err } from '../lib/response.js';

/** Totals of the public links page (repo kittens-links). The page's Worker keeps them; this only passes them on, so its token never reaches a browser. */
export async function linkStatsHandler(event: APIGatewayProxyEventV2) {
  if (event.requestContext.http.method !== 'GET') return err('Method not allowed', 405);
  const token = process.env.LINK_STATS_TOKEN;
  if (!token) return err('Link statistics are not configured', 503);

  const days = Number(event.queryStringParameters?.days ?? 30);
  if (!Number.isInteger(days) || days < 1 || days > 366) return err('Invalid days');
  const url = `${process.env.LINK_STATS_URL ?? 'https://links.kittens.band/stats'}?days=${days}`;
  try {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw new Error(`status ${res.status}`);
    return ok(await res.json());
  } catch (error) {
    console.error('link stats', error);
    return err('Link statistics are unavailable', 502);
  }
}
