<script lang="ts">
  import { browser } from '$app/environment';
  import ReminderPreferences from '$components/shared/ReminderPreferences.svelte';
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import { base } from '$app/paths';
  import { createQuery } from '@tanstack/svelte-query';
  import { authLoading, canAccessRehearsals } from '$lib/auth';
  import { lang } from '$lib/i18n';
  import { rehearsalText as rt } from '$lib/rehearsalI18n';
  import type { RehearsalDraft } from '$lib/types';
  import { isUpcoming } from '$lib/rehearsals';
  import { formatDate } from '$lib/utils';
  import { rehearsalsQuery, setlistsQuery, musiciansQuery, songsQuery } from '$lib/query/queries';
  import { prefetchRehearsals } from '$lib/query/prefetch';
  import { painted } from '$lib/painted';
  import { useCreateRehearsal } from '$lib/query/rehearsals';
  import { useStore } from '$lib/store/bridge';
  import { rehearsalListStore as list } from '$lib/store/rehearsals';
  import { calendarStore } from '$lib/store/calendar';
  import { Button } from '$components/ui/button';
  import { Alert, AlertDescription } from '$components/ui/alert';
  import PlanCalendar from '$components/shared/PlanCalendar.svelte';
  import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from '$components/ui/empty';
  import IconButton from '$components/shared/IconButton.svelte';
  import PageControlsDivider from '$components/shared/PageControlsDivider.svelte';
  import PageControls from '$components/shared/PageControls.svelte';
  import * as Breadcrumb from '$components/ui/breadcrumb';
  import * as NavigationMenu from '$components/ui/navigation-menu';
  import RehearsalList from '$components/rehearsals/RehearsalList.svelte';
  import RehearsalForm from '$components/rehearsals/RehearsalForm.svelte';

  list.getState().reset();
  const { openNew, closeNew } = list.getState();
  const selectedDate = useStore(calendarStore, s => s.selectedDate);
  const showNew = useStore(list, s => s.showNew);
  const initial = useStore(list, s => s.initial);
  const enabled = $derived(!$authLoading && $canAccessRehearsals);
  const rehearsalsQ = createQuery(() => ({ ...rehearsalsQuery(), enabled }));
  const setlistsQ = createQuery(() => ({ ...setlistsQuery(), enabled }));
  const musiciansQ = createQuery(() => ({ ...musiciansQuery(), enabled }));
  const songsQ = createQuery(() => ({ ...songsQuery(), enabled }));
  const createMut = useCreateRehearsal();
  const queries = [rehearsalsQ, setlistsQ, musiciansQ, songsQ];
  const rehearsals = $derived(rehearsalsQ.data ?? []);
  const loading = $derived(!browser || !$painted || queries.some(q => q.isPending));
  const error = $derived(!loading && queries.some(q => q.isError && q.data === undefined) ? $rt.error : '');
  const upcoming = $derived(rehearsals.filter(r => isUpcoming(r)).sort((a,b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`)));
  const daySessions = $derived(rehearsals.filter(r => r.date === $selectedDate).sort((a,b) => a.startTime.localeCompare(b.startTime)));
  let handledNew = false;
  $effect(() => {
    if ($authLoading) return;
    if (!$canAccessRehearsals) goto(`${base}/backlog`);
  });
  $effect(() => {
    if (loading || error || handledNew || !enabled) return;
    handledNew = true;
    if (page.url.searchParams.get('new') === '1') openNew({ date: $selectedDate ?? undefined, setlistId: page.url.searchParams.get('setlist') ?? undefined });
  });
  // Once the page is shown, warm the upcoming rehearsals, and the most recent past ones.
  $effect(() => {
    if (loading || error) return;
    const past = rehearsals.filter(r => !isUpcoming(r)).sort((a, b) => `${b.date} ${b.startTime}`.localeCompare(`${a.date} ${a.startTime}`));
    prefetchRehearsals(upcoming.map(r => r.id), past.map(r => r.id));
  });
  function load() { queries.filter(q => q.isError && q.data === undefined).forEach(q => q.refetch()); }
  function plan() { openNew({ date: $selectedDate ?? undefined }); }
  async function save(draft: RehearsalDraft) { const rehearsal = await createMut.mutateAsync({ draft }); await goto(`${base}/rehearsals/${rehearsal.id}`); }
  function closeForm() { closeNew(); if (page.url.searchParams.has('new')) goto(`${base}/rehearsals`, { replaceState: true, noScroll: true }); }
</script>

{#if $canAccessRehearsals}
{#if browser}
<div class="contents max-mid:hidden">
<PageControls label={$rt.title}>
  {#snippet start()}
    <NavigationMenu.Item class="min-w-0"><Breadcrumb.Root><Breadcrumb.List class="flex-nowrap"><Breadcrumb.Item><Breadcrumb.Page class="inline-flex min-h-10 items-center whitespace-nowrap">{$rt.title}</Breadcrumb.Page></Breadcrumb.Item></Breadcrumb.List></Breadcrumb.Root></NavigationMenu.Item>
  {/snippet}
  {#snippet end()}
    <PageControlsDivider />
    <NavigationMenu.Item class="min-w-0"><ReminderPreferences /></NavigationMenu.Item><NavigationMenu.Item><IconButton write text={$rt.new.replace(/^\+\s*/, '')} icon="➕" variant="default" label={$rt.new}  onclick={plan} disabled={loading || !!error} /></NavigationMenu.Item>{/snippet}
</PageControls>
</div>
<div class="fixed inset-x-0 bottom-0 z-40 hidden safe-bar grid-cols-[1fr_auto_1fr] items-center gap-2 border-t bg-card px-3 max-mid:grid">
  <span></span>
  <IconButton write variant="default" icon="➕" label={$rt.new} onclick={plan} disabled={loading || !!error} />
  <div class="flex justify-start"><ReminderPreferences /></div>
</div>
{/if}
<div class="w-full px-3 pt-3 pb-4 max-mid:px-2.5 max-mid:pb-[calc(68px+env(safe-area-inset-bottom))]">
  {#if error && !loading}
    <Alert variant="destructive" class="flex items-center justify-between gap-3"><AlertDescription>{error}</AlertDescription><Button variant="outline" size="sm" onclick={load}>{$rt.retry}</Button></Alert>
  {:else}
    <div class="grid grid-cols-[minmax(300px,380px)_minmax(0,1fr)] items-start gap-6 max-mid:grid-cols-1 max-mid:gap-4">
      <PlanCalendar />
      <section class="min-w-0" aria-live="polite">
        {#if loading}
          <!-- the calendar shows the loader -->
        {:else if $selectedDate}
          <h2 class="mb-3 text-base font-bold">{formatDate($selectedDate, $lang)}</h2>
          {#if daySessions.length}<RehearsalList rehearsals={daySessions} />
          {:else}<Empty class="border"><EmptyHeader><EmptyTitle class="text-body-lg font-normal text-muted-foreground">{$rt.noSessions}</EmptyTitle></EmptyHeader><EmptyContent><Button variant="outline" size="sm" onclick={plan}>{$rt.new}</Button></EmptyContent></Empty>{/if}
        {:else}
          <h2 class="mb-3 text-base font-bold">{$rt.upcoming}</h2>
          {#if upcoming.length}<RehearsalList rehearsals={upcoming} />
          {:else}<Empty class="border py-4"><EmptyHeader><EmptyTitle class="text-body-lg font-normal text-muted-foreground">{$rt.noUpcoming}</EmptyTitle></EmptyHeader></Empty>{/if}
        {/if}
      </section>
    </div>
  {/if}
</div>
{#if $showNew && !loading}<RehearsalForm initial={$initial} onsubmit={save} onclose={closeForm} />{/if}
{/if}
