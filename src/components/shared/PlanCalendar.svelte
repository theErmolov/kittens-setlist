<script lang="ts">
  /**
   * The month calendar shared by the setlists and rehearsals pages: every day shows its setlists (their emoji) and its rehearsals (start-time chips).
   * Clicking a day selects it (clicking it again clears it); the pages filter their lists by the selected day.
   * The two pages are tabs of one plan: when the selected day only has items of the OTHER kind, the app switches to that page
   * (the selection and month live in `calendarStore`, so they carry over).
   */
  import { createQuery } from '@tanstack/svelte-query';
  import { goto } from '$app/navigation';
  import { base } from '$app/paths';
  import { page } from '$app/state';
  import type { Rehearsal, SetlistMeta } from '$lib/types';
  import { lang, t } from '$lib/i18n';
  import { rehearsalText as rt } from '$lib/rehearsalI18n';
  import { canAccessRehearsalsEarly } from '$lib/auth';
  import { rehearsalsQuery, setlistsQuery } from '$lib/query/queries';
  import { setlistEmojis } from '$lib/setlistEmoji';
  import { useStore } from '$lib/store/bridge';
  import { calendarStore } from '$lib/store/calendar';
  import { cn, formatDate } from '$lib/utils';
  import { isPastRehearsal, timeChip } from '$components/rehearsals/classes';
  import EventCalendar from './EventCalendar.svelte';
  import LoadingCat from './LoadingCat.svelte';
  import IconButton from './IconButton.svelte';
  import ButtonRow from './ButtonRow.svelte';

  type Item = { kind: 'setlist'; setlist: SetlistMeta } | { kind: 'rehearsal'; rehearsal: Rehearsal };

  const setlistsQ = createQuery(() => setlistsQuery());
  const rehearsalsQ = createQuery(() => ({ ...rehearsalsQuery(), enabled: $canAccessRehearsalsEarly }));
  const selectedDate = useStore(calendarStore, s => s.selectedDate);
  const month = useStore(calendarStore, s => s.month);
  const { selectDay, clearDay, goToday, setMonth } = calendarStore.getState();

  // Until both lists are in, the calendar is dimmed and inert, with the cat spinning over it.
  const loading = $derived(setlistsQ.isPending || ($canAccessRehearsalsEarly && rehearsalsQ.isPending));
  const emojiOf = $derived(setlistEmojis(setlistsQ.data ?? []));
  const items = $derived.by(() => {
    const byDate: Record<string, Item[]> = {};
    for (const setlist of setlistsQ.data ?? []) if (setlist.date) (byDate[setlist.date] ??= []).push({ kind: 'setlist', setlist });
    for (const rehearsal of $canAccessRehearsalsEarly ? (rehearsalsQ.data ?? []) : []) (byDate[rehearsal.date] ??= []).push({ kind: 'rehearsal', rehearsal });
    return byDate;
  });
  // Keep the calendar on the month in the store, even when the selected day lives in another month.
  const placeholder = $derived($selectedDate && $selectedDate.slice(0, 7) === $month.slice(0, 7) ? $selectedDate : $month);
  const monthLabel = $derived(new Intl.DateTimeFormat($lang === 'ru' ? 'ru-RU' : 'en-GB', { month: 'long', year: 'numeric' }).format(new Date(`${$month.slice(0, 7)}-01T12:00:00`)));

  /** Select the day, then follow it to the page (tab) that has something on that day. */
  function onselect(iso: string | null) {
    if (!iso) { clearDay(); return; }
    selectDay(iso);
    const day = items[iso] ?? [];
    const hasSetlists = day.some(i => i.kind === 'setlist');
    const hasRehearsals = day.some(i => i.kind === 'rehearsal');
    const onRehearsals = page.url.pathname.startsWith(`${base}/rehearsals`);
    if (onRehearsals && !hasRehearsals && hasSetlists) goto(`${base}/setlists`);
    else if (!onRehearsals && !hasSetlists && hasRehearsals) goto(`${base}/rehearsals`);
  }

  const dayLabel = (iso: string, day: Item[]) =>
    day.length ? `${formatDate(iso, $lang)} · ${day.map(i => (i.kind === 'setlist' ? i.setlist.name : `${$rt.title}: ${i.rehearsal.startTime}`)).join(', ')}` : formatDate(iso, $lang);
</script>

<div class="relative" aria-busy={loading}>
<div class={cn('transition-opacity', loading && 'pointer-events-none opacity-50 select-none')} inert={loading}>
<EventCalendar
  {items}
  selected={$selectedDate}
  {onselect}
  {placeholder}
  onplaceholderchange={setMonth}
  lang={$lang}
  label={monthLabel}
  prevLabel={$rt.previous}
  nextLabel={$rt.next}
  {dayLabel}
>
  {#snippet toolbar()}
    <ButtonRow>
      <IconButton icon="↩️" label={$rt.clearDay} onclick={clearDay} class={$selectedDate ? '' : 'invisible'} disabled={!$selectedDate} />
      <IconButton icon="📆" label={$rt.today} onclick={goToday} />
    </ButtonRow>
  {/snippet}
  {#snippet dayContent({ items: day, past })}
    {@const lists = day.filter(i => i.kind === 'setlist')}
    {@const sessions = day.filter(i => i.kind === 'rehearsal').map(i => i.rehearsal).sort((a, b) => a.startTime.localeCompare(b.startTime))}
    {#if lists.length}
      <!-- Setlists: one fixed-height row of emoji (two, or one and «+N» when there are more). -->
      {@const shown = lists.length > 2 ? 1 : lists.length}
      <span class="flex h-5 w-full items-center justify-center gap-0.5">
        {#each lists.slice(0, shown) as item (item.setlist.id)}
          <span class={cn('no-tint inline-flex items-center justify-center text-[1.25rem] leading-none', past && 'opacity-60')} title={item.setlist.name}>{emojiOf.get(item.setlist.id)}</span>
        {/each}
        {#if lists.length > shown}<span class="text-micro leading-none text-muted-foreground group-data-selected/day:text-primary-foreground">+{lists.length - shown}</span>{/if}
      </span>
    {/if}
    {#if sessions.length}
      <!-- Rehearsals: their start times as chips (the day grows only when it has them). -->
      <span class="flex w-full flex-col items-center gap-0.5">
        {#each sessions.slice(0, lists.length ? 1 : 3) as session (session.id)}
          <span class={cn('inline-flex w-full max-w-13 items-center justify-center rounded border px-0.5 text-micro leading-[1.35] tabular-nums', timeChip(isPastRehearsal(session), session.cancelled), 'group-data-selected/day:border-primary-foreground/60 group-data-selected/day:text-primary-foreground')}>{session.startTime.slice(0, 5)}</span>
        {/each}
        {#if sessions.length > (lists.length ? 1 : 3)}<span class="text-micro leading-none text-muted-foreground group-data-selected/day:text-primary-foreground">+{sessions.length - (lists.length ? 1 : 3)}</span>{/if}
      </span>
    {/if}
  {/snippet}
</EventCalendar>
</div>
{#if loading}<LoadingCat inline />{/if}
</div>
