# Музыкальные Котятки — Setlist App

Band setlist manager. SvelteKit SPA + AWS Lambda + DynamoDB.

## Publishing and deployments

- **Run `git commit` or `git push` only when the user's current message explicitly authorizes it.**
- Deploy the frontend and backend only through GitHub Actions. Changes on `main` trigger the applicable workflows according to their path filters. The workflows also support manual runs in GitHub Actions. Keep `sam build` and `sam deploy` in the backend workflow.
- The owner can run explicitly authorized one-off data migrations from their own machine. Follow the migration script's instructions. Application and infrastructure releases still go through Actions.

## Project context

Read [project notes](.claude/memory/project.md) and [project preferences](.claude/memory/feedback.md) at the start of each session. See the [README](README.md) for local setup, [TESTING.md](TESTING.md) for verification, and [docs-migration.md](docs-migration.md) for architecture.

## Tech stack

- **Svelte 5** runes mode. Use `$derived` and `$effect` for derived values and side effects. Avoid legacy `$:`.
- **State** goes through TanStack Query for backend data and vanilla Zustand stores for UI state. Consume stores via `useStore` from `$lib/store/bridge`. Keep feature UI state out of component-local `$state` and avoid prop drilling. Use query functions and mutations for API calls.
- **SvelteKit** uses `@sveltejs/adapter-static` with `200.html` as the SPA fallback. The API uses API Gateway, Node.js 26 Lambda on arm64, and DynamoDB. Infrastructure is defined in [template.yaml](template.yaml).
- **UI** uses shadcn-svelte and Tailwind v4 with tokens in `src/app.css`.
- **Always guard `localStorage` access with `browser` from `$app/environment`.**

## Base path gotcha

The app is served at the domain root on CloudFront (`paths.base` is empty).
- `href` attributes **must** use `import { base } from '$app/paths'` + `href="{base}/route"`
- `goto()` is base-aware; `redirect()` is not — use `` `${base}/route` ``

## Emoji — MANDATORY RULE

All emoji render as Google Noto Color Emoji SVGs (self-hosted in `static/emoji/`, named by Unicode codepoint e.g. `1f3b8.svg`). A `MutationObserver` in `src/components/shared/AppShell.svelte` uses `@twemoji/api` to replace emoji text with `<img>` tags pointing to local SVGs.

**Every emoji used anywhere in the UI must have its SVG pre-downloaded. Missing SVGs produce 404s. Whenever you add or change an emoji in any `.svelte` or `.ts` file, run this immediately:**

```bash
curl -o static/emoji/{codepoint}.svg \
  "https://raw.githubusercontent.com/googlefonts/noto-emoji/main/2D/svg/emoji_u{codepoint}.svg"
```

Find the codepoint from the emoji character (e.g. `U+1F3B8` → `1f3b8`). Drop variation selectors (`U+FE0F`).

## Colours — MANDATORY RULE

**Never hard-code a colour** (hex, `rgb()`, `hsl()`, `bg-[#…]`, `style="color: …"`) in a `.svelte`/`.ts` file — `test/no-hardcoded-colors.test.mjs` fails on it (only the SVG artwork in `LogoCat`/`TelegramIcon` is exempt). All colours are tokens in `src/app.css`, in two layers (documented in its header): the **palette** (`--palette-<role>-{solid,on-solid,soft,ink,border}` for primary, secondary, success, warning, danger, info, neutral, violet) and **context tokens** that reference it (`--vibe-*`, `--stage-*`, `--pct-*`, `--category-*`, `--set-*`, `--break-*`, `--table-*`, `--lyrics-*`, …).
- Use the Tailwind utilities generated from them: `bg-success-soft text-success-ink`, `bg-vibe-on-bg`, `border-category-top-border`, `text-set-accent`.
- A translucent token over a surface (set rows, break rows, stage-coloured cells) is the `tint-<token>` utility (`tint-set-header-bg`, `tint-break-bg`, `tint-stage-ready-bg`; add `tint-on-bg` when it sits on the page background) — never a hand-written gradient.
- Need a new colour? Add a context token **in both themes** (`:root, [data-theme="light"]` and `[data-theme="dark"]`, or the shared block when it is identical) plus its `--color-*` line in `@theme inline`; reference a palette value when one fits, a literal only when the context has its own.
- Do not fight the shadcn kit with `!`, `dark:` duplicates or `[&>td]:` overrides: fix the component in `src/components/ui` once (it is our code).

## Screen sizes (breakpoints)

