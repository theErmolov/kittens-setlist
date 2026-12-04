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
