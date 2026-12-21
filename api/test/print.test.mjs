import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import test from 'node:test';
import dynamo from '../dist/lib/dynamo.js';
import print from '../dist/handlers/print.js';
import jobs from '../dist/lib/print-jobs.js';
import layout from '../dist/print/layout.js';
import raster from '../dist/print/raster.js';
import render from '../dist/print/render.js';
import catBitmap from '../dist/print/cat-bitmap.js';

const root = new URL('../', import.meta.url).pathname;
const assets = {
  wasm: readFileSync(`${root}node_modules/@resvg/resvg-wasm/index_bg.wasm`),
  font: readFileSync(`${root}src/print/assets/JetBrainsMono-Bold.ttf`),
};
print.setPrintAssets(assets);


// ─── Renderer ────────────────────────────────────────────────────────────────

test('a flag is cat + code, a blank centre with the cable guide, then code + cat, mirrored', async () => {
  const [strip] = await render.renderLabels([{ code: 'XL-014', kind: 'flag' }], { centerMm: 35, printName: false }, assets);
  assert.deepEqual(strip.codes, ['XL-014']);
  assert.equal(strip.raster.length, strip.lines * 16, 'one 16-byte raster line per dot along the tape');
  // Mirror layout: the ink starts as far from the left end as it ends from the right, and the blank centre is centred.
  const body = Array.from({ length: strip.lines }, (_, x) => x >= 4 && x < strip.lines - 4 && Array.from({ length: 40 }, (_, y) => raster.isInk(strip.raster, x, y + 12)).some(Boolean));
  const first = body.indexOf(true), last = body.lastIndexOf(true);
  assert.ok(Math.abs(first - (strip.lines - 1 - last)) <= 3, `ink ${first}…${last} of ${strip.lines}`);
  let gapStart = 0, gapLen = 0;
  for (let x = first, run = 0; x <= last; x++) {
    run = body[x] ? 0 : run + 1;
    if (run > gapLen) { gapLen = run; gapStart = x - run + 1; }
  }
  assert.ok(gapLen >= layout.mmToDots(35), 'the centre is at least the requested width');
  assert.ok(Math.abs(gapStart + gapLen / 2 - strip.lines / 2) <= 3, 'and centred');
  // The centre is blank across the tape except the short guide dashes at the edges.
  const mid = Math.floor(strip.lines / 2);
  const centre = layout.mmToDots(35);
  for (let x = mid - Math.floor(centre / 2) + 4; x < mid + Math.floor(centre / 2) - 4; x++) {
    for (let y = 12; y < 52; y++) assert.equal(raster.isInk(strip.raster, x, y), false, `centre must stay blank at ${x},${y}`);
  }
  assert.ok([0, 1, 2].some(d => raster.isInk(strip.raster, mid - 1 + d, 1)), 'guide dash at the top edge on the centre line');
  // Only the 64 printable dots (head dots 32…95) carry ink.
  for (let x = 0; x < strip.lines; x++) {
    const line = strip.raster.subarray(x * 16, x * 16 + 16);
    assert.ok(line.slice(0, 4).every(b => b === 0) && line.slice(12).every(b => b === 0), 'nothing outside the printable band');
  }
});

test('the centre width follows the option; tags are short, names make them longer', async () => {
  const width = async (spec, opts) => (await render.renderLabels([spec], { centerMm: 35, printName: false, ...opts }, assets))[0].lines;
  const flag20 = await width({ code: 'XL-001', kind: 'flag' }, { centerMm: 20 });
  const flag50 = await width({ code: 'XL-001', kind: 'flag' }, { centerMm: 50 });
  assert.equal(flag50 - flag20, layout.mmToDots(50) - layout.mmToDots(20));
  const tag = await width({ code: 'GR-001', kind: 'tag', name: 'XR18' });
  const named = await width({ code: 'GR-001', kind: 'tag', name: 'Behringer XR18' }, { printName: true });
  assert.ok(tag < flag20 && named > tag);
  assert.equal(await width({ code: 'GR-001', kind: 'tag', name: '  ' }, { printName: true }), tag, 'a blank name adds nothing');
});

