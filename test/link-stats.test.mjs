import assert from 'node:assert/strict';
import test from 'node:test';
import { axisTicks, buildLinkCharts, LINK_TARGETS, OTHER_SOURCES, summarizeLinkHits } from '../src/lib/linkStats.ts';
import { sampleLinkStats } from '../api/dev/link-stats.mjs';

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

test('the local samples have the shape the page reads, and no click in the future', () => {
  const now = Date.parse('2026-12-30T12:00:00Z');
  const { totals, recent } = sampleLinkStats(30, now);
  const { total, days } = summarizeLinkHits(totals);
  assert.ok(total.open > total.chat && total.chat > 0);
  assert.ok(days.length > 7 && days.length <= 30);
  assert.ok(recent.length > 0 && recent.length <= 100);
  assert.ok(recent.every(c => Date.parse(c.at) <= now && LINK_TARGETS.includes(c.target)));
});

test('charts cover every day of the period in Munich time, across the clock change', () => {
  const now = Date.parse('2026-10-26T23:30:00Z'); // already the 27th in Munich, two days after summer time ended
  const { days, sources, targets } = buildLinkCharts([
    { day: '2026-10-27', source: 'insta', target: 'open', count: 2 },
    { day: '2026-10-25', source: 'direct', target: 'open', count: 5 },
    { day: '2026-10-25', source: 'direct', target: 'chat', count: 3 },
    { day: '2026-01-01', source: 'direct', target: 'open', count: 99 },
  ], 4, now);
  assert.deepEqual(days, ['2026-10-24', '2026-10-25', '2026-10-26', '2026-10-27']);
  assert.deepEqual(sources, [{ key: 'direct', slot: 1, values: [0, 5, 0, 0] }, { key: 'insta', slot: 2, values: [0, 0, 0, 2] }]);
  assert.deepEqual(targets.map(s => [s.key, s.slot]), [['chat', 1], ['news', 2], ['insta', 3], ['concerts', 4]]);
  assert.deepEqual(targets[0].values, [0, 3, 0, 0]);
});

test('sources beyond eight colours become one series without losing visits', () => {
  const hits = Array.from({ length: 12 }, (_, i) => ({ day: '2026-12-30', source: `s${i}`, target: 'open', count: i + 1 }));
  const { sources } = buildLinkCharts(hits, 7, Date.parse('2026-12-30T12:00:00Z'));
  assert.equal(sources.length, 8);
  assert.equal(sources.at(-1).key, OTHER_SOURCES);
  assert.equal(sources.reduce((sum, s) => sum + s.values.at(-1), 0), 78);
});

test('axis marks are whole numbers that reach the maximum', () => {
  assert.deepEqual(axisTicks(0), [0, 1]);
  assert.deepEqual(axisTicks(3), [0, 1, 2, 3]);
  assert.deepEqual(axisTicks(17), [0, 5, 10, 15, 20]);
  assert.deepEqual(axisTicks(340), [0, 100, 200, 300, 400]);
});
