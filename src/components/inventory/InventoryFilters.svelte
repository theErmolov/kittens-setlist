<script lang="ts">
  /**
   * Marketplace-style facets of the inventory: the group first, then only the properties that apply to it
   * (cable type, length, plug or stand type) and the status. Shown as the sidebar on mid/big and in the drawer on small screens.
   */
  import { Checkbox } from '$components/ui/checkbox';
  import { ToggleGroup, ToggleGroupItem } from '$components/ui/toggle-group';
  import { lang } from '$lib/i18n';
  import { inventoryText } from '$lib/inventoryI18n';
  import { useStore } from '$lib/store/bridge';
  import { inventoryStore } from '$lib/store/inventory';
  import { INVENTORY_GROUPS, categoryDef, formatLength, kindCategory, type FacetValue, type InventoryFacets, type InventorySort } from '$lib/inventory';
  import { cn } from '$lib/utils';
  import type { InventoryCategory, InventoryStatus } from '$lib/types';

  type Value = string | number;

  let { facets, idPrefix }: { facets: InventoryFacets; idPrefix: string } = $props();

  const st = inventoryStore.getState;
  const filter = useStore(inventoryStore, s => s.filter);
  const sort = useStore(inventoryStore, s => s.sort);
  const toggleClass = 'flex-1 px-3 text-body text-muted-foreground hover:border-primary hover:text-primary-ink on:border-primary on:bg-primary-soft on:text-primary-ink';
  const groupEmoji = new Map(INVENTORY_GROUPS.map(g => [g.id, g.emoji]));
  const kindDef = $derived(kindCategory($filter));
  const headingClass = 'text-micro font-bold uppercase tracking-[0.04em] text-muted-foreground';
</script>

{#snippet section(title: string, body: import('svelte').Snippet)}
  <section class="flex flex-col gap-1">
    <h3 class={headingClass}>{title}</h3>
    {@render body()}
  </section>
{/snippet}

{#snippet checks(key: string, values: FacetValue<Value>[], chosen: Value[], label: (v: Value) => string, toggle: (v: Value) => void)}
  <ul class="flex flex-col">
    {#each values as { value, count } (value)}
      {@const id = `${idPrefix}-${key}-${String(value)}`}
      {@const checked = chosen.includes(value)}
      <li>
        <label for={id} class={cn('flex min-h-9 cursor-pointer items-center gap-2.5 rounded-md px-1.5 text-body hover:bg-accent', count === 0 && !checked && 'cursor-default opacity-50')}>
          <Checkbox {id} {checked} disabled={count === 0 && !checked} onCheckedChange={() => toggle(value)} />
          <span class="min-w-0 flex-1 truncate">{label(value)}</span>
          <span class="text-small tabular-nums text-muted-foreground">{count}</span>
        </label>
      </li>
    {/each}
  </ul>
{/snippet}

<div class="flex flex-col gap-5">
  {#snippet sortBody()}
    <ToggleGroup type="single" variant="outline" spacing={2} class="w-full" value={$sort} onValueChange={v => { if (v) st().setSort(v as InventorySort); }}>
      <ToggleGroupItem value="code" class={toggleClass}>{$inventoryText.sortCode}</ToggleGroupItem>
      <ToggleGroupItem value="recent" class={toggleClass}>{$inventoryText.sortRecent}</ToggleGroupItem>
    </ToggleGroup>
  {/snippet}
  {@render section($inventoryText.sort, sortBody)}
  {#snippet groups()}
    <ul class="flex flex-col gap-0.5">
      {#if $filter.group}
        <!-- A chosen group hides the others: one step back shows them again. -->
        <li>
          <button type="button" onclick={() => st().setGroup(null)}
            class="flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-md px-2 text-left text-body text-muted-foreground hover:bg-accent hover:text-foreground">
            <span aria-hidden="true">←</span><span>{$inventoryText.allGroups}</span>
          </button>
        </li>
      {/if}
      {#each facets.groups.filter(g => !$filter.group || g.value === $filter.group) as { value, count } (value)}
        {@const active = $filter.group === value}
        <li>
          <button type="button" aria-pressed={active} onclick={() => st().setGroup(value)}
            class={cn('flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-md px-2 text-left text-body font-medium hover:bg-accent',
              active && 'bg-primary-soft text-primary-ink hover:bg-primary-soft')}>
            <span aria-hidden="true">{groupEmoji.get(value)}</span>
            <span class="min-w-0 flex-1 truncate">{$inventoryText.groups[value]}</span>
            <span class="text-small font-normal tabular-nums text-muted-foreground">{count}</span>
          </button>
        </li>
      {/each}
    </ul>
  {/snippet}
  {@render section($inventoryText.facets.group, groups)}

  {#if facets.categories.length}
    {#snippet types()}{@render checks('cat', facets.categories, $filter.categories, v => `${categoryDef(v as InventoryCategory).prefix} · ${$inventoryText.categories[v as InventoryCategory]}`, v => st().toggleCategory(v as InventoryCategory))}{/snippet}
    {@render section($inventoryText.facets.type, types)}
  {/if}

  {#if facets.lengths.length}
    {#snippet lengths()}{@render checks('len', facets.lengths, $filter.lengths, v => formatLength(v as number, $lang), v => st().toggleLength(v as number))}{/snippet}
    {@render section($inventoryText.facets.length, lengths)}
  {/if}

  {#if kindDef && facets.kinds.length}
    {#snippet kinds()}{@render checks('kind', facets.kinds, $filter.kinds, v => $inventoryText.kinds[v] ?? String(v), v => st().toggleKind(String(v)))}{/snippet}
    {@render section($inventoryText.kindLabels[kindDef.id], kinds)}
  {/if}

  {#snippet statuses()}{@render checks('status', facets.statuses, $filter.statuses, v => $inventoryText.statuses[v as InventoryStatus], v => st().toggleStatus(v as InventoryStatus))}{/snippet}
  {@render section($inventoryText.status, statuses)}
</div>
