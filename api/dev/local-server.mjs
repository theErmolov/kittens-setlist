// @ts-nocheck — plain Node script (not part of the app's type-checked code)
/**
 * The REAL API (api/src, the same handlers as in the Lambda) on your machine, with a local DynamoDB emulator (dynalite) instead of AWS.
 * Data lives in api/.dev-data (a LevelDB folder, git-ignored): it survives restarts. First start seeds it from dev/mock-data.json
 * (a snapshot of the real data, `npm run mock:snapshot`) or from the built-in samples. `npm run mock:reset` starts over.
 * The handler is rebuilt on every change in api/src.
 */
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { context } from 'esbuild';
import dynalite from 'dynalite';
import { DynamoDBClient, CreateTableCommand, ListTablesCommand } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb';
import { TABLES } from './tables.mjs';
import { buildSeed, DEV_TOKEN } from './seed.mjs';
import { sampleLinkStats } from './link-stats.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = process.env.LOCAL_DATA_DIR ?? join(root, '.dev-data');
export const LOCAL_API_PORT = Number(process.env.LOCAL_API_PORT ?? 8787);
/** Every response is delayed like a real network round trip, so loading states and request waterfalls show up in dev (`LOCAL_API_LATENCY_MS=0` turns it off). */
const LATENCY_MS = Number(process.env.LOCAL_API_LATENCY_MS ?? 300);
/** Stands in for the links page's Worker, which the real `/link-stats` handler asks (set LINK_STATS_URL and LINK_STATS_TOKEN to use another one). */
const LINK_STATS_PATH = '/__links-page/stats';
const DB_PORT = Number(process.env.LOCAL_DB_PORT ?? 8786);

/** Deletes the local data, so the next start seeds it again. */
export function resetLocalData() { rmSync(join(dataDir, 'db'), { recursive: true, force: true }); }

export async function startLocalApi({ log = console.info } = {}) {
  mkdirSync(join(dataDir, 'db'), { recursive: true });

  // 1. the DynamoDB emulator
  const dbServer = dynalite({ path: join(dataDir, 'db'), createTableMs: 0 });
  await new Promise((resolve, reject) => dbServer.listen(DB_PORT, '127.0.0.1', err => (err ? reject(err) : resolve())));
  Object.assign(process.env, {
    AWS_ENDPOINT_URL_DYNAMODB: `http://127.0.0.1:${DB_PORT}`, AWS_REGION: 'eu-central-1',
    AWS_ACCESS_KEY_ID: 'local', AWS_SECRET_ACCESS_KEY: 'local', TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN ?? 'local-dev-token',
    LINK_STATS_URL: process.env.LINK_STATS_URL ?? `http://127.0.0.1:${LOCAL_API_PORT}${LINK_STATS_PATH}`, LINK_STATS_TOKEN: process.env.LINK_STATS_TOKEN ?? 'local',
  });
  const client = new DynamoDBClient({});
  const existing = new Set((await client.send(new ListTablesCommand({}))).TableNames);
  for (const spec of TABLES) if (!existing.has(spec.TableName)) await client.send(new CreateTableCommand(spec));

  // 2. the data (first start, or a table added since the local data was made)
  const firstStart = !existing.has('kittens-people');
  const added = TABLES.some(spec => !existing.has(spec.TableName));
  if (added) {
    const seed = buildSeed();
    const docs = DynamoDBDocumentClient.from(client, { marshallOptions: { removeUndefinedValues: true } });
    let count = 0;
    for (const [TableName, items] of Object.entries(seed.items)) {
      if (!firstStart && existing.has(TableName)) continue;
      for (const Item of items) { await docs.send(new PutCommand({ TableName, Item })); count++; }
    }
    log(`[local api] seeded ${count} items from ${seed.source === 'snapshot' ? 'dev/mock-data.json (real-data snapshot)' : 'the built-in samples'}`);
  }

  // 3. the handler, rebuilt on change
  const require = createRequire(import.meta.url);
  const bundle = join(dataDir, 'handler.cjs');
  const options = { entryPoints: [join(root, 'src/index.ts')], bundle: true, platform: 'node', target: 'node26', outfile: bundle, logLevel: 'warning', loader: { '.wasm': 'binary', '.ttf': 'binary' } };
  let loaded;
  const load = () => { // a half-written or broken bundle keeps the previous handler
    try { delete require.cache[bundle]; loaded = require(bundle).handler ?? loaded; } catch (err) { console.error('[local api] could not load the rebuilt handler:', err.message); }
  };
  const ctx = await context({ ...options, plugins: [{ name: 'reload', setup: b => b.onEnd(r => { if (!r.errors.length) { load(); log('[local api] reloaded'); } }) }] });
  await ctx.rebuild(); load();
  await ctx.watch();

  // 4. HTTP → Lambda event (API Gateway HTTP API payload v2)
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://local');
    if (url.pathname === LINK_STATS_PATH) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(sampleLinkStats(Number(url.searchParams.get('days')))));
      return;
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length ? Buffer.concat(chunks).toString('utf8') : undefined;
    const event = {
      version: '2.0', rawPath: url.pathname, rawQueryString: url.search.slice(1),
      queryStringParameters: url.search ? Object.fromEntries(url.searchParams) : undefined,
      headers: Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k, Array.isArray(v) ? v.join(',') : v])),
      requestContext: { stage: '$default', http: { method: req.method, path: url.pathname } }, body, isBase64Encoded: false,
    };
    try {
      const result = await loaded(event);
      if (LATENCY_MS > 0) await new Promise(r => setTimeout(r, LATENCY_MS));
      res.writeHead(result.statusCode ?? 200, { 'Access-Control-Allow-Origin': '*', ...result.headers });
      res.end(result.body === undefined ? undefined : result.isBase64Encoded ? Buffer.from(result.body, 'base64') : result.body);
    } catch (err) {
      console.error('[local api]', err);
      res.writeHead(500, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
      res.end(JSON.stringify({ error: String(err?.message ?? err) }));
    }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(LOCAL_API_PORT, '127.0.0.1', resolve); });
  log(`[local api] http://localhost:${LOCAL_API_PORT} — the real handlers on local data (${join('api', '.dev-data')})`);

  return { token: DEV_TOKEN, close: async () => { server.close(); await ctx.dispose(); dbServer.close(); } };
}
