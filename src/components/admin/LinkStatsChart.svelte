<script lang="ts">
  import { Card } from '$components/ui/card';
  import { Toggle } from '$components/ui/toggle';
  import { lang, t } from '$lib/i18n';
  import { axisTicks, type LinkSeries } from '$lib/linkStats';
  import { useStore } from '$lib/store/bridge';
  import { linkStatsStore, type LinkChart } from '$lib/store/shell';

  // Stacked columns, one per day. The numbers are also in the tables below the charts.
  let { id, title, days, series, label }: { id: LinkChart; title: string; days: string[]; series: LinkSeries[]; label: (key: string) => string } = $props();

  const PLOT_HEIGHT = 180;
  const FILL = ['', 'bg-chart-1', 'bg-chart-2', 'bg-chart-3', 'bg-chart-4', 'bg-chart-5', 'bg-chart-6', 'bg-chart-7', 'bg-chart-8'];

  const hiddenSeries = useStore(linkStatsStore, s => s.hidden);
  const active = useStore(linkStatsStore, s => s.active);
  const visible = $derived(series.filter(s => !$hiddenSeries[id].includes(s.key)));
  const totals = $derived(days.map((_, i) => visible.reduce((sum, s) => sum + s.values[i], 0)));
  const ticks = $derived(axisTicks(Math.max(...totals)));
  const top = $derived(ticks[ticks.length - 1]);
  const columns = $derived(days.map((day, i) => ({ day, parts: visible.filter(s => s.values[i] > 0).map(s => ({ key: s.key, slot: s.slot, share: s.values[i] / top })) })));
  const labelEvery = $derived(days.length <= 7 ? 1 : Math.ceil(days.length / 4));
  const index = $derived($active?.chart === id && $active.index < days.length ? $active.index : null);

  const format = (day: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat($lang === 'ru' ? 'ru-RU' : 'en-GB', { ...options, timeZone: 'UTC' }).format(new Date(day));
  const short = (day: string) => format(day, { day: 'numeric', month: 'short' });
  const full = (day: string) => format(day, { weekday: 'short', day: 'numeric', month: 'short' });
  const describe = (i: number) => `${full(days[i])}: ${visible.map(s => `${label(s.key)} ${s.values[i]}`).join(', ')}`;

  const show = (i: number | null) => linkStatsStore.getState().setActive(i === null ? null : { chart: id, index: Math.min(Math.max(i, 0), days.length - 1) });
  function point(event: PointerEvent & { currentTarget: HTMLElement }) {
    const box = event.currentTarget.getBoundingClientRect();
    show(Math.floor(((event.clientX - box.left) / box.width) * days.length));
  }
  function onkeydown(event: KeyboardEvent) {
    const from = index ?? days.length - 1;
    const next = { ArrowLeft: from - 1, ArrowRight: from + 1, Home: 0, End: days.length - 1 }[event.key];
    if (event.key === 'Escape') show(null);
    if (next === undefined) return;
    event.preventDefault();
    show(next);
  }
</script>

<Card class="min-w-0 gap-3 rounded-soft p-4">
  <div class="flex flex-wrap items-baseline justify-between gap-x-3">
    <h2 class="text-body font-bold">{title}</h2>
    <span class="text-small text-muted-foreground">{short(days[0])} – {short(days[days.length - 1])}</span>
  </div>

  <div class="flex gap-2">
    <div class="relative w-6 shrink-0 text-right text-micro tabular-nums text-muted-foreground" style:height="{PLOT_HEIGHT}px" aria-hidden="true">
      {#each ticks as tick (tick)}<span class="absolute right-0 translate-y-1/2 leading-none" style:bottom="{(tick / top) * 100}%">{tick}</span>{/each}
    </div>
    <div class="min-w-0 flex-1">
      <div class="relative touch-pan-y rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50" style:height="{PLOT_HEIGHT}px"
        role="slider" tabindex="0" aria-label={title} aria-valuemin={0} aria-valuemax={days.length - 1} aria-valuenow={index ?? days.length - 1} aria-valuetext={describe(index ?? days.length - 1)}
        onpointermove={point} onpointerdown={point} onpointerleave={e => { if (e.pointerType === 'mouse') show(null); }}
        onfocus={() => { if (index === null) show(days.length - 1); }} onblur={() => show(null)} {onkeydown}>
        {#each ticks as tick (tick)}<div class="absolute inset-x-0 border-t" style:bottom="{(tick / top) * 100}%"></div>{/each}
        <div class="absolute inset-0 flex">
          {#each columns as column, i (column.day)}
            <div class="flex h-full min-w-0 flex-1 flex-col-reverse items-center transition-opacity {index !== null && index !== i ? 'opacity-45' : ''}">
              {#each column.parts as part, p (part.key)}
                {@const last = p === column.parts.length - 1}
                <div class="w-4/5 max-w-6 shrink-0 {days.length > 31 ? 'max-mid:w-full' : ''} {FILL[part.slot]} {last ? (days.length > 31 ? 'rounded-t-[2px]' : 'rounded-t-[4px]') : ''} {!last && part.share * PLOT_HEIGHT >= 6 ? 'shadow-[inset_0_2px_0_var(--card)]' : ''}" style:height="{part.share * 100}%"></div>
              {/each}
            </div>
          {/each}
        </div>
        {#if index !== null}
          {@const x = ((index + 0.5) / days.length) * 100}
          <div class="pointer-events-none absolute top-0 z-10 w-max max-w-full rounded-md border bg-popover px-3 py-2 text-small shadow-md" style:left="{x}%" style:transform="translateX(-{x}%)">
            <div class="mb-1 flex justify-between gap-4 font-bold"><span>{full(days[index])}</span><span class="tabular-nums">{totals[index]}</span></div>
            {#each visible as s (s.key)}
              <div class="flex items-center gap-2">
                <span class="h-0.5 w-3 shrink-0 {FILL[s.slot]}"></span>
                <span class="min-w-0 truncate text-muted-foreground">{label(s.key)}</span>
                <span class="ml-auto pl-3 font-semibold tabular-nums">{s.values[index]}</span>
              </div>
            {/each}
          </div>
        {/if}
      </div>
      <div class="relative mt-1.5 h-4 text-micro text-muted-foreground" aria-hidden="true">
        {#each days as day, i (day)}
          {#if (days.length - 1 - i) % labelEvery === 0}
            {@const x = ((i + 0.5) / days.length) * 100}
            <span class="absolute whitespace-nowrap" style:left="{x}%" style:transform="translateX(-{days.length <= 7 ? 50 : x}%)">{short(day)}</span>
          {/if}
        {/each}
      </div>
    </div>
  </div>

  {#if series.length > 1}
    <div class="flex flex-wrap gap-2">
      {#each series as s (s.key)}
        {@const on = visible.includes(s)}
        <!-- The last visible series stays on: an empty chart says nothing. -->
        <Toggle variant="outline" pressed={on} disabled={on && visible.length === 1} class="on:bg-transparent disabled:opacity-100 {on ? '' : 'text-muted-foreground'}"
          onPressedChange={() => linkStatsStore.getState().toggleSeries(id, s.key)}>
          <span class="size-3 rounded-[3px] {FILL[s.slot]} {on ? '' : 'opacity-25'}"></span>{label(s.key)}
        </Toggle>
      {/each}
    </div>
  {/if}
</Card>
