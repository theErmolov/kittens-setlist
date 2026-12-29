import assert from 'node:assert/strict';
import test from 'node:test';
import { summarizeLinkHits } from '../src/lib/linkStats.ts';

test('link hits add up overall, by source (busiest first) and by day (newest first)', () => {
  const { total, sources, days } = summarizeLinkHits([
    { day: '2026-12-30', source: 'insta', target: 'open', count: 2 },
    { day: '2026-12-31', source: 'direct', target: 'open', count: 5 },
    { day: '2026-12-31', source: 'direct', target: 'chat', count: 3 },
    { day: '2026-12-31', source: 'insta', target: 'chat', count: 1 },
    { day: '2026-12-31', source: 'insta', target: 'removed-button', count: 9 },
  ]);
  assert.deepEqual(total, { open: 7, chat: 4, news: 0, insta: 0, concerts: 0 });
  assert.deepEqual(sources.map(s => [s.key, s.totals.open, s.totals.chat]), [['direct', 5, 3], ['insta', 2, 1]]);
  assert.deepEqual(days.map(d => [d.key, d.totals.open, d.totals.chat]), [['2026-12-31', 5, 4], ['2026-12-30', 2, 0]]);
});

test('no hits give zero totals and no rows', () => {
  assert.deepEqual(summarizeLinkHits([]), { total: { open: 0, chat: 0, news: 0, insta: 0, concerts: 0 }, sources: [], days: [] });
});
