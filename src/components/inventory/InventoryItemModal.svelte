<script lang="ts">
  /**
   * Add gear (one item or a series with consecutive numbers), edit an item, and — after an add — show the labels to print.
   * Mounted by the inventory page while `inventoryStore.modal` is set; a fresh instance per open seeds the draft once.
   */
  import { pushState } from '$app/navigation';
  import { onMount, onDestroy } from 'svelte';
  import { browser } from '$app/environment';
  import { createQuery } from '@tanstack/svelte-query';
  import * as Dialog from '$components/ui/dialog';
  import { ToggleGroup, ToggleGroupItem } from '$components/ui/toggle-group';
  import { Button } from '$components/ui/button';
  import { Input } from '$components/ui/input';
  import { Label } from '$components/ui/label';
  import IconButton from '$components/shared/IconButton.svelte';
  import LabelPreview from './LabelPreview.svelte';
  import ConnectorHelp from './ConnectorHelp.svelte';
  import { inventoryQuery } from '$lib/query/queries';
  import { useInventoryMutations } from '$lib/query/shell';
  import { useStore } from '$lib/store/bridge';
  import { inventoryStore, emptyInventoryDraft } from '$lib/store/inventory';
  import { below } from '$lib/breakpoints';
  import { inventoryText } from '$lib/inventoryI18n';
  import { printText } from '$lib/printI18n';
  import { printStore } from '$lib/store/print';
  import { showToast } from '$lib/store/toast';
  import {
    INVENTORY_CATEGORIES, INVENTORY_GROUPS, INVENTORY_MAX_BATCH, INVENTORY_STATUSES, categoryDef, inputToFields, itemToInput, labelText, nextCodes,
  } from '$lib/inventory';
  import type { InventoryCategory, InventoryStatus } from '$lib/types';
  import type { InventoryGroup } from '$lib/inventory';

  const st = inventoryStore.getState;
  const mutations = useInventoryMutations();
  const inventory = createQuery(() => inventoryQuery());
  const items = $derived(inventory.data ?? []);

  const modal = useStore(inventoryStore, s => s.modal);
  const created = useStore(inventoryStore, s => s.created);
  const recentIds = useStore(inventoryStore, s => s.recent);
  /** Everything added since the last print, oldest first (items deleted meanwhile drop out). */
  const recent = $derived($recentIds.map(id => items.find(i => i.id === id)).filter(i => i !== undefined));
  const justCreated = $derived(new Set($created.map(i => i.id)));
  const draft = useStore(inventoryStore, s => s.draft);
  const setDraft = (patch: Partial<ReturnType<typeof st>['draft']>) => st().setDraft({ ...patch, error: null });

  // The edited item is fixed for this instance; seed the draft once, before the first render.
  const editItem = st().modal === 'edit' ? (inventory.data ?? []).find(i => i.id === st().editId) ?? null : null;
  function seedAdd(category: InventoryCategory) { st().resetDraft(emptyInventoryDraft(category)); }
  if (editItem) st().resetDraft({ ...emptyInventoryDraft(editItem.category), ...itemToInput(editItem) });
  else if (st().modal === 'add') seedAdd(st().lastCategory);

  const def = $derived(categoryDef($draft.category));
  // Two steps: the group (one row), then — for groups with several categories, i.e. cables — the type.
  const groupCategories = $derived(INVENTORY_CATEGORIES.filter(c => c.group === def.group));
  function chooseGroup(group: InventoryGroup) {
    if (group === def.group) return;
    const last = categoryDef(st().lastCategory);
    setDraft({ category: last.group === group ? last.id : INVENTORY_CATEGORIES.find(c => c.group === group)!.id });
  }
  const quantity = $derived(Number($draft.quantityInput));
  const preview = $derived(editItem ? [editItem.id] : nextCodes(items, $draft.category, Number.isInteger(quantity) && quantity >= 1 && quantity <= INVENTORY_MAX_BATCH ? quantity : 1));

  const title = $derived($modal === 'done' ? $inventoryText.doneTitle : editItem ? $inventoryText.editTitle.replace('{code}', editItem.id) : $inventoryText.addTitle);
  const labelClass = 'text-body font-normal text-muted-foreground';
  const toggleClass = 'px-3 text-body text-muted-foreground hover:border-primary hover:text-primary-ink on:border-primary on:bg-primary-soft on:text-primary-ink';

  async function save() {
    const d = st().draft;
    const fields = inputToFields(d);
    if (typeof fields === 'string') { st().setDraft({ error: fields }); return; }
    const count = editItem ? 1 : Number(d.quantityInput);
    if (!Number.isInteger(count) || count < 1 || count > INVENTORY_MAX_BATCH) { st().setDraft({ error: 'invalidQuantity' }); return; }
    st().setDraft({ saving: true, error: null });
    try {
      if (editItem) {
        await mutations.update.mutateAsync({ id: editItem.id, fields });
        closeModal();
      } else {
        const saved = await mutations.add.mutateAsync({ ...fields, category: d.category, count });
        st().setDraft({ saving: false });
        st().showCreated([...saved].sort((a, b) => a.number - b.number));
      }
    } catch {
      st().setDraft({ saving: false, error: 'requestFailed' });
    }
  }

  /** Straight to printing what was just added (the print dialog replaces this one). */
  function printCreated() {
    const ids = recent.map(i => i.id);
    st().clearRecent();
    closeModal();
    printStore.getState().openForItems(ids);
  }

  /** Same category and attributes again: the usual next step when labelling a box of cables. */
  function addMore() {
    const d = st().draft;
    st().openAdd();
    st().resetDraft({ ...d, quantityInput: '1', note: '', saving: false, error: null });
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      showToast($inventoryText.copied);
    } catch { /* clipboard blocked: the text stays visible to copy by hand */ }
  }

  // ─── Modal chrome (dialog handles backdrop/Escape/scroll lock; on small screens the back button closes) ──
  let closed = false;
  function closeModal() {
    if (closed) return;
    closed = true;
    st().closeModal();
  }
  function handlePopstate() { closeModal(); }
  onMount(() => {
    if (!browser || !below('mid').matches) return;
    pushState('', { kittenModal: true });
    window.addEventListener('popstate', handlePopstate);
  });
  onDestroy(() => { if (browser) window.removeEventListener('popstate', handlePopstate); });

  const errorText = $derived(
    $draft.error === 'nameRequired' ? $inventoryText.nameRequired
    : $draft.error === 'invalidLength' ? $inventoryText.invalidLength
    : $draft.error === 'invalidSockets' ? $inventoryText.invalidSockets
    : $draft.error === 'invalidQuantity' ? $inventoryText.invalidQuantity.replace('{max}', String(INVENTORY_MAX_BATCH))
    : $draft.error === 'requestFailed' ? $inventoryText.saveError
    : '',
  );