Three tiers matching real devices, defined once as theme variables in `src/app.css` (`--breakpoint-mid: 1025px`, `--breakpoint-big: 1367px`): **small** (phones and iPads in portrait; bottom action bars, compact two-line rows), **mid** (iPads in landscape and small laptops; top bar, rows still compact, time column hidden) and **big** (desktop).
- Tailwind: `max-mid:` (small only), `mid:` / `min-mid:` (mid and up), `max-big:` (small + mid), `big:` / `min-big:`; the `compact:` variant means small or very short screens.
- JS: `below('mid')` / `below('big')` from `$lib/breakpoints` (reads the same theme variables). Never hard-code widths like 700/1024, and never use Tailwind's default `sm:`/`md:`/`lg:` or `max-[Npx]:`/`min-[Npx]:` variants or `@media (max-width: …)` — only the tiers above (`@media (width < theme(--breakpoint-mid))` in CSS).

## UI standards — apply to every new page and form

Before implementing UI, inspect the closest existing page/form and reuse its components, styles, helpers, and interaction patterns. UI consistency is part of feature completion; do not wait for a separate polish request. The references below define the default for new UI, not permission to restyle unrelated existing screens.

- **Button size — one size everywhere:** every button-like control (shadcn `Button`, `IconButton`, `Toggle`/`ToggleGroup` items, `Select` triggers) and every `Input` is exactly 40px tall (`h-10`; icon buttons 40×40). Never override height/size per page (`h-auto`, `h-8`, `size-8`, vertical padding to resize…). The sizes are defined once in `src/components/ui/{button,toggle,select,input}`. Primary list-page actions use the default `Button` (purple, semibold text); icon-only actions use `IconButton` with a tooltip. Badges, progress segments and table cells are not buttons and keep their own sizes.
- **Button spacing:** buttons in a row/group are always 8px apart (`gap-2`), in the top nav, the page-controls bar and every toolbar.
- **Typography and colours:** use the app fonts declared in `src/app.html` and the CSS tokens in `src/app.css`. Explicitly match form-control typography to the reference control; browser defaults can differ from surrounding text. Do not invent a feature-specific font, button scale, or colour palette.
- **Page structure:** the selected navigation item already names a top-level list page. Do not repeat that name as a visible heading (e.g. Setlists/Rehearsals or an admin subsection). Keep meaningful detail, section, and modal headings. Follow the existing top navigation and mobile action bar for list creation. Hide creation controls when the user cannot create. The setlist and rehearsal lists use the same full-width calendar layout. The admin shell uses the shared `page-shell` class.
- **Loading:** use `$components/shared/LoadingCat.svelte` for page and content loading. It centers the indicator below app navigation by default and supports inline placement inside a section. Preserve the translated status, reduced-motion support and explicit saving or uploading feedback. Check loaders inside tables, admin sections and mobile layouts.
- **Forms:** show fields users need to make a decision. Infer technical settings such as timezone when possible. Do not add optional fields merely because the data model supports them. Reuse the nearest established modal layout, action order, spacing, validation, disabled/busy behavior, and dismissal behavior. Maintain associated labels and keyboard access.
- **Modal consistency:** use `src/components/backlog/SongEditModal.svelte` (built on shadcn `Dialog`) as the reference for song and rehearsal dialogs. Match its `var(--surface)` panel, 1px `var(--border)` outline, 16px desktop corners, 1.2rem/700 title, muted uppercase field labels (`.82rem`, weight 600, `.04em` letter spacing), 1rem normal-case app-font controls with `var(--bg)` background, `var(--text)` text, 9px padding and 7px corners, and primary/secondary button colors, weight, and sizing. When labels wrap controls, explicitly reset control text styling so uppercase/weight/tracking do not leak into entered values. On mobile, dialogs fill the viewport edge to edge and text inputs stay at least 16px. Form-specific widths may differ to fit their content. Before finishing a form, compare labels, control text, colors, spacing, and buttons with the reference at desktop and mobile sizes in light and dark themes.
- **Dates:** avoid ambiguous numeric date displays. Use the app's localized `formatDate` helper for display; where an explicit numeric entry is needed, use `DD.MM.YYYY` plus a calendar picker as in `RehearsalForm.svelte`. Store dates as ISO values. Keep input text at least 16px on mobile to avoid focus zoom.
- **Lists and pickers:** reuse existing sorting/filtering helpers and show distinguishing context (e.g. event date next to its name). Match catalog song ordering, including English artists before Russian artists. Use explicit action labels: “Select all” / “Выбрать все” and “Choose not ready” / its translation, rather than a state name on a selection action. Defaults should follow the user's likely next action while preserving explicit choices and existing edit values.
- **Scope:** a rule for a picker applies to that picker. Do not change the source list, shared data, other pages, or role visibility as a side effect. Check both the requested surface and the existing surface it reuses.
- **Language and permissions:** provide Russian and English copy through the existing translation stores. Match existing role gates in both the UI and API; visibility and write access are deliberate product decisions.
- **Before calling UI complete:** compare the new page and form with their reference at desktop and mobile widths, in light/dark themes, and in loading/empty/error/busy states. Check button typography/spacing, heading duplication, date display, ordering, defaults, and permission gates. Run `npm run check` and an appropriate build; state clearly when visual browser verification was unavailable.

