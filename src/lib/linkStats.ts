import type { LinkHit } from './types';

/** The buttons of links.kittens.band, in page order; `open` is a page view. */
export const LINK_TARGETS = ['open', 'chat', 'news', 'insta', 'concerts'] as const;
export type LinkTarget = (typeof LINK_TARGETS)[number];
export type LinkTotals = Record<LinkTarget, number>;
export interface LinkStatsRow { key: string; totals: LinkTotals }

/** Opened without `?from=`: the business cards and every unmarked link. */
export const DIRECT_SOURCE = 'direct';

const zero = (): LinkTotals => ({ open: 0, chat: 0, news: 0, insta: 0, concerts: 0 });

function groupBy(hits: LinkHit[], keyOf: (hit: LinkHit) => string): LinkStatsRow[] {
  const groups = new Map<string, LinkTotals>();
  for (const hit of hits) {
    if (!LINK_TARGETS.includes(hit.target as LinkTarget)) continue;
    const key = keyOf(hit);
    const totals = groups.get(key) ?? zero();
    totals[hit.target as LinkTarget] += hit.count;
    groups.set(key, totals);
  }
  return [...groups].map(([key, totals]) => ({ key, totals }));
}

/** Overall totals, sources by page views (busiest first) and days (newest first). */
export function summarizeLinkHits(hits: LinkHit[]) {
  return {
    total: groupBy(hits, () => 'total')[0]?.totals ?? zero(),
    sources: groupBy(hits, h => h.source).sort((a, b) => b.totals.open - a.totals.open || a.key.localeCompare(b.key)),
    days: groupBy(hits, h => h.day).sort((a, b) => b.key.localeCompare(a.key)),
  };
}

/** Sources beyond the chart's colours are drawn as one series. The space keeps it apart from real `?from=` marks. */
export const OTHER_SOURCES = 'other sources';
const MAX_SERIES = 8;

/** One chart series: a value for every day of the period, oldest first. `slot` is its fixed colour (1–8). */
export interface LinkSeries { key: string; slot: number; values: number[] }

const munichDay = (time: number) => new Date(time).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

/** Page views by source and clicks by button for each of the last `count` days, days without hits included. */
export function buildLinkCharts(hits: LinkHit[], count: number, now = Date.now()): { days: string[]; sources: LinkSeries[]; targets: LinkSeries[] } {
  const today = Date.parse(munichDay(now)); // UTC midnight of the Munich date, so stepping by 24 h never skips a day
  const days = Array.from({ length: count }, (_, i) => new Date(today - (count - 1 - i) * 86_400_000).toISOString().slice(0, 10));
  const indexOf = new Map(days.map((day, i) => [day, i]));
  const series = (keys: string[], keyOf: (hit: LinkHit) => string | undefined): LinkSeries[] => {
    const result = keys.map((key, i) => ({ key, slot: i + 1, values: days.map(() => 0) }));
    for (const hit of hits) {
      const index = indexOf.get(hit.day), row = result.find(s => s.key === keyOf(hit));
      if (row && index !== undefined) row.values[index] += hit.count;
    }
    return result;
  };

  // `direct` always has the first colour; the others go by name, so their colours do not depend on who leads.
  const marked = summarizeLinkHits(hits).sources.filter(s => s.key !== DIRECT_SOURCE && s.totals.open > 0).map(s => s.key);
  const fits = marked.length < MAX_SERIES;
  const named = (fits ? marked : marked.slice(0, MAX_SERIES - 2)).sort((a, b) => a.localeCompare(b));
  const sourceKeys = [DIRECT_SOURCE, ...named, ...(fits ? [] : [OTHER_SOURCES])];
  return {
    days,
    sources: series(sourceKeys, h => (h.target !== 'open' ? undefined : sourceKeys.includes(h.source) ? h.source : OTHER_SOURCES)),
    targets: series(LINK_TARGETS.filter(target => target !== 'open'), h => h.target),
  };
}

/** Whole-number axis marks from 0 up to at least `max`: at most five. */
export function axisTicks(max: number): number[] {
  let step = 1;
  for (let power = 1; Math.ceil(max / step) > 4; power *= 10) {
    step = [1, 2, 5].map(n => n * power).find(n => Math.ceil(max / n) <= 4) ?? step;
  }
  return Array.from({ length: Math.max(Math.ceil(max / step), 1) + 1 }, (_, i) => i * step);
}