</script>

<Dialog.Root open onOpenChange={open => { if (!open) closeModal(); }}>
  <Dialog.Content
    class="flex max-h-[calc(100dvh-2rem)] flex-col gap-3 rounded-2xl border border-border bg-card p-5.5 ring-0 mid:w-full mid:max-w-180 {$modal === 'add' ? 'mid:h-[min(47rem,calc(100dvh-2rem))]' : ''} max-mid:z-65 max-mid:top-0 max-mid:left-0 max-mid:h-dvh max-mid:max-h-none max-mid:w-screen max-mid:max-w-none max-mid:translate-x-0 max-mid:translate-y-0 max-mid:rounded-none max-mid:ring-0"
  >
    <Dialog.Header class="shrink-0 pr-8">
      <Dialog.Title class="text-title leading-tight font-bold">{title}</Dialog.Title>
      <Dialog.Description class={$modal === 'done' ? 'text-body text-muted-foreground' : 'sr-only'}>
        {$modal === 'done' ? $inventoryText.doneHint : $inventoryText.codeHint}
      </Dialog.Description>
    </Dialog.Header>

    {#if $modal === 'done'}
      <ul class="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain">
        {#each recent as item (item.id)}
          <li class="flex items-center gap-2">
            <LabelPreview code={item.id} flag={categoryDef(item.category).cable} class={justCreated.has(item.id) ? 'border-primary' : ''} />
            <span class="min-w-0 truncate text-muted-foreground">{categoryDef(item.category).nameRequired && item.name ? item.name : $inventoryText.categories[item.category]}</span>
            <IconButton icon="✕" label={$printText.removeFromList.replace('{code}', item.id)} class="ml-auto text-muted-foreground hover:border-primary hover:text-foreground" onclick={() => st().removeRecent(item.id)} />
          </li>
        {/each}
      </ul>
      <Dialog.Footer class="mx-0 mb-0 shrink-0 flex-row flex-wrap items-center justify-end gap-2 rounded-none border-t border-border bg-transparent p-0 pt-3">
        <Button variant="outline" size="lg" class="max-mid:px-2.5 max-mid:text-small" onclick={closeModal}>{$inventoryText.close}</Button>
        <Button variant="outline" size="lg" class="max-mid:px-2.5 max-mid:text-small" onclick={addMore}>{$inventoryText.addMore}</Button>
        <Button write size="lg" class="max-mid:px-2.5 max-mid:text-small" disabled={!recent.length} onclick={printCreated}>🖨️&nbsp;{$printText.printSelected}{#if recent.length > 1}&nbsp;<span class="tabular-nums">{recent.length}</span>{/if}</Button>
      </Dialog.Footer>
    {:else}
      <form class="flex min-h-0 flex-1 flex-col gap-3" onsubmit={e => { e.preventDefault(); void save(); }}>
        <fieldset disabled={$draft.saving} class="m-0 flex min-h-0 min-w-0 flex-1 flex-col gap-3.5 overflow-y-auto overscroll-contain border-0 p-0 pr-1">
          {#if !editItem}
            <div class="flex flex-col gap-1.5" role="group" aria-labelledby="inv-category">
              <span id="inv-category" class={labelClass}>{$inventoryText.category}</span>
              <ToggleGroup type="single" variant="outline" spacing={2} class="max-w-full flex-wrap" value={def.group}
                onValueChange={v => { if (v) chooseGroup(v as InventoryGroup); }}>
                {#each INVENTORY_GROUPS as g (g.id)}
                  <ToggleGroupItem value={g.id} class={toggleClass}><span aria-hidden="true">{g.emoji}</span>&nbsp;{$inventoryText.groups[g.id]}</ToggleGroupItem>
                {/each}
              </ToggleGroup>
            </div>
            {#if groupCategories.length > 1}
              <div class="flex flex-col gap-1.5" role="group" aria-labelledby="inv-type">
                <span id="inv-type" class={labelClass}>{$inventoryText.facets.type}</span>
                <ToggleGroup type="single" variant="outline" spacing={2} class="max-w-full flex-wrap" value={$draft.category}
                  onValueChange={v => { if (v) setDraft({ category: v as InventoryCategory }); }}>
                  {#each groupCategories as c (c.id)}
                    <ToggleGroupItem value={c.id} class={toggleClass}><span aria-hidden="true">{c.emoji}</span>&nbsp;{$inventoryText.cableTypes[c.id] ?? $inventoryText.categories[c.id]}</ToggleGroupItem>
                  {/each}
                </ToggleGroup>
              </div>
            {/if}
          {/if}

          <div class="flex flex-col gap-1.5">
            <Label for="inv-name" class={labelClass}>{def.nameRequired ? $inventoryText.nameGear : $inventoryText.name}</Label>
            <Input id="inv-name" value={$draft.name} aria-required={def.nameRequired} aria-invalid={$draft.error === 'nameRequired'}
              placeholder={def.nameRequired ? $inventoryText.gearPlaceholder : $inventoryText.namePlaceholder} oninput={e => setDraft({ name: e.currentTarget.value })} />
          </div>

          {#if def.attrs.includes('lengthM') || def.attrs.includes('sockets')}
            <div class="flex flex-wrap gap-3">
              {#if def.attrs.includes('lengthM')}
                <div class="flex w-32 flex-col gap-1.5">
                  <Label for="inv-length" class={labelClass}>{$inventoryText.lengthM}</Label>
                  <Input id="inv-length" inputmode="decimal" value={$draft.lengthInput} placeholder="5" aria-invalid={$draft.error === 'invalidLength'} oninput={e => setDraft({ lengthInput: e.currentTarget.value })} />
                </div>
              {/if}
              {#if def.attrs.includes('sockets')}
                <div class="flex w-32 flex-col gap-1.5">
                  <Label for="inv-sockets" class={labelClass}>{$inventoryText.sockets}</Label>
                  <Input id="inv-sockets" inputmode="numeric" value={$draft.socketsInput} placeholder="3" aria-invalid={$draft.error === 'invalidSockets'} oninput={e => setDraft({ socketsInput: e.currentTarget.value })} />
                </div>
              {/if}
            </div>
          {/if}
          {#if def.attrs.includes('kind') && def.kinds}
              <div class="flex flex-col gap-1.5" role="group" aria-labelledby="inv-kind">
                <span id="inv-kind" class={labelClass}>{$inventoryText.kindLabels[def.id]}</span>
                <!-- Pressing the chosen option again clears it. -->
                <div class="flex items-start gap-2">
                  <ToggleGroup type="single" variant="outline" spacing={2} class="max-w-full flex-wrap" value={$draft.kind}
                    onValueChange={v => setDraft({ kind: v ?? '' })}>
                    {#each def.kinds as kind (kind)}
                      <ToggleGroupItem value={kind} class={toggleClass}>{$inventoryText.kinds[kind] ?? kind}</ToggleGroupItem>
                    {/each}
                  </ToggleGroup>
                  {#if def.id === 'power'}<ConnectorHelp kinds={def.kinds} />{/if}
                </div>
              </div>
          {/if}

          {#if editItem}
            <div class="flex flex-col gap-1.5" role="group" aria-labelledby="inv-status">
              <span id="inv-status" class={labelClass}>{$inventoryText.status}</span>
              <ToggleGroup type="single" variant="outline" spacing={2} class="max-w-full flex-wrap" value={$draft.status}
                onValueChange={v => { if (v) setDraft({ status: v as InventoryStatus }); }}>
                {#each INVENTORY_STATUSES as s (s)}
                  <ToggleGroupItem value={s} class={toggleClass}>{$inventoryText.statuses[s]}</ToggleGroupItem>
                {/each}
              </ToggleGroup>
            </div>
          {/if}

          <div class="flex flex-col gap-1.5">
            <Label for="inv-note" class={labelClass}>{$inventoryText.note}</Label>
            <Input id="inv-note" value={$draft.note} oninput={e => setDraft({ note: e.currentTarget.value })} />
          </div>

          {#if !editItem}
            <div class="flex w-32 flex-col gap-1.5">
              <Label for="inv-qty" class={labelClass}>{$inventoryText.quantity}</Label>
              <Input id="inv-qty" type="number" min="1" max={INVENTORY_MAX_BATCH} inputmode="numeric" value={$draft.quantityInput} aria-invalid={$draft.error === 'invalidQuantity'} oninput={e => setDraft({ quantityInput: e.currentTarget.value })} />
            </div>
          {/if}

          <div class="flex flex-col gap-1.5">
            <span class={labelClass}>{preview.length > 1 ? $inventoryText.willGetMany : $inventoryText.willGet}</span>
            <div class="flex flex-wrap items-center gap-2">
              <LabelPreview code={preview[0]} flag={def.cable} />
              {#if preview.length > 1}
                <span class="text-muted-foreground" aria-hidden="true">…</span>
                <LabelPreview code={preview[preview.length - 1]} flag={def.cable} />
              {/if}
              {#if editItem}
                <IconButton icon="📋" label={$inventoryText.copyLabel} class="text-muted-foreground hover:border-primary hover:text-foreground" onclick={() => copy(labelText(editItem))} />
              {/if}
            </div>
            {#if !editItem}<p class="text-small text-muted-foreground">{$inventoryText.codeHint}</p>{/if}
          </div>

          {#if errorText}<p class="text-body text-destructive" role="alert">{errorText}</p>{/if}
        </fieldset>

        <Dialog.Footer class="mx-0 mb-0 shrink-0 flex-row items-center justify-end gap-2 rounded-none border-t border-border bg-transparent p-0 pt-3">
          <Button type="button" variant="outline" size="lg" class="max-mid:px-2.5 max-mid:text-small" onclick={closeModal}>{$inventoryText.cancel}</Button>
          <Button write type="submit" size="lg" class="max-mid:px-2.5 max-mid:text-small" disabled={$draft.saving}>
            {$draft.saving ? $inventoryText.saving : $inventoryText.save}
          </Button>
        </Dialog.Footer>
      </form>
    {/if}
  </Dialog.Content>
</Dialog.Root>
