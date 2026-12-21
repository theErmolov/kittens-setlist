import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  INVENTORY_CATEGORIES, INVENTORY_STATUSES, activeFilterCount, compareInventory, sortInventory, emptyInventoryFilter, filterInventory, inventoryFacets, kindCategory, inputToFields, inventoryCode, itemToInput, labelText, matchesInventoryQuery, nextCodes, parseLength,
} from '../src/lib/inventory.ts';

const item = (category, number, extra = {}) => ({ id: inventoryCode(category, number), category, number, status: 'ok', createdAt: '', createdBy: '', ...extra });

test('frontend categories, prefixes and statuses match the API and the shared types', () => {
  const api = fs.readFileSync(new URL('../api/src/lib/inventory.ts', import.meta.url), 'utf8');
  const prefixes = Object.fromEntries([...api.matchAll(/(\w+): '([A-Z]{2})'/g)].map(m => [m[1], m[2]]));
  assert.deepEqual(Object.fromEntries(INVENTORY_CATEGORIES.map(c => [c.id, c.prefix])), prefixes);
  assert.equal(new Set(Object.values(prefixes)).size, INVENTORY_CATEGORIES.length, 'prefixes are unique');
  const types = fs.readFileSync(new URL('../src/lib/types.ts', import.meta.url), 'utf8');
  const union = name => new RegExp(`export type ${name} = ([^;]+);`).exec(types)[1].match(/'([a-z]+)'/g).map(s => s.slice(1, -1));
  assert.deepEqual(new Set(union('InventoryCategory')), new Set(INVENTORY_CATEGORIES.map(c => c.id)));
  assert.deepEqual(union('InventoryStatus'), [...INVENTORY_STATUSES]);
});

test('codes are prefix + three-digit number and labels carry the kitten mark', () => {
  assert.equal(inventoryCode('xlr', 14), 'XL-014');
  assert.equal(inventoryCode('usb', 1234), 'US-1234');
  assert.equal(labelText(item('jack', 3)), '🐱 JK-003');
});

test('next codes continue after the highest number of that category only', () => {
  const items = [item('xlr', 1), item('xlr', 7), item('jack', 30)];
  assert.deepEqual(nextCodes(items, 'xlr', 3), ['XL-008', 'XL-009', 'XL-010']);
  assert.deepEqual(nextCodes(items, 'power', 1), ['PW-001']);
});

test('search finds codes however they are typed, including a Russian keyboard layout', () => {
  const xl14 = item('xlr', 14, { name: 'Cordial', note: 'синий' }), jk14 = item('jack', 14), xl4 = item('xlr', 4);
  const hits = q => [xl14, jk14, xl4].filter(i => matchesInventoryQuery(i, q)).map(i => i.id);
  for (const q of ['xl14', 'XL-014', 'xl 14', 'чд14']) assert.deepEqual(hits(q), ['XL-014'], q);
  assert.deepEqual(hits('14'), ['XL-014', 'JK-014']);
  assert.deepEqual(hits('xl'), ['XL-014', 'XL-004']);
  assert.deepEqual(hits('cord'), ['XL-014']);
  assert.deepEqual(hits('си'), ['XL-014'], 'letters that start no prefix search the text');
  assert.deepEqual(hits(''), ['XL-014', 'JK-014', 'XL-004']);
});

test('items sort by category order, then number', () => {
  const sorted = [item('gear', 1), item('jack', 2), item('xlr', 10), item('xlr', 2)].sort(compareInventory).map(i => i.id);
  assert.deepEqual(sorted, ['XL-002', 'XL-010', 'JK-002', 'GR-001']);
});

test('dialog input keeps only the chosen category attributes and validates numbers', () => {
  const input = { category: 'extension', status: 'ok', name: ' Brennenstuhl ', lengthInput: '1,5', kind: 'C13', socketsInput: '3', note: '' };
  assert.deepEqual(inputToFields(input), { status: 'ok', name: 'Brennenstuhl', lengthM: 1.5, sockets: 3 });
  assert.deepEqual(inputToFields({ ...input, category: 'mic' }), { status: 'ok', name: 'Brennenstuhl' });
  assert.deepEqual(inputToFields({ ...input, category: 'jack', kind: 'angled' }), { status: 'ok', name: 'Brennenstuhl', lengthM: 1.5, kind: 'angled' });
  assert.deepEqual(inputToFields({ ...input, category: 'stand', kind: 'C13' }), { status: 'ok', name: 'Brennenstuhl' }, 'a kind of another category is dropped');
  assert.equal(inputToFields({ ...input, category: 'gear', name: ' ' }), 'nameRequired');
  assert.equal(inputToFields({ ...input, lengthInput: 'long' }), 'invalidLength');
  assert.equal(inputToFields({ ...input, socketsInput: '2.5' }), 'invalidSockets');
  assert.equal(parseLength('0'), NaN);
  const back = itemToInput(item('power', 2, { lengthM: 1.5, kind: 'C13' }));
  assert.deepEqual(inputToFields(back), { status: 'ok', lengthM: 1.5, kind: 'C13' });
});

