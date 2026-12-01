import type { Setlist, SetlistSummary } from './types.js';

/** A list item: the setlist's own fields without its entries (each embeds a full song copy), plus what the list pages show about them. */
export function summarizeSetlist(setlist: Setlist): SetlistSummary {
  const { entries, subsets: _subsets, ...meta } = setlist;
  const songIds = entries.flatMap(e => (e.songId ? [e.songId] : []));
  const totalMinutes = entries.reduce((n, e) => n + (e.breakMinutes ?? (e.songId ? (e.song?.lengthMinutes ?? 5) : 0)), 0);
  return { ...meta, songIds, songCount: songIds.length, totalMinutes };
}
