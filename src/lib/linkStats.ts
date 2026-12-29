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
