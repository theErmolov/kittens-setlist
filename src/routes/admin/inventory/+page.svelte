<script lang="ts">
  import LoadingCat from '$components/shared/LoadingCat.svelte';
  import { goto } from '$app/navigation';
  import { base } from '$app/paths';
  import { lang } from '$lib/i18n';
  import { inventoryText } from '$lib/inventoryI18n';
  import { currentUser, authLoading } from '$lib/auth';
  import { createQuery } from '@tanstack/svelte-query';
  import { inventoryQuery } from '$lib/query/queries';
  import { useInventoryMutations } from '$lib/query/shell';
  import { useStore } from '$lib/store/bridge';
  import { inventoryStore } from '$lib/store/inventory';
  import { showToast } from '$lib/store/toast';
  import {
    INVENTORY_STATUSES, activeFilterCount, categoryDef, filterInventory, sortInventory, formatLength, inventoryFacets, labelText,
  } from '$lib/inventory';
  import type { InventoryItem, InventoryStatus } from '$lib/types';
  import { Button } from '$components/ui/button';
  import { Badge } from '$components/ui/badge';
  import { getCoreRowModel, type ColumnDef } from '@tanstack/table-core';
  import { createSvelteTable, renderSnippet } from '$components/ui/data-table';
  import DataTableView from '$components/shared/DataTableView.svelte';
  import * as Empty from '$components/ui/empty';
  import SearchInput from '$components/shared/SearchInput.svelte';
  import FilterDrawer from '$components/shared/FilterDrawer.svelte';
  import InventoryFilters from '$components/inventory/InventoryFilters.svelte';
  import RowActions, { type RowAction } from '$components/shared/RowActions.svelte';
  import ConfirmDialog from '$components/shared/ConfirmDialog.svelte';
  import IconButton from '$components/shared/IconButton.svelte';
  import InventoryItemModal from '$components/inventory/InventoryItemModal.svelte';
  import LabelPreview from '$components/inventory/LabelPreview.svelte';
  import PrintLabelsModal from '$components/inventory/PrintLabelsModal.svelte';
  import { Checkbox } from '$components/ui/checkbox';
  import { printStore } from '$lib/store/print';
  import { printText } from '$lib/printI18n';
  import { MAX_PRINT_LABELS } from '$lib/print';

  const isAdminUser = $derived(!$authLoading && $currentUser?.isAdmin === true);
  const inventory = createQuery(() => ({ ...inventoryQuery(), enabled: isAdminUser }));
  const mutations = useInventoryMutations();

  const st = inventoryStore.getState;
  const filter = useStore(inventoryStore, s => s.filter);
  const sort = useStore(inventoryStore, s => s.sort);
  const filtersOpen = useStore(inventoryStore, s => s.filtersOpen);
  const modal = useStore(inventoryStore, s => s.modal);
  const deleteTarget = useStore(inventoryStore, s => s.deleteTargetId);
  const pst = printStore.getState;
  const selected = useStore(printStore, s => s.selected);
  const printing = useStore(printStore, s => s.itemIds);

  $effect(() => {
    if ($authLoading) return;
    if (!$currentUser?.isAdmin) goto(`${base}/backlog`);
  });

  const all = $derived(sortInventory(inventory.data ?? [], $sort));
  const visible = $derived(filterInventory(all, $filter));
  const facets = $derived(inventoryFacets(all, $filter));
  const activeCount = $derived(activeFilterCount($filter));

  // Ticked items, kept in the list's order (the order labels come out of the printer). Items deleted meanwhile drop out.
  const selectedItems = $derived(all.filter(i => $selected.includes(i.id)));
  const allVisibleSelected = $derived(visible.length > 0 && visible.every(i => $selected.includes(i.id)));
  function toggleAllVisible() {
    const ids = visible.map(i => i.id);
    pst().setSelected(allVisibleSelected ? $selected.filter(id => !ids.includes(id)) : [...new Set([...$selected, ...ids])]);
  }
  function printSelected() {
    if (selectedItems.length > MAX_PRINT_LABELS) { showToast($printText.tooMany.replace('{max}', String(MAX_PRINT_LABELS))); return; }
    pst().openForItems(selectedItems.map(i => i.id));
  }

  /** The chosen filter values as removable chips above the list. */
  const activeChips = $derived.by(() => {
    const f = $filter, chips: { key: string; label: string; remove: () => void }[] = [];
    if (f.group) chips.push({ key: `g-${f.group}`, label: $inventoryText.groups[f.group], remove: () => st().setGroup(null) });
    for (const c of f.categories) chips.push({ key: `c-${c}`, label: $inventoryText.categories[c], remove: () => st().toggleCategory(c) });
    for (const l of f.lengths) chips.push({ key: `l-${l}`, label: formatLength(l, $lang), remove: () => st().toggleLength(l) });
    for (const k of f.kinds) chips.push({ key: `k-${k}`, label: $inventoryText.kinds[k] ?? k, remove: () => st().toggleKind(k) });
    for (const x of f.statuses) chips.push({ key: `s-${x}`, label: $inventoryText.statuses[x], remove: () => st().toggleStatus(x) });
    return chips;
  });

  const statusClass: Record<InventoryStatus, string> = {
    ok: 'bg-success-soft text-success-ink',
    faulty: 'bg-warning-soft text-warning-ink',
    lost: 'bg-danger-soft text-danger-ink',
    retired: 'bg-neutral-soft text-neutral-ink',
  };

  function details(i: InventoryItem): string {
    return [
      i.lengthM !== undefined ? formatLength(i.lengthM, $lang) : '',
      i.kind ? ($inventoryText.kinds[i.kind] ?? i.kind) : '',
      i.sockets !== undefined ? $inventoryText.socketsShort.replace('{n}', String(i.sockets)) : '',
      categoryDef(i.category).nameRequired ? '' : i.name ?? '',
    ].filter(Boolean).join(' · ');
  }

  const columns = $derived<ColumnDef<InventoryItem>[]>([
    { id: 'select', header: () => renderSnippet(selectAllHead, visible.length), meta: { cellClass: 'w-10', headClass: 'w-10' }, cell: ({ row }) => renderSnippet(selectCell, row.original) },
    { id: 'code', accessorFn: i => i.id, header: $inventoryText.cols.code, meta: { cellClass: 'whitespace-nowrap' }, cell: ({ row }) => renderSnippet(codeCell, row.original) },
    { id: 'item', header: $inventoryText.cols.item, meta: { cellClass: 'whitespace-normal max-mid:basis-full max-mid:order-last' }, cell: ({ row }) => renderSnippet(itemCell, row.original) },
    { id: 'status', accessorFn: i => i.status, header: $inventoryText.cols.status, cell: ({ row }) => renderSnippet(statusCell, row.original) },
    { id: 'note', accessorFn: i => i.note ?? '', header: $inventoryText.cols.note, meta: { cellClass: 'whitespace-normal text-muted-foreground max-mid:hidden' }, cell: ({ row }) => row.original.note ?? '' },
    { id: 'actions', header: '', meta: { cellClass: 'w-16 max-mid:ml-auto' }, cell: ({ row }) => renderSnippet(actionsCell, row.original) },
  ]);
  const table = createSvelteTable<InventoryItem>({
    get data() { return visible; },
    get columns() { return columns; },
    getRowId: i => i.id,
    getCoreRowModel: getCoreRowModel(),
  });

  async function copyLabel(i: InventoryItem) {
    try { await navigator.clipboard.writeText(labelText(i)); showToast($inventoryText.copied); } catch { /* clipboard blocked */ }
  }

  async function setStatus(i: InventoryItem, next: InventoryStatus) {
    const { id, category: _c, number: _n, createdAt: _a, createdBy: _b, updatedAt: _u, ...fields } = i;
    try { await mutations.update.mutateAsync({ id, fields: { ...fields, status: next } }); }
    catch { showToast($inventoryText.saveError); }
  }

  const statusIcon: Record<InventoryStatus, string> = { ok: '✅', faulty: '⚠️', lost: '❓', retired: '🚫' };
  function rowActions(i: InventoryItem): RowAction[] {
    return [
      { icon: '✏️', label: $inventoryText.edit, primary: true, onselect: () => st().openEdit(i.id) },
      { icon: '🖨️', label: $printText.printOne, write: true, onselect: () => pst().openForItems([i.id]) },
      { icon: '📋', label: $inventoryText.copyLabel, onselect: () => void copyLabel(i) },
      ...INVENTORY_STATUSES.filter(s => s !== i.status).map((s, k): RowAction => ({
        icon: statusIcon[s], label: $inventoryText.markAs.replace('{status}', $inventoryText.statuses[s]), write: true, separatorBefore: k === 0,
        onselect: () => void setStatus(i, s),
      })),
      { icon: '🗑️', label: $inventoryText.remove, destructive: true, write: true, separatorBefore: true, onselect: () => st().setDeleteTarget(i.id) },
    ];
  }

  async function handleDelete() {
    const target = st().deleteTargetId;
    st().setDeleteTarget(null);
    if (!target) return;
    try { await mutations.remove.mutateAsync(target); } catch { showToast($inventoryText.saveError); }
  }
