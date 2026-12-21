<script lang="ts">
  /**
   * Print labels for inventory items: options → the server renders a draft and returns the exact printer raster as previews →
   * Print sends it to the queue → the local print agent prints it and the status updates here. Nothing prints without the Print press.
   * Mounted while `printStore.itemIds` is set (from the inventory selection, a row, the "Added" dialog or the print page).
   */
  import { pushState } from '$app/navigation';
  import { onMount, onDestroy } from 'svelte';
  import { browser } from '$app/environment';
  import { createQuery } from '@tanstack/svelte-query';
  import * as Dialog from '$components/ui/dialog';
  import { Button } from '$components/ui/button';
  import { Input } from '$components/ui/input';
  import { Label } from '$components/ui/label';
  import { Checkbox } from '$components/ui/checkbox';
  import LoadingCat from '$components/shared/LoadingCat.svelte';
  import { inventoryQuery, printAgentsQuery, printJobQuery } from '$lib/query/queries';
  import { usePrintMutations } from '$lib/query/shell';
  import { useStore } from '$lib/store/bridge';
  import { printStore } from '$lib/store/print';
  import { below } from '$lib/breakpoints';
  import { printText } from '$lib/printI18n';
  import { categoryDef } from '$lib/inventory';
  import { cn } from '$lib/utils';
  import { inventoryText } from '$lib/inventoryI18n';
  import { CENTER_MM, COPY_CHOICES, MAX_PRINT_LABELS, agentOnline, canReprint, dotsToMm, isActive, parseCenterMm } from '$lib/print';
  import { ToggleGroup, ToggleGroupItem } from '$components/ui/toggle-group';
  import PrintStatusBadge from './PrintStatusBadge.svelte';

  const st = printStore.getState;
  const mutations = usePrintMutations();
  const itemIds = useStore(printStore, s => s.itemIds);
  const jobId = useStore(printStore, s => s.jobId);
  const centerInput = useStore(printStore, s => s.centerInput);
  const printName = useStore(printStore, s => s.printName);
  const error = useStore(printStore, s => s.error);
  const copies = useStore(printStore, s => s.copies);

  const inventory = createQuery(() => inventoryQuery());
  const agents = createQuery(() => ({ ...printAgentsQuery(), refetchInterval: 10_000 }));
  const detail = createQuery(() => ({
    ...printJobQuery($jobId ?? ''),
    enabled: $jobId !== null,
    refetchInterval: query => (query.state.data && isActive(query.state.data.job.status) ? 2000 : false),
  }));

  const items = $derived(($itemIds ?? []).map(id => (inventory.data ?? []).find(i => i.id === id)).filter(i => i !== undefined));
  const copiesOf = (id: string) => $copies[id] ?? 1;
  const flagCount = $derived(items.filter(i => categoryDef(i.category).cable).reduce((n, i) => n + copiesOf(i.id), 0));
  const tagCount = $derived(items.filter(i => !categoryDef(i.category).cable).reduce((n, i) => n + copiesOf(i.id), 0));
  const toggleClass = 'w-10 px-0 text-body text-muted-foreground hover:border-primary hover:text-primary-ink on:border-primary on:bg-primary-soft on:text-primary-ink';
  const job = $derived($jobId ? detail.data?.job ?? null : null);
  const previews = $derived(detail.data?.previews ?? []);
  const liveAgent = $derived((agents.data ?? []).find(a => agentOnline(a, Date.now())));
  const busy = $derived(mutations.create.isPending || mutations.confirm.isPending);

  const labelClass = 'text-body font-normal text-muted-foreground';
  const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k) => String(values[k] ?? ''));

  async function makePreview() {
    const centerMm = parseCenterMm(st().centerInput);
    if (flagCount && centerMm === null) { st().setError('invalidCenter'); return; }
    if (flagCount + tagCount > MAX_PRINT_LABELS) { st().setError('tooMany'); return; }
    try {
      const created = await mutations.create.mutateAsync({ itemIds: st().itemIds ?? [], copies: st().copies, centerMm: centerMm ?? CENTER_MM.default, printName: st().printName });
      st().setJob(created.job.id);
    } catch { st().setError('requestFailed'); }
  }

  async function sendToPrinter() {
    const id = st().jobId;
    if (!id) return;
    try {
      await mutations.confirm.mutateAsync(id);
      st().removeSelected(st().itemIds ?? []); // sent: they leave the print cart
    } catch { st().setError('requestFailed'); }
  }

  /** A draft nobody printed is thrown away when the options change or the dialog closes. */
  function discardDraft() {
    if (job?.status === 'DRAFT') mutations.remove.mutate(job.id);
  }

  function change() { discardDraft(); st().setJob(null); }

  // ─── Modal chrome, as in InventoryItemModal ──────────────────────────────────
  let closed = false;
  function closeModal() {
    if (closed) return;
    closed = true;
    discardDraft();
    st().close();
  }
  function handlePopstate() { closeModal(); }
  onMount(() => {
    if (!browser || !below('mid').matches) return;
    pushState('', { kittenModal: true });
    window.addEventListener('popstate', handlePopstate);
  });
  onDestroy(() => { if (browser) window.removeEventListener('popstate', handlePopstate); });

  const errorText = $derived(
    $error === 'invalidCenter' ? fill($printText.invalidCenter, CENTER_MM)
    : $error === 'tooMany' ? fill($printText.tooMany, { max: MAX_PRINT_LABELS })
    : $error === 'requestFailed' ? $printText.requestFailed
    : '',
  );