test('labels pack into strips of at most 450 mm, in order, with a cut mark before each label', async () => {
  const specs = Array.from({ length: 9 }, (_, i) => ({ code: `XL-00${i + 1}`, kind: 'flag' }));
  const strips = await render.renderLabels(specs, { centerMm: 35, printName: false }, assets);
  assert.ok(strips.length > 1);
  assert.deepEqual(strips.flatMap(s => s.codes), specs.map(s => s.code));
  for (const s of strips) assert.ok(s.lines <= layout.mmToDots(layout.MAX_STRIP_MM));
  const laid = layout.packStrips(specs.map(s => layout.layoutLabel(s, { centerMm: 35, printName: false }, 70)));
  assert.deepEqual(laid.map(s => s.cuts), laid.map(s => s.labels.map(l => l.x - 2)), 'a mark before every label, none after the last (the printer cuts there)');
  assert.throws(() => layout.packStrips([layout.layoutLabel({ code: 'GR-001', kind: 'tag', name: 'x'.repeat(200) }, { centerMm: 35, printName: true }, 70)]), layout.LabelTooLongError);
});

test('the preview PNG is decoded from the printer raster, pixel for pixel', async () => {
  const [strip] = await render.renderLabels([{ code: 'JK-003', kind: 'tag' }], { centerMm: 35, printName: false }, assets);
  const png = Buffer.from(raster.rasterToPng(strip.raster));
  assert.equal(png.readUInt32BE(16), strip.lines);
  assert.equal(png.readUInt32BE(20), 64);
  const idatAt = png.indexOf('IDAT') + 4, idatLen = png.readUInt32BE(idatAt - 8);
  const rows = inflateSync(png.subarray(idatAt, idatAt + idatLen));
  const rowBytes = Math.ceil(strip.lines / 8) + 1;
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < strip.lines; x++) {
      const white = (rows[y * rowBytes + 1 + (x >> 3)] & (0x80 >> (x & 7))) !== 0;
      assert.equal(!white, raster.isInk(strip.raster, x, y));
    }
  }
});

