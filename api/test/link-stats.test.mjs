import assert from 'node:assert/strict';
import test from 'node:test';
import auth from '../dist/handlers/auth.js';
import api from '../dist/index.js';

const admin = { id: 'admin', status: 'approved', isAdmin: true };
const event = (query, method = 'GET') => ({ rawPath: '/link-stats', headers: {}, queryStringParameters: query, requestContext: { http: { method } } });

test('link statistics are admin-only', async t => {
  const fetched = t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected request'); });
  for (const [user, status] of [[null, 401], [{ id: 'w', status: 'approved', role: 'writer' }, 403]]) {
    t.mock.method(auth, 'resolveAuth', async () => user);
    assert.equal((await api.handler(event())).statusCode, status);
  }
  assert.equal(fetched.mock.callCount(), 0);
});

test('link statistics pass through with the server-side token, and failures do not leak it', async t => {
  t.mock.method(auth, 'resolveAuth', async () => admin);
  t.mock.method(console, 'error', () => {});
  delete process.env.LINK_STATS_TOKEN;
  assert.equal((await api.handler(event())).statusCode, 503);

  process.env.LINK_STATS_TOKEN = 'secret';
  t.after(() => { delete process.env.LINK_STATS_TOKEN; });
  const rows = { totals: [{ day: '2026-12-31', source: 'direct', target: 'open', count: 5 }], recent: [{ at: '2026-12-31T18:42:05.000Z', source: 'direct', target: 'open' }] };
  let response = Response.json(rows);
  const fetched = t.mock.method(globalThis, 'fetch', async () => response);
  const res = await api.handler(event({ days: '7' }));
  assert.equal(res.statusCode, 200);
  assert.deepEqual(JSON.parse(res.body), rows);
  const [url, init] = fetched.mock.calls[0].arguments;
  assert.equal(url, 'https://links.kittens.band/stats?days=7');
  assert.equal(init.headers.Authorization, 'Bearer secret');

  for (const days of ['0', '1.5', 'x', '999']) assert.equal((await api.handler(event({ days }))).statusCode, 400);
  assert.equal((await api.handler(event({}, 'POST'))).statusCode, 405);
  assert.equal(fetched.mock.callCount(), 1);

  response = new Response(null, { status: 401 });
  const failed = await api.handler(event());
  assert.equal(failed.statusCode, 502);
  assert.doesNotMatch(failed.body, /secret/);
});
