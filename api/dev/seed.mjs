// @ts-nocheck — plain Node script (not part of the app's type-checked code)
// Turns the dev data (a snapshot of the real data in dev/mock-data.json, or the built-in samples) into the items of every table.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as sample from './sample-data.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const DEV_TOKEN = 'dev-mock';

function loadData() {
  const file = join(here, 'mock-data.json');
  if (existsSync(file)) return { source: 'snapshot', ...JSON.parse(readFileSync(file, 'utf8')) };
  return {
    source: 'samples', me: sample.sampleMe, users: sample.sampleUsers, musicians: sample.sampleMusicians, songs: sample.sampleSongs,
    setlists: sample.sampleSetlists, rehearsals: sample.sampleRehearsals, audit: sample.sampleAudit, budget: sample.sampleBudget,
  };
}

/** `{ table: items[] }` plus a description of where the data came from. */
export function buildSeed() {
  const data = loadData();
  // The dev user is always an admin, so every page (incl. /admin) can be seen; the real account in a snapshot may not be one.
  const me = { ...data.me, isAdmin: true, status: 'approved' };
  const people = new Map();
  for (const user of [me, ...data.users]) people.set(user.id, { ...user, telegramId: String(user.telegramId ?? user.id), ...(user.id === me.id ? { isAdmin: true } : {}) });
  // Band musicians that no user account covers (the people table holds both).
  const names = new Set([...people.values()].map(p => p.musicianName).filter(Boolean));
  for (const m of data.musicians) {
    if (people.has(m.id) || names.has(m.name)) continue;
    const { name, ...rest } = m;
    people.set(m.id, { ...rest, id: m.id, musicianName: name });
  }
  const now = new Date().toISOString();
  return {
    source: data.source,
    meTelegramId: String(me.telegramId ?? me.id),
    items: {
      'kittens-people': [{ id: '__people_control__', activeStore: 'people', mutationsLocked: false, updatedAt: now }, ...people.values()],
      'kittens-sessions': [{ token: DEV_TOKEN, telegramId: String(me.telegramId ?? me.id), expiresAt: Math.floor(Date.now() / 1000) + 10 * 365 * 86400 }],
      'kittens-songs': data.songs,
      'kittens-setlists': data.setlists,
      'kittens-rehearsals': data.rehearsals,
      'kittens-budget': data.budget,
      'kittens-inventory': data.inventory?.length ? data.inventory : sample.sampleInventory,
      'kittens-audit-log': data.audit.map(a => ({ pk: 'audit', ...a })),
    },
  };
}
