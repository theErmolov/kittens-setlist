import assert from 'node:assert/strict';
import test from 'node:test';
import { summarizeSetlist } from '../dist/lib/setlist-summary.js';

test('a summary drops entries and subsets but keeps what the lists show', () => {
  const summary = summarizeSetlist({
    id: 's1', name: 'Show', date: '2026-12-01', startTime: '19:00', vibe: true, comment: 'Note',
    subsets: [{ id: 'a', name: 'Set A', order: 0 }],
    entries: [
      { order: 0, songId: 'x', song: { id: 'x', lengthMinutes: 4 } },
      { order: 1, breakMinutes: 10 },
      { order: 2, songId: 'y', song: { id: 'y' } },
    ],
  });
  assert.deepEqual(summary, { id: 's1', name: 'Show', date: '2026-12-01', startTime: '19:00', vibe: true, comment: 'Note', songIds: ['x', 'y'], songCount: 2, totalMinutes: 19 });
});