</script>

<Dialog.Root open onOpenChange={open => { if (!open) closeModal(); }}>
  <Dialog.Content
    class="flex max-h-[calc(100dvh-2rem)] flex-col gap-3 rounded-2xl border border-border bg-card p-5.5 ring-0 mid:max-w-180 max-mid:z-65 max-mid:top-0 max-mid:left-0 max-mid:h-dvh max-mid:max-h-none max-mid:w-screen max-mid:max-w-none max-mid:translate-x-0 max-mid:translate-y-0 max-mid:rounded-none max-mid:ring-0"
  >
    <Dialog.Header class="shrink-0 pr-8">
      <Dialog.Title class="text-title leading-tight font-bold">{$printText.title}</Dialog.Title>
      <Dialog.Description class="text-body text-muted-foreground">
        {[flagCount ? fill($printText.flags, { n: flagCount }) : '', tagCount ? fill($printText.tags, { n: tagCount }) : ''].filter(Boolean).join(' · ')}
        <!-- Which cassette to load: cable flags go on Flexible ID tape, everything else on standard tape. -->
        <span class={cn('block', flagCount && tagCount ? 'font-semibold text-warning-ink' : '')}>
          {flagCount && tagCount ? $printText.tapeMixed : flagCount ? $printText.tapeFlex : $printText.tapeStandard}
        </span>
      </Dialog.Description>
    </Dialog.Header>

    <div class="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto overscroll-contain pr-1">
      {#if !$jobId}
        <form id="print-options" class="flex flex-col gap-3.5" onsubmit={e => { e.preventDefault(); void makePreview(); }}>
          <fieldset disabled={busy} class="m-0 flex min-w-0 flex-col gap-3.5 border-0 p-0">
            <div class="flex flex-col gap-1.5" role="group" aria-labelledby="print-copies">
              <span id="print-copies" class={labelClass}>{$printText.copies}</span>
              <ul class="flex flex-col gap-1.5">
                {#each items as item (item.id)}
                  <li class="flex items-center gap-3">
                    <span class="min-w-0 flex-1 truncate">
                      <span class="font-mono font-semibold">{item.id}</span>
                      <span class="text-muted-foreground"> · {categoryDef(item.category).nameRequired && item.name ? item.name : $inventoryText.categories[item.category]}</span>
                    </span>
                    <ToggleGroup type="single" variant="outline" spacing={2} value={String(copiesOf(item.id))}
                      aria-label={fill($printText.copiesOf, { code: item.id })} onValueChange={v => { if (v) st().setCopies(item.id, Number(v)); }}>
                      {#each COPY_CHOICES as n (n)}
                        <ToggleGroupItem value={String(n)} class={toggleClass}>{n}×</ToggleGroupItem>
                      {/each}
                    </ToggleGroup>
                  </li>
                {/each}
              </ul>
            </div>
            {#if flagCount}
              <div class="flex flex-col gap-1.5">
                <Label for="print-center" class={labelClass}>{$printText.centerMm}</Label>
                <Input id="print-center" class="w-32" inputmode="decimal" value={$centerInput} aria-invalid={$error === 'invalidCenter'} aria-describedby="print-center-hint"
                  oninput={e => st().setCenterInput(e.currentTarget.value)} />
                <p id="print-center-hint" class="text-small text-muted-foreground">{fill($printText.centerHint, CENTER_MM)}</p>
              </div>
            {/if}
            {#if tagCount}
              <div class="flex items-center gap-2">
                <Checkbox id="print-name" checked={$printName} onCheckedChange={v => st().setPrintName(v === true)} />
                <Label for="print-name" class="text-body font-normal">{$printText.printName}</Label>
              </div>
            {/if}
          </fieldset>
        </form>
      {:else if !job}
        <LoadingCat inline />
      {:else}
        <div class="flex flex-wrap items-center gap-2">
          <PrintStatusBadge status={job.status} />
          {#if job.status !== 'COMPLETED'}
            <span class="text-small text-muted-foreground">
              {liveAgent ? fill($printText.agentOnline, { name: liveAgent.name }) : $printText.agentOffline}
            </span>
          {/if}
        </div>
        {#if job.error}
          <p class="text-body text-destructive" role="alert">
            {$printText.errors[job.error] ?? job.error}{#if job.detail}<span class="block text-small text-muted-foreground">{job.detail}</span>{/if}
          </p>
        {/if}
        {#if job.status === 'UNKNOWN'}<p class="text-body text-warning-ink">{$printText.retryUnknown}</p>{/if}
        {#if job.status === 'DRAFT'}<p class="text-small text-muted-foreground">{$printText.previewHint}</p>{/if}

        <ol class="flex flex-col gap-3">
          {#each job.strips as strip (strip.index)}
            {@const preview = previews.find(p => p.index === strip.index)}
            <li class="flex flex-col gap-1.5">
              <div class="flex flex-wrap items-center gap-2 text-small text-muted-foreground">
                <span>{fill($printText.strip, { n: strip.index + 1, total: job.strips.length, mm: dotsToMm(strip.lines) })}</span>
                {#if job.status !== 'DRAFT'}<PrintStatusBadge status={strip.status} />{/if}
              </div>
              {#if preview}
                <!-- One image pixel = one printer dot: the raster the printer gets, decoded by the server. -->
                <div class="overflow-x-auto rounded-md border border-border">
                  <img class="block h-16 max-w-none [image-rendering:pixelated]" src={`data:image/png;base64,${preview.png}`} width={preview.lines} height="64"
                    alt={strip.codes.join(', ')} />
                </div>
              {/if}
            </li>
          {/each}
        </ol>
      {/if}
      {#if errorText}<p class="text-body text-destructive" role="alert">{errorText}</p>{/if}
    </div>

    <Dialog.Footer class="mx-0 mb-0 shrink-0 flex-row flex-wrap items-center justify-end gap-2 rounded-none border-t border-border bg-transparent p-0 pt-3">
      {#if !$jobId}
        <Button type="button" variant="outline" size="lg" class="max-mid:px-2.5 max-mid:text-small" onclick={closeModal}>{$printText.close}</Button>
        <Button write type="submit" form="print-options" size="lg" class="max-mid:px-2.5 max-mid:text-small" disabled={busy || !items.length}>
          {mutations.create.isPending ? $printText.previewing : $printText.preview}
        </Button>
      {:else if job?.status === 'DRAFT'}
        <Button type="button" variant="outline" size="lg" class="mr-auto max-mid:px-2.5 max-mid:text-small" disabled={busy} onclick={change}>{$printText.change}</Button>
        <Button type="button" variant="outline" size="lg" class="max-mid:px-2.5 max-mid:text-small" onclick={closeModal}>{$printText.close}</Button>
        <Button write size="lg" class="max-mid:px-2.5 max-mid:text-small" disabled={busy} onclick={sendToPrinter}>🖨️&nbsp;{$printText.print}</Button>
      {:else}
        <Button type="button" variant="outline" size="lg" class="max-mid:px-2.5 max-mid:text-small" onclick={closeModal}>{$printText.close}</Button>
        {#if job && canReprint(job.status)}
          <Button write size="lg" class="max-mid:px-2.5 max-mid:text-small" disabled={busy} onclick={sendToPrinter}>{$printText.retry}</Button>
        {/if}
      {/if}
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
