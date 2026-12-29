<script lang="ts">
  import { createQuery } from '@tanstack/svelte-query';
  import LoadingCat from '$components/shared/LoadingCat.svelte';
  import { Alert, AlertDescription } from '$components/ui/alert';
  import { Button } from '$components/ui/button';
  import { Card } from '$components/ui/card';
  import * as Empty from '$components/ui/empty';
  import * as Table from '$components/ui/table';
  import * as ToggleGroup from '$components/ui/toggle-group';
  import { authLoading, currentUser } from '$lib/auth';
  import { lang, t } from '$lib/i18n';
  import { buildLinkCharts, DIRECT_SOURCE, LINK_TARGETS, OTHER_SOURCES, summarizeLinkHits, type LinkStatsRow, type LinkTarget } from '$lib/linkStats';
  import LinkStatsChart from '$components/admin/LinkStatsChart.svelte';
  import { linkStatsQuery } from '$lib/query/shell';
  import { useStore } from '$lib/store/bridge';
  import { linkStatsStore } from '$lib/store/shell';

  const days = useStore(linkStatsStore, s => s.days);
  const stats = createQuery(() => linkStatsQuery($days, !$authLoading && $currentUser?.isAdmin === true));
  const summary = $derived(summarizeLinkHits(stats.data?.totals ?? []));

  const charts = $derived(buildLinkCharts(stats.data?.totals ?? [], $days));

  const sourceLabel = (source: string) => (source === DIRECT_SOURCE ? $t.admin.links.direct : source === OTHER_SOURCES ? $t.admin.links.other : source);
  const targetLabel = (target: string) => $t.admin.links.targets[target as LinkTarget] ?? target;
  const dayLabel = (day: string) => new Intl.DateTimeFormat($lang === 'ru' ? 'ru-RU' : 'en-GB', { day: 'numeric', month: 'short', weekday: 'short', timeZone: 'UTC' }).format(new Date(day));
  const timeLabel = (at: string) => new Intl.DateTimeFormat($lang === 'ru' ? 'ru-RU' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Europe/Berlin' }).format(new Date(at));
</script>

{#snippet breakdown(title: string, rows: LinkStatsRow[], label: (key: string) => string)}
  <Table.Root class="min-mid:table-fixed">
    <Table.Header>
      <Table.Row>
        <Table.Head class="min-mid:w-1/4">{title}</Table.Head>
        {#each LINK_TARGETS as target (target)}<Table.Head class="text-right max-mid:px-1 max-mid:text-micro max-mid:tracking-normal">{$t.admin.links.targets[target]}</Table.Head>{/each}
      </Table.Row>
    </Table.Header>
    <Table.Body>
      {#each rows as row (row.key)}
        <Table.Row>
          <Table.Cell class="font-semibold max-mid:whitespace-normal max-mid:break-words">{label(row.key)}</Table.Cell>
          {#each LINK_TARGETS as target (target)}
            <Table.Cell class="text-right tabular-nums max-mid:px-1 {row.totals[target] ? '' : 'text-muted-foreground'}">{row.totals[target]}</Table.Cell>
          {/each}
        </Table.Row>
      {/each}
    </Table.Body>
  </Table.Root>
{/snippet}

{#if $currentUser?.isAdmin}
  <section class="grid grid-cols-1 gap-4 max-mid:px-3">
    <ToggleGroup.Root type="single" variant="outline" spacing={2} aria-label={$t.admin.links.period}
      value={String($days)} onValueChange={v => { if (v) linkStatsStore.getState().setDays(Number(v)); }}>
      {#each [7, 30, 90] as n (n)}<ToggleGroup.Item value={String(n)}>{$t.admin.links.days.replace('{n}', String(n))}</ToggleGroup.Item>{/each}
    </ToggleGroup.Root>

    {#if stats.isPending}<LoadingCat />
    {:else if stats.isError && !stats.data}
      <Alert variant="destructive" class="flex items-center justify-between gap-2"><AlertDescription>{$t.common.loadFailed}</AlertDescription><Button variant="outline" onclick={() => void stats.refetch()}>{$t.common.retry}</Button></Alert>
    {:else if summary.days.length === 0}
      <Empty.Root class="border"><Empty.Header><Empty.Description>{$t.admin.links.empty}</Empty.Description></Empty.Header></Empty.Root>
    {:else}
      <div class="flex flex-wrap gap-2">
        {#each LINK_TARGETS as target (target)}
          <Card class="min-w-0 flex-[1_1_110px] gap-1 rounded-soft p-3 {target === 'open' ? 'border-primary bg-primary-soft' : ''}">
            <span class="text-small text-muted-foreground">{$t.admin.links.targets[target]}</span>
            <span class="text-title-sm font-bold tabular-nums">{summary.total[target]}</span>
          </Card>
        {/each}
      </div>
      <div class="grid grid-cols-1 gap-4 mid:grid-cols-2">
        <LinkStatsChart id="sources" title={$t.admin.links.visitsBySource} days={charts.days} series={charts.sources} label={sourceLabel} />
        <LinkStatsChart id="targets" title={$t.admin.links.clicksByButton} days={charts.days} series={charts.targets} label={targetLabel} />
      </div>
      <div class="max-mid:-mx-3">{@render breakdown($t.admin.links.source, summary.sources, sourceLabel)}</div>
      <div class="max-mid:-mx-3">{@render breakdown($t.admin.links.day, summary.days, dayLabel)}</div>
      {#if stats.data?.recent.length}
        <div class="max-mid:-mx-3">
          <Table.Root class="min-mid:table-fixed">
            <Table.Header><Table.Row>
              <Table.Head>{$t.admin.links.recent}</Table.Head><Table.Head>{$t.admin.links.source}</Table.Head><Table.Head>{$t.admin.links.action}</Table.Head>
            </Table.Row></Table.Header>
            <Table.Body>
              {#each stats.data.recent as click, i (i)}
                <Table.Row>
                  <Table.Cell class="tabular-nums">{timeLabel(click.at)}</Table.Cell>
                  <Table.Cell class="max-mid:whitespace-normal max-mid:break-words">{sourceLabel(click.source)}</Table.Cell>
                  <Table.Cell>{targetLabel(click.target)}</Table.Cell>
                </Table.Row>
              {/each}
            </Table.Body>
          </Table.Root>
        </div>
      {/if}
    {/if}
    <p class="text-small text-muted-foreground">{$t.admin.links.hint}</p>
  </section>
{/if}