const gear = [
  item('xlr', 1, { lengthM: 10 }), item('xlr', 2, { lengthM: 10 }), item('xlr', 3, { lengthM: 5, status: 'faulty' }),
  item('jack', 1, { lengthM: 3, kind: 'straight' }), item('jack', 2, { lengthM: 3, kind: 'angled' }), item('jack', 3, { lengthM: 6, kind: 'angled' }),
  item('stand', 1, { kind: 'mic' }), item('stand', 2, { kind: 'speaker' }), item('gear', 1, { name: 'XR18' }),
];
const filter = patch => ({ ...emptyInventoryFilter(), ...patch });
const ids = f => filterInventory(gear, filter(f)).map(i => i.id);
const facet = (f, key) => Object.fromEntries(inventoryFacets(gear, filter(f))[key].map(v => [v.value, v.count]));

test('facets combine with AND, values within a facet with OR', () => {
  assert.deepEqual(ids({ group: 'cables', lengths: [10, 6] }), ['XL-001', 'XL-002', 'JK-003']);
  assert.deepEqual(ids({ group: 'cables', categories: ['jack'], kinds: ['angled'], lengths: [3] }), ['JK-002']);
  assert.deepEqual(ids({ statuses: ['faulty'] }), ['XL-003']);
  assert.deepEqual(ids({ query: 'xl', lengths: [10] }), ['XL-001', 'XL-002']);
});

test('facet counts tell what ticking a value would show, ignoring that facet itself', () => {
  assert.deepEqual(facet({}, 'groups'), { cables: 6, stand: 2, gear: 1 }, 'groups nothing has are left out');
  assert.deepEqual(facet({ group: 'cables', lengths: [10] }, 'groups'), { cables: 6, stand: 2, gear: 1 }, 'group counts ignore the group\'s own properties');
  assert.deepEqual(facet({ group: 'cables' }, 'categories'), { xlr: 3, jack: 3 });
  assert.deepEqual(facet({ group: 'cables', categories: ['jack'] }, 'lengths'), { 3: 2, 6: 1 });
  assert.deepEqual(Object.keys(facet({ group: 'cables' }, 'lengths')), ['3', '5', '6', '10']);
  assert.deepEqual(facet({ group: 'cables', lengths: [10] }, 'categories'), { xlr: 2 }, 'types without 10 m cables are hidden');
  assert.deepEqual(facet({ group: 'cables', lengths: [10], categories: ['jack'] }, 'categories'), { xlr: 2, jack: 0 }, 'a chosen value stays even at zero');
  assert.deepEqual(facet({ statuses: ['faulty'] }, 'statuses'), { ok: 8, faulty: 1 });
  assert.deepEqual(facet({}, 'lengths'), {}, 'length waits for a group');
  assert.deepEqual(facet({ group: 'stand' }, 'lengths'), {}, 'stands have no length');
});

test('plug and stand types are offered only for a single category in scope', () => {
  assert.equal(kindCategory({ group: 'cables', categories: [] }), null);
  assert.equal(kindCategory({ group: 'cables', categories: ['xlr'] }), null, 'XLR has no kinds');
  assert.equal(kindCategory({ group: 'cables', categories: ['jack'] })?.id, 'jack');
  assert.equal(kindCategory({ group: 'stand', categories: [] })?.id, 'stand');
  assert.deepEqual(facet({ group: 'cables', categories: ['jack'] }, 'kinds'), { straight: 1, angled: 2 });
  assert.deepEqual(facet({ group: 'stand' }, 'kinds'), { mic: 1, speaker: 1 });
  assert.deepEqual(facet({ group: 'cables' }, 'kinds'), {});
  assert.equal(activeFilterCount(filter({ group: 'cables', lengths: [3, 6], query: 'x' })), 3);
});

test('the list sorts by code, or newest first to find what was just added', () => {
  const items = [
    { id: 'XL-002', category: 'xlr', number: 2, createdAt: '2026-12-20T10:00:00Z' },
    { id: 'GR-001', category: 'gear', number: 1, createdAt: '2026-12-21T09:00:00Z' },
    { id: 'XL-001', category: 'xlr', number: 1, createdAt: '2026-12-18T10:00:00Z' },
    { id: 'XL-003', category: 'xlr', number: 3, createdAt: '2026-12-21T09:00:00Z' },
  ];
  assert.deepEqual(sortInventory(items, 'code').map(i => i.id), ['XL-001', 'XL-002', 'XL-003', 'GR-001']);
  assert.deepEqual(sortInventory(items, 'recent').map(i => i.id), ['GR-001', 'XL-003', 'XL-002', 'XL-001'], 'same moment: later code first');
});
