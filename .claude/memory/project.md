---
name: kittens_setlist_project
description: Current project behavior and implementation notes
type: project
---

## Access and data

- Approved admins and writers can access rehearsals. Approved readers can edit their own private notes and notification preferences. Stage views also support guests. Budget and audit are admin-only.
- The budget UI lives at `/admin/budget` and the API remains under `/budget`. Amounts are integer EUR cents. The budget helpers live in `src/lib/utils.ts` and expense receipts use presigned S3 URLs.
- Catalog archiving hides songs from the default catalog and new setlist song picks. Existing setlist snapshots keep their copies. Rehearsal requests hydrate song details and progress from the relevant catalog songs and setlists.

## Presence and polling

- `src/lib/presence.ts` sends a heartbeat every 20 seconds in visible tabs. It uses a per-tab ID and rooms named `backlog`, `setlist:<id>` or `rehearsal:<id>`. The setlist editor and stage share a room. DynamoDB stores these records in `kittens-presence-v2` with a 90-second TTL. Leaving the page attempts to remove the record immediately.
- A successful heartbeat with no other writer/admin or approved same-user tab counts as solo. Failed heartbeats leave data polling enabled. The admin nav indicators for catalog and setlists represent whether anyone else is present.
- The catalog polls at 10 seconds for writers and admins and 50 seconds for readers. The editor uses 3 and 15 seconds respectively. Both suppress periodic data reads when solo. The editor also pauses polling when the event started more than a day ago.
- The stage and rehearsal detail page use `src/lib/query/presencePolling.ts`. They fetch every 2 seconds when collaboration is detected and every 60 seconds when solo. They skip hidden tabs and refresh immediately on returning or reconnecting. The stage's live updates toggle overrides its default of turning off after two days. Rehearsal polling skips saves and drags in progress, and the minute refresh picks up changes made in other views.
- For browser verification, use two tabs on the same resource. Allow a heartbeat cycle for the first tab to notice the second tab.

## Set ordering

The sort in `src/lib/subsetSort.ts` excludes vocals. For each musician, adjacent songs cost one change when their instrument differs. One skipped song also costs one, even if the musician returns to the same instrument. Two or more skipped songs cost zero. Keep this distinction when adjusting the heuristic.

Use `src/lib/setlistLayout.ts` for persisted row order and `src/lib/store/setlistEditor.ts` for drag and quick-set actions. Preserve legacy layouts without header positions.

## Inventory

- Band gear lives at `/admin/inventory` (admin-only UI and API, `/inventory`, table `kittens-inventory`). The key is the printed label code: a 2-letter category prefix + per-category number (`XL-014`); the label reads `🐱 XL-014`, cables get a flag with the code on both ends.
- Categories are fixed in code (`src/lib/inventory.ts`, prefixes mirrored in `api/src/lib/inventory.ts`, a test checks parity) with per-category fields (length, sockets, and a `kind`: plug type for cables, what a stand holds). Only gear we have many look-alike pieces of gets its own prefix (cables, MC mics, ST stands, CH USB chargers — no extra fields, the name says fast/slow); one-of-a-kind gear shares `GR` and must have a name (mixer, router, pedals, DI, guitars…). Small percussion and accessories are not numbered: their bag is one GR item. Code, category and number never change after creation; new numbers continue after the category's highest one, so prefer the «Списан» status over deleting.
- Inventory is kept in the offline query cache so gear can be looked up at a venue without a connection.
- The inventory filter is faceted (`inventoryFacets` / `filterInventory` in `src/lib/inventory.ts`): a group first (cables, mics, stands, chargers, single gear), then only its properties — cable type, length (from the data, only after a group is chosen), plug/stand type (only for a single category in scope) — and status. OR within a facet, AND across; counts ignore the facet's own selection. Sidebar on mid/big, `FilterDrawer` on small; chosen values show as removable chips.
- Label printing (2026-12-18): Brother PT-P300BT via a Mac agent, see docs/printing.md. Every label carries the cat logo (owner's decision: the cat is the band's mark, not a category icon) + the code in JetBrains Mono Bold; cables get flags, other gear tags with an optional name. The printer is paired with the owner's Mac as `PT-P300BT3798`; the stock tape is 12 mm laminated TZe. The real print path (agent → upstream driver → printer) was verified with a test print against the local API.

## Links page statistics

- `/admin/links` (admin-only) shows visits and clicks of the public page links.kittens.band, a separate repo (`kittens-links`, Cloudflare Worker + D1). It stores the exact time, source and button of each visit or click (owner's decision) and nothing about the visitor: no cookies, IPs or IDs, so there is no consent banner. Keep it that way.
- `?from=<mark>` names the source; without it the source is `direct` (the printed business cards carry the bare address, mixed with unmarked links on purpose).
- `GET /link-stats` in the API proxies the Worker's `/stats` with a shared token: `LINK_STATS_TOKEN` in this repo's GitHub secrets equals the Worker secret `STATS_TOKEN`. Change both together. With `VITE_DEV_MOCK=1` the local API serves samples from `api/dev/link-stats.mjs`; keep their shape equal to the Worker's `/stats`.
