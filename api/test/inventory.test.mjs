import assert from 'node:assert/strict';
import test from 'node:test';
import dynamo from '../dist/lib/dynamo.js';
import inventory from '../dist/handlers/inventory.js';

const admin = { id: 'u1', telegramId: '1', status: 'approved', role: 'writer', isAdmin: true, firstName: 'Admin' };
const call = (method, path, body) => inventory.inventoryHandler({ requestContext: { http: { method } }, body: body === undefined ? undefined : JSON.stringify(body) }, path, admin);

/** An in-memory table behind the AWS client boundary; `taken` codes appear only when a conditional put hits them (a concurrent writer). */
function fakeTable(t, rows = [], taken = new Set()) {
  const table = new Map(rows.map(r => [r.id, r]));
  const audit = [];
  t.mock.method(dynamo.db, 'send', async command => {
    const name = command.constructor.name, input = command.input;
    if (input.TableName === 'kittens-audit-log') { audit.push(input.Item); return {}; }
    if (name === 'ScanCommand') return { Items: [...table.values()] };
    if (name === 'GetCommand') return { Item: table.get(input.Key.id) };
    if (name === 'DeleteCommand') { table.delete(input.Key.id); return {}; }
    if (name === 'PutCommand') {
      if (input.ConditionExpression && (table.has(input.Item.id) || taken.has(input.Item.id))) {
        if (taken.delete(input.Item.id)) table.set(input.Item.id, { id: input.Item.id, category: input.Item.category, number: input.Item.number });
        throw Object.assign(new Error('conditional'), { name: 'ConditionalCheckFailedException' });
      }
      table.set(input.Item.id, input.Item);
      return {};
    }
    throw new Error(`unexpected ${name}`);
  });
  return { table, audit };
}

test('adding a series assigns consecutive codes after the category maximum', async t => {
  const { table, audit } = fakeTable(t, [{ id: 'XL-007', category: 'xlr', number: 7 }, { id: 'JK-020', category: 'jack', number: 20 }]);
  const res = await call('POST', '/inventory', { category: 'xlr', count: 3, lengthM: '5', name: '  Cordial ', status: 'ok', bogus: 1 });
  assert.equal(res.statusCode, 201);
  const created = JSON.parse(res.body);
  assert.deepEqual(created.map(i => i.id), ['XL-008', 'XL-009', 'XL-010']);
  assert.deepEqual({ ...created[0], createdAt: undefined }, { id: 'XL-008', category: 'xlr', number: 8, status: 'ok', name: 'Cordial', lengthM: 5, createdAt: undefined, createdBy: '1' });
  assert.equal(table.size, 5);
  assert.equal(audit.length, 1);
  assert.match(audit[0].summary, /^добавлено 3: XL-008, XL-009, XL-010$/);
});

test('a number taken by a concurrent add is skipped, not overwritten', async t => {
  const { table } = fakeTable(t, [], new Set(['PW-001']));
  const res = await call('POST', '/inventory', { category: 'power' });
  assert.deepEqual(JSON.parse(res.body).map(i => i.id), ['PW-002']);
  assert.equal(table.get('PW-001').status, undefined, 'the other writer\'s item is untouched');
});

test('invalid input is refused', async t => {
  fakeTable(t);
  for (const body of [{ category: 'drums' }, { category: 'xlr', count: 51 }, { category: 'xlr', count: 0 }, { category: 'xlr', status: 'stolen' }, { category: 'xlr', lengthM: -1 }, { category: 'extension', sockets: 2.5 }, { category: 'gear' }, { category: 'gear', name: '  ' }]) {
    assert.equal((await call('POST', '/inventory', body)).statusCode, 400, JSON.stringify(body));
  }
});

test('an update keeps the printed code, category, number and provenance', async t => {
  const { table, audit } = fakeTable(t, [{ id: 'XL-003', category: 'xlr', number: 3, status: 'ok', lengthM: 5, createdAt: 'then', createdBy: '9' }]);
  const res = await call('PUT', '/inventory/XL-003', { id: 'XL-999', category: 'jack', number: 999, status: 'faulty', lengthM: 5, note: 'трещит', createdBy: 'x' });
  assert.equal(res.statusCode, 200);
  const saved = table.get('XL-003');
  assert.equal(table.size, 1);
  assert.deepEqual({ ...saved, updatedAt: undefined }, { id: 'XL-003', category: 'xlr', number: 3, status: 'faulty', lengthM: 5, note: 'трещит', createdAt: 'then', createdBy: '9', updatedAt: undefined });
  assert.equal(audit[0].summary, 'status: "ok" → "faulty", note: null → "трещит"');
  assert.equal((await call('PUT', '/inventory/XL-404', { status: 'ok' })).statusCode, 404);
});

test('delete removes the item', async t => {
  const { table } = fakeTable(t, [{ id: 'GR-001', category: 'gear', number: 1, status: 'ok', name: 'XR18' }]);
  assert.equal((await call('DELETE', '/inventory/GR-001')).statusCode, 200);
  assert.equal(table.size, 0);
});
