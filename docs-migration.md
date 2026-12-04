# Frontend architecture

## State and data

- Keep API data and mutations in TanStack Query. Query keys and shared reads live in `src/lib/query/queries.ts`, with feature queries and mutations alongside them. The shared client is in `src/lib/query/client.ts`.
- Keep feature UI state in vanilla Zustand stores under `src/lib/store/`. Use `useStore(store, selector)` for a Svelte-readable slice and `queryStore()` for module-level query access. Connect overlays through `open` and `onOpenChange`. Pass presentation data through props or snippets where a reusable component needs it.
- API requests go through `src/lib/api.ts` from query and mutation functions. Presence also sends a best-effort keepalive request when leaving the page.
- The IndexedDB cache holds the current user, catalog data, accessible setlist and rehearsal lists and their detail records. It expires after a year and is invalidated on a new app version or session change. Restored data is marked stale and refreshed in the background. `offline.ts` warms the catalog and detail cache while online. The service worker caches the app shell. People management, budget, audit and presence are online-only. Writes need a connection.

## Components and styles

- Use the existing shadcn-svelte components in `src/components/ui/` for standard controls. Compose classes with `cn()` from `$lib/utils`. Follow the shared button sizing, breakpoints, loading and dialog rules in [AGENTS.md](AGENTS.md).
- Tailwind v4 maps shadcn tokens to the app's light and dark palette in `src/app.css`. Use the shared palette and context tokens. Prefer shared component styles over per-page overrides.
- Reuse the domain components for specialized views. The setlist stage and rehearsal detail share `StageView.svelte` and `StageRow.svelte`. The two planning pages share `PlanCalendar.svelte`. `AppShell.svelte` handles local emoji rendering.

## Data tables

- Use TanStack Table with the shadcn `Table` parts for tabular views such as the desktop catalog, setlist editor and admin tables. Use `createSvelteTable`, `FlexRender`, `renderComponent` and `renderSnippet` from `src/components/ui/data-table`.
- Define `ColumnDef<Row>[]` and derive the rows from query data. Keep feature-level sorting, pagination, column visibility and expansion in the feature store. Pass state getters and the corresponding change handlers to the table.
- Render headers from `getHeaderGroups()` and cells from `row.getVisibleCells()`. Keep custom drag and row handlers on the corresponding rows. The audit log uses manual pagination with query cursors.
