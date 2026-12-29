// @ts-nocheck — plain Node script (not part of the app's type-checked code)
/** Sample statistics of links.kittens.band for local work, in the shape of its Worker's `/stats` (repo kittens-links). Stable within a day. */
const SOURCES = { direct: 9, insta: 6, poster: 2 }; // the most visits a day
const CLICK_SHARE = { chat: 0.5, news: 0.25, insta: 0.3, concerts: 0.15 };

export function sampleLinkStats(days, now = Date.now()) {
  const totals = [], clicks = [];
  for (let back = 0; back < days; back++) {
    const time = now - back * 86_400_000;
    const day = new Date(time).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
    const seed = Number(day.replaceAll('-', ''));
    Object.entries(SOURCES).forEach(([source, max], s) => {
      const open = (seed * (s + 3)) % (max + 1);
      const counts = { open, ...Object.fromEntries(Object.entries(CLICK_SHARE).map(([target, share]) => [target, Math.round(open * share)])) };
      Object.entries(counts).forEach(([target, count], t) => {
        if (count) totals.push({ day, source, target, count });
        // Within the hours before `now`, so no click is in the future; the day itself may differ around midnight.
        for (let i = 0; i < count; i++) clicks.push({ at: new Date(time - (i * 37 + s * 11 + t * 2) * 60_000).toISOString(), source, target });
      });
    });
  }
  return { totals, recent: clicks.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 100) };
}