### Rehearsal-specific decisions

- The calendar is one shared component (`PlanCalendar`) on both the setlists and rehearsals pages: days show setlist emoji and, for users with rehearsal access, rehearsal start-time chips. Busy days use a `+N` overflow count. Clicking a day selects it (state in `calendarStore`, shared by both pages) and filters the page's list; if the day only has items of the other kind, the app switches to that page.
- The calendar sits to the left of the list and above it on mobile. By default no day is selected and the list shows "Ближайшие" (upcoming rehearsals). Selecting a day shows that day's rehearsals. The clear-selection button in the calendar header returns to the upcoming list. Calendar days are coloured by time (past muted, today highlighted).
- Rehearsals are available to admins and writers. Linked-event participants include guests, not just permanent band musicians; attendees are selected by default.
- Planning exposes date and start time, without end-time or timezone fields. Timezone is inferred.
- A new rehearsal defaults to the nearest upcoming event. Its linked-setlist dropdown includes today/future events, followed by undated ones; dated options appear furthest-future first and include their dates. Editing preserves the existing linked event, including a past event.
- Filtering past events is confined to the planning dropdown. The main setlists page keeps its own established behavior.

## Non-obvious design decisions

- **Song snapshots** — `entry.song` is a full copy frozen at add time; backlog edits never propagate to setlist entries
- **Guest musicians** — not pre-registered; typed inline in the song edit modal; stored as extra keys in `song.musicians` whose names don't match any `BandMusician`
- **Backlog filter** — Musicians filter is AND (all selected must appear); Instruments filter is OR but scoped: if musicians selected → only their instruments count, otherwise any musician's
- **Breaks** — stored as `SetlistEntry` with `breakMinutes` set and no `songId`; hidden in setlist editor while musician filter is active
- **Live updates** use the room heartbeat described in [project notes](.claude/memory/project.md#presence-and-polling). The editor holds its local layout while dragging or saving and for a short grace period after a drop so background updates cannot jerk rows.
- **Add to setlist** in `SongTable.svelte` offers only open setlists via `isSetlistOpen`. A setlist is open through 24 hours after its scheduled start. Undated setlists stay open. Exactly one open setlist means direct add, otherwise show the picker. Adding is idempotent and flashes a checkmark. On mobile the add mode uses row taps.
- **Sets** use `Setlist.subsets` and `SetlistEntry.subsetId`. `buildSetlistLayout()` reads the persisted order of set headers, songs and breaks. `normalizeSetlistLayout()` assigns their shared sequential order. Older records without header positions render set blocks first, then unassigned rows. In quick-set mode a row tap toggles membership and the regular drag-mode rules still apply. New members are auto-sorted with `sortSubset()` until the set has a manual order. The sort excludes vocals and uses up to two preceding anchor songs.

## Label printing

Inventory labels print on a Brother PT-P300BT over Bluetooth through a local Mac agent. The full guide is [docs/printing.md](docs/printing.md), which covers architecture, agent setup, pairing, test prints, tests and troubleshooting.
- **Rendering is server-side only** (`api/src/print/`). The stored strip raster is exactly what the printer gets, and the UI preview is decoded from it. The agent (`print-agent/agent.py`) never draws or changes artwork.
- **Storage is DynamoDB only**, in `kittens-print-jobs`, `kittens-print-strips` (binary rasters, one item per strip of at most 450 mm) and `kittens-print-agents`. Do not add S3. Keep every item under the 400 KB limit with `assertItemFits`.
- **Job states** are `DRAFT → PENDING → CLAIMED → PRINTING → COMPLETED | FAILED | UNKNOWN`. Never print a draft. Never automatically reprint a FAILED or UNKNOWN job; only a person's *Print again* does.
- **The Brother driver** comes from [Ircama/PT-P300BT](https://github.com/Ircama/PT-P300BT), which has no licence. It is cloned by `print-agent/setup.sh` at a pinned commit and is **not** copied into this repo.
- **The agent runs natively on macOS** with its own virtualenv. It needs no Docker and no inbound access, and it authenticates with its own token that an admin approves once.
- **The cat on the labels** is `api/src/print/cat-bitmap.ts`, generated from `api/print-art/cat.png` by `node api/scripts/convert-cat.mjs`. Do not edit the bitmap by hand. The font is JetBrains Mono Bold (OFL).
- **Tests:** `npm run test:api` covers the renderer and jobs. `python3 -m unittest discover print-agent` covers the agent.

## Key files

- `src/lib/types.ts` — full data model (Song, Setlist, SetlistEntry, BandMusician…)
- `src/lib/api.ts` — all API calls; Bearer token auto-injected
- `src/lib/auth.ts` — `currentUser` store, auth guard, Telegram login
- `src/lib/i18n.ts` — `$t.section.key`, `'ru'` default, `ruPlural()` helper