</script>

{#if $currentUser?.isAdmin}
<div>
  {#if inventory.isPending}
    <LoadingCat />
  {:else}
    <div class="toolbar mb-3 flex items-center gap-2">
      <SearchInput class="min-w-0 flex-1" label={$inventoryText.search} value={$filter.query} onchange={v => st().setQuery(v)} />
      <Button variant="outline" class="shrink-0 px-3.5 mid:hidden" aria-expanded={$filtersOpen} onclick={() => st().setFiltersOpen(true)}>
        {$inventoryText.filters}{#if activeCount}&nbsp;<span class="tabular-nums text-primary-ink">{activeCount}</span>{/if}
      </Button>
      <!-- Ticking items adds print controls to this row, so the list below never moves. -->
      {#if selectedItems.length}
        <Button write variant="outline" class="shrink-0 px-3.5" aria-label={`${$printText.printSelected}: ${$printText.selected.replace('{n}', String(selectedItems.length))}`} onclick={printSelected}>
          🖨️<span class="max-mid:hidden">&nbsp;{$printText.printSelected}</span>&nbsp;<span class="tabular-nums text-primary-ink">{selectedItems.length}</span>
        </Button>
        <IconButton icon="✕" label={$printText.clearSelection} class="shrink-0 text-muted-foreground" onclick={() => pst().setSelected([])} />
      {/if}
      <Button write class="shrink-0 px-4.5 font-semibold" onclick={() => st().openAdd()}>{$inventoryText.add}</Button>
    </div>

    <div class="mid:grid mid:grid-cols-[15rem_minmax(0,1fr)] mid:items-start mid:gap-8">
      <!-- Mid and big: the facets are a sidebar; small screens open the same facets in a drawer. -->
      <aside class="sticky top-4 max-mid:hidden" aria-label={$inventoryText.filters}>
        <InventoryFilters {facets} idPrefix="inv-side" />
      </aside>

      <div class="min-w-0">
        {#if activeChips.length}
          <div class="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label={$inventoryText.filters}>
            {#each activeChips as chip (chip.key)}
              <Button variant="outline" class="px-3 text-small" aria-label={`${$inventoryText.removeFilter}: ${chip.label}`} onclick={chip.remove}>
                {chip.label}<span aria-hidden="true" class="text-muted-foreground">✕</span>
              </Button>
            {/each}
            <Button variant="ghost" class="px-3 text-small text-muted-foreground" onclick={() => st().clearFilters()}>{$inventoryText.clearFilters}</Button>
          </div>
        {/if}

    {#if all.length === 0}
      <Empty.Root class="mb-7 border">
        <Empty.Header><Empty.Description>{$inventoryText.empty}</Empty.Description></Empty.Header>
      </Empty.Root>
    {:else}
      <DataTableView
        {table}
        class="table-stack mb-7"
        rowClass={row => `max-mid:flex max-mid:flex-wrap max-mid:items-center max-mid:gap-x-3 max-mid:gap-y-1 max-mid:px-3 max-mid:py-2 ${row.original.status === 'retired' ? 'opacity-55' : ''}`}
        cellClass="max-mid:not-last:border-r-0 max-mid:p-0"
        emptyText={$inventoryText.noMatches}
      />
    {/if}
      </div>
    </div>

    <FilterDrawer open={$filtersOpen} onOpenChange={open => st().setFiltersOpen(open)} title={$inventoryText.filters}>
      <InventoryFilters {facets} idPrefix="inv-drawer" />
      <div class="sticky bottom-0 flex gap-2 bg-background pt-2">
        {#if activeCount}<Button variant="outline" class="flex-1" onclick={() => st().clearFilters()}>{$inventoryText.clearFilters}</Button>{/if}
        <Button class="flex-1 font-semibold" onclick={() => st().setFiltersOpen(false)}>{$inventoryText.showResults.replace('{n}', String(visible.length))}</Button>
      </div>
    </FilterDrawer>
  {/if}
</div>

{#if $modal}
  <InventoryItemModal />
{/if}
{#if $printing}
  <PrintLabelsModal />
{/if}

<ConfirmDialog
  open={$deleteTarget !== null}
  description={$inventoryText.deleteConfirm.replace('{code}', $deleteTarget ?? '')}
  confirmLabel={$inventoryText.remove}
  onopenchange={open => { if (!open) st().setDeleteTarget(null); }}
  onconfirm={handleDelete}
/>
{/if}

{#snippet selectAllHead(_count: number)}
  <Checkbox checked={allVisibleSelected} indeterminate={!allVisibleSelected && visible.some(i => $selected.includes(i.id))}
    aria-label={$printText.selectAll} onCheckedChange={toggleAllVisible} />
{/snippet}
{#snippet selectCell(i: InventoryItem)}
  <Checkbox checked={$selected.includes(i.id)} aria-label={$printText.select.replace('{code}', i.id)} onCheckedChange={() => pst().toggleSelected(i.id)} />
{/snippet}
{#snippet codeCell(i: InventoryItem)}
  <button type="button" class="cursor-pointer rounded-sm focus-visible:outline-2 focus-visible:outline-ring" onclick={() => st().openEdit(i.id)} aria-label={`${$inventoryText.edit} ${i.id}`}>
    <LabelPreview code={i.id} class="hover:border-primary" />
  </button>
{/snippet}
{#snippet itemCell(i: InventoryItem)}
  <span class="inline-flex items-center gap-1.5">
    <span aria-hidden="true">{categoryDef(i.category).emoji}</span>
    <!-- Single gear is known by its name; everything else by its category. -->
    <span class="font-semibold">{categoryDef(i.category).nameRequired && i.name ? i.name : $inventoryText.categories[i.category]}</span>
  </span>
  {#if details(i)}<span class="text-muted-foreground"> · {details(i)}</span>{/if}
  {#if i.note}<span class="block text-small text-muted-foreground mid:hidden">{i.note}</span>{/if}
{/snippet}
{#snippet statusCell(i: InventoryItem)}
  <Badge class="{statusClass[i.status]} h-auto rounded-md px-1.75 py-0.5 text-micro font-bold uppercase tracking-[0.03em]">{$inventoryText.statuses[i.status]}</Badge>
{/snippet}
{#snippet actionsCell(i: InventoryItem)}
  <RowActions actions={rowActions(i)} />
{/snippet}