test('the cat is the ready bitmap, full tape height, at both ends of a flag', async () => {
  const [strip] = await render.renderLabels([{ code: 'XL-001', kind: 'flag' }], { centerMm: 35, printName: false }, assets);
  const cat = catBitmap.CAT_BITMAP;
  assert.equal(cat.length, 64);
  assert.ok(cat.every(r => r.length === cat[0].length && /^[#.]+$/.test(r)));
  const start = layout.mmToDots(2) + 2; // cut mark, then the end padding
  for (const x0 of [start, strip.lines - layout.mmToDots(2) - cat[0].length]) {
    cat.forEach((row, y) => [...row].forEach((c, x) => assert.equal(raster.isInk(strip.raster, x0 + x, y), c === '#')));
  }
});

// ─── Item size ───────────────────────────────────────────────────────────────

test('item size counts names and binary bytes; big items are refused before writing', () => {
  assert.equal(jobs.dynamoItemSize({ a: 'xyz', raster: new Uint8Array(100) }), 1 + 3 + 6 + 100);
  assert.throws(() => jobs.assertItemFits('strip', { raster: new Uint8Array(jobs.ITEM_SAFE_BYTES) }), jobs.ItemTooLargeError);
  assert.doesNotThrow(() => jobs.assertItemFits('strip', { raster: new Uint8Array(layout.mmToDots(layout.MAX_STRIP_MM) * 16) }), 'a full-length strip fits easily');
});

// ─── Handler with an in-memory DynamoDB ──────────────────────────────────────

const admin = { id: 'u1', telegramId: '1', status: 'approved', role: 'writer', isAdmin: true, firstName: 'Admin' };
const inventory = [
  { id: 'XL-001', category: 'xlr', number: 1, status: 'ok' },
  { id: 'XL-002', category: 'xlr', number: 2, status: 'ok' },
  { id: 'GR-001', category: 'gear', number: 1, status: 'ok', name: 'Behringer XR18' },
];

function fakeDb(t) {
  const tables = { 'kittens-inventory': new Map(inventory.map(i => [i.id, i])), 'kittens-print-jobs': new Map(), 'kittens-print-strips': new Map(), 'kittens-print-agents': new Map() };
  const keyOf = (name, key) => (name === 'kittens-print-strips' ? `${key.jobId}#${key.strip}` : key.id);
  t.mock.method(dynamo.db, 'send', async command => {
    const kind = command.constructor.name, input = command.input, table = tables[input.TableName];
    if (!table) throw new Error(`unexpected table ${input.TableName}`);
    if (kind === 'ScanCommand') return { Items: [...table.values()].map(v => structuredClone(v)) };
    if (kind === 'GetCommand') { const v = table.get(keyOf(input.TableName, input.Key)); return { Item: v && structuredClone(v) }; }
    if (kind === 'DeleteCommand') { table.delete(keyOf(input.TableName, input.Key)); return {}; }
    if (kind === 'QueryCommand') return { Items: [...table.values()].filter(v => v.jobId === input.ExpressionAttributeValues[':value']).map(v => structuredClone(v)) };
    if (kind === 'PutCommand') {
      const key = keyOf(input.TableName, input.Item), current = table.get(key);
      const fail = () => { throw Object.assign(new Error('conditional'), { name: 'ConditionalCheckFailedException' }); };
      if (input.ConditionExpression === 'attribute_not_exists(id)' && current) fail();
      if (input.ConditionExpression === 'version = :v' && current?.version !== input.ExpressionAttributeValues[':v']) fail();
      table.set(key, structuredClone(input.Item));
      return {};
    }
    throw new Error(`unexpected ${kind}`);
  });
  return tables;
}

const admin_ = (method, path, body) => print.printHandler({ requestContext: { http: { method } }, body: body === undefined ? undefined : JSON.stringify(body) }, path, admin);
const agentCall = (token, method, path, body) => print.printAgentHandler({ requestContext: { http: { method } }, headers: token ? { authorization: `Bearer ${token}` } : {}, body: body === undefined ? undefined : JSON.stringify(body) }, path);
const json = res => JSON.parse(res.body);

async function pairedAgent(name = 'Mac') {
  const token = `${name}-token-0123456789abcdef0123456789abcdef`;
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const paired = await agentCall(null, 'POST', '/print/agent/pair', { name, tokenHash });
  assert.equal(paired.statusCode, 201);
  assert.equal((await agentCall(token, 'POST', '/print/agent/claim')).statusCode, 403, 'not approved yet');
  assert.equal(json(await agentCall(token, 'GET', '/print/agent/me')).status, 'pending');
  const approved = await admin_('POST', '/print/agents/approve', { code: json(paired).code.toLowerCase() });
  assert.equal(approved.statusCode, 200);
  return token;
}

test('pairing: unknown tokens are refused, a code approves exactly one agent, revoking locks it out', async t => {
  fakeDb(t);
  assert.equal((await agentCall('nope-nope-nope-nope-nope-nope-nope-nope', 'POST', '/print/agent/claim')).statusCode, 401);
  assert.equal((await agentCall(null, 'POST', '/print/agent/pair', { tokenHash: 'short' })).statusCode, 400);
  const token = await pairedAgent();
  assert.equal(json(await agentCall(token, 'GET', '/print/agent/me')).status, 'approved');
  const agents = json(await admin_('GET', '/print/agents'));
  assert.equal(agents.length, 1);
  assert.equal(agents[0].id.length, 16, 'the UI sees a reference, not the token hash');
  assert.equal((await admin_('DELETE', `/print/agents/${agents[0].id}`)).statusCode, 200);
  assert.equal((await agentCall(token, 'POST', '/print/agent/claim')).statusCode, 401);
});

test('a job is a draft with previews until confirmed; the agent prints it and reports back', async t => {
  const tables = fakeDb(t);
  let now = Date.parse('2026-12-18T12:00:00Z');
  print.setPrintClock(() => now);
  const token = await pairedAgent();

  const created = await admin_('POST', '/print/jobs', { itemIds: ['GR-001', 'XL-002', 'XL-001'], printName: true });
  assert.equal(created.statusCode, 201);
  const { job, previews } = json(created);
  assert.equal(job.status, 'DRAFT');
  assert.deepEqual(job.items, [{ id: 'GR-001', kind: 'tag' }, { id: 'XL-002', kind: 'flag' }, { id: 'XL-001', kind: 'flag' }]);
  assert.deepEqual(job.strips.flatMap(s => s.codes), ['GR-001', 'XL-002', 'XL-001'], 'the requested order');
  assert.equal(previews.length, job.strips.length);
  assert.ok(Buffer.from(previews[0].png, 'base64').subarray(1, 4).toString() === 'PNG');
  const stored = [...tables['kittens-print-strips'].values()][0];
  assert.ok(stored.raster instanceof Uint8Array, 'rasters are stored as binary, not base64');

  assert.deepEqual(json(await agentCall(token, 'POST', '/print/agent/claim')), { job: null }, 'drafts are never printed');
  assert.equal(json(await admin_('POST', `/print/jobs/${job.id}/confirm`)).status, 'PENDING');

  const claim = json(await agentCall(token, 'POST', '/print/agent/claim'));
  assert.equal(claim.job.status, 'CLAIMED');
  assert.equal(claim.job.agentId, undefined);
  assert.equal(claim.strips.length, job.strips.length);
  assert.deepEqual(Buffer.from(claim.strips[0].raster, 'base64'), Buffer.from(stored.raster), 'the agent gets the stored raster untouched');
  assert.deepEqual(json(await agentCall(token, 'POST', '/print/agent/claim')), { job: null }, 'one job, one agent');

  for (const s of claim.strips) {
    assert.equal(json(await agentCall(token, 'POST', `/print/agent/jobs/${job.id}/strips/${s.index}`, { status: 'PRINTING' })).status, 'PRINTING');
    const done = await agentCall(token, 'POST', `/print/agent/jobs/${job.id}/strips/${s.index}`, { status: 'COMPLETED' });
    assert.equal(done.statusCode, 200);
    assert.equal((await agentCall(token, 'POST', `/print/agent/jobs/${job.id}/strips/${s.index}`, { status: 'COMPLETED' })).statusCode, 200, 'repeated reports are harmless');
  }
  const finished = json(await agentCall(token, 'POST', `/print/agent/jobs/${job.id}/finish`, {}));
  assert.equal(finished.status, 'COMPLETED');
  assert.equal(json(await agentCall(token, 'POST', `/print/agent/jobs/${job.id}/finish`, {})).status, 'COMPLETED', 'finish is idempotent');
  const again = json(await admin_('POST', `/print/jobs/${job.id}/confirm`));
  assert.equal(again.status, 'PENDING', 'a printed job can be printed again on request');
  assert.ok(again.strips.every(s => s.status === 'PENDING'), 'all of it');
  assert.equal(again.attempts, 2);
  await agentCall(token, 'POST', '/print/agent/claim');
  assert.equal((await admin_('POST', `/print/jobs/${job.id}/confirm`)).statusCode, 409, 'not while it is being printed');
  await agentCall(token, 'POST', `/print/agent/jobs/${job.id}/finish`, { error: 'printer_unreachable' });
  assert.equal((await admin_('DELETE', `/print/jobs/${job.id}`)).statusCode, 200);
  assert.equal(tables['kittens-print-strips'].size, 0, 'deleting a job removes its rasters');
});

test('a silent agent: an unstarted job returns to the queue, a job cut off mid-print becomes UNKNOWN and waits for a person', async t => {
  fakeDb(t);
  let now = Date.parse('2026-12-18T12:00:00Z');
  print.setPrintClock(() => now);
  const token = await pairedAgent();
  const other = await pairedAgent('Other');
  const { job } = json(await admin_('POST', '/print/jobs', { itemIds: ['XL-001', 'XL-002'] }));
  await admin_('POST', `/print/jobs/${job.id}/confirm`);

  json(await agentCall(token, 'POST', '/print/agent/claim'));
  now += jobs.LEASE_MS + 1;
  const reclaimed = json(await agentCall(other, 'POST', '/print/agent/claim'));
  assert.equal(reclaimed.job.id, job.id, 'nothing was sent, so another agent may take it');

  await agentCall(other, 'POST', `/print/agent/jobs/${job.id}/strips/0`, { status: 'PRINTING' });
  now += 30_000;
  assert.equal((await agentCall(other, 'POST', '/print/agent/heartbeat', { state: 'printing', jobId: job.id })).statusCode, 200);
  now += 45_000;
  assert.equal(json(await admin_('GET', `/print/jobs/${job.id}`)).job.status, 'PRINTING', 'the heartbeat kept the lease');
  now += jobs.LEASE_MS;
  const lost = json(await admin_('GET', `/print/jobs/${job.id}`)).job;
  assert.equal(lost.status, 'UNKNOWN');
  assert.equal(lost.error, 'agent_lost');
  assert.equal(lost.strips[0].status, 'UNKNOWN');
  assert.deepEqual(json(await agentCall(token, 'POST', '/print/agent/claim')), { job: null }, 'never reprinted automatically');

  // The person checks the tape and retries: the unknown strip goes again (they decided), printed ones would not.
  const retried = json(await admin_('POST', `/print/jobs/${job.id}/confirm`));
  assert.equal(retried.status, 'PENDING');
  assert.equal(retried.attempts, 2);
  assert.equal(retried.error, undefined);
});

test('a printer error before sending fails the job safely; unknown or invalid input is refused', async t => {
  fakeDb(t);
  print.setPrintClock(() => Date.parse('2026-12-18T12:00:00Z'));
  const token = await pairedAgent();
  const { job } = json(await admin_('POST', '/print/jobs', { itemIds: ['XL-001'] }));
  await admin_('POST', `/print/jobs/${job.id}/confirm`);
  json(await agentCall(token, 'POST', '/print/agent/claim'));
  assert.equal((await admin_('DELETE', `/print/jobs/${job.id}`)).statusCode, 409, 'not while an agent holds it');
  const failed = json(await agentCall(token, 'POST', `/print/agent/jobs/${job.id}/finish`, { error: 'printer_unreachable', detail: 'RFCOMM open failed' }));
  assert.equal(failed.status, 'FAILED');
  assert.equal(failed.strips[0].status, 'PENDING', 'nothing reached the tape');
  assert.equal(failed.detail, 'RFCOMM open failed');

  for (const body of [{}, { itemIds: [] }, { itemIds: ['XL-001', 'XL-001'] }, { itemIds: ['XL-001'], centerMm: 9 }, { itemIds: ['XL-001'], centerMm: 60 }, { itemIds: ['XL-001'], copies: { 'XL-001': 0 } }, { itemIds: ['XL-001'], copies: { 'XL-001': 6 } }]) {
    assert.equal((await admin_('POST', '/print/jobs', body)).statusCode, 400, JSON.stringify(body));
  }
  assert.equal((await admin_('POST', '/print/jobs', { itemIds: ['XX-404'] })).statusCode, 404);
  const twice = json(await admin_('POST', '/print/jobs', { itemIds: ['XL-002', 'GR-001'], copies: { 'XL-002': 2 }, centerMm: 10 }));
  assert.deepEqual(twice.job.items, [{ id: 'XL-002', kind: 'flag', copies: 2 }, { id: 'GR-001', kind: 'tag' }]);
  assert.deepEqual(twice.job.strips.flatMap(s => s.codes), ['XL-002', 'XL-002', 'GR-001'], 'copies print one after another');
  assert.equal((await admin_('POST', '/print/jobs', { itemIds: Array.from({ length: 101 }, (_, i) => `XL-${i}`) })).statusCode, 400);
  assert.equal((await agentCall(token, 'POST', `/print/agent/jobs/${job.id}/finish`, { error: 'bogus' })).statusCode, 400);
});
