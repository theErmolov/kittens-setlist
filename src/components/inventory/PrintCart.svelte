<script lang="ts">
  /**
   * The print cart: a bar pinned to the bottom of the inventory page while items are ticked or just added. Fixed height
   * (codes stay on one line and the rest is counted), so nothing on the page jumps. Print opens the print dialog; once
   * the job is sent, the printed items leave the cart. Cable flags and other stickers need different tape (Flexible vs
   * standard), so a mixed cart offers one print button per kind instead of printing them onto one tape.
   */
  import { Button } from '$components/ui/button';
  import IconButton from '$components/shared/IconButton.svelte';
  import { MAX_PRINT_LABELS, codesSummary } from '$lib/print';
  import { categoryDef } from '$lib/inventory';
  import { cn } from '$lib/utils';
  import { printText } from '$lib/printI18n';
  import { useStore } from '$lib/store/bridge';
  import { printStore } from '$lib/store/print';
  import { showToast } from '$lib/store/toast';
  import type { InventoryItem } from '$lib/types';

  /** The cart's items that still exist, in cart order. */
  let { items }: { items: InventoryItem[] } = $props();

  const st = printStore.getState;
  const ids = $derived(items.map(i => i.id));
  const flags = $derived(items.filter(i => categoryDef(i.category).cable).map(i => i.id));
  const tags = $derived(items.filter(i => !categoryDef(i.category).cable).map(i => i.id));
  const mixed = $derived(flags.length > 0 && tags.length > 0);

  function print(list: string[]) {
    if (list.length > MAX_PRINT_LABELS) { showToast($printText.tooMany.replace('{max}', String(MAX_PRINT_LABELS))); return; }
    st().openForItems(list);
  }
</script>

{#if items.length}
  <div class="fixed inset-x-0 bottom-0 z-40 safe-bar-lg border-t border-border bg-card shadow-lg" role="region" aria-label={$printText.cart.replace('{n}', String(items.length))}>
    <div class="mx-auto flex h-16 max-w-6xl items-center gap-2 px-3 mid:px-6">
      <!-- The emoji in its own element: the emoji-to-image swap replaces text nodes, which would freeze the count. -->
      <span class={cn('shrink-0 text-body font-semibold tabular-nums', mixed && 'max-mid:hidden')}><span aria-hidden="true">🖨️</span>&nbsp;<span>{$printText.cart.replace('{n}', String(items.length))}</span></span>
      {#if mixed}
        <span class="min-w-0 flex-1 truncate text-small text-warning-ink max-mid:hidden" title={$printText.mixedTapes}>{$printText.mixedTapes}</span>
      {:else}
        <span class="min-w-0 flex-1 truncate font-mono text-small text-muted-foreground max-mid:hidden">{codesSummary(ids, 12)}</span>
      {/if}
      <span class="flex-1 mid:hidden"></span>
      <IconButton icon="✕" label={$printText.clearSelection} class="shrink-0 text-muted-foreground" onclick={() => st().setSelected([])} />
      {#if mixed}
        <Button write variant="outline" class="shrink-0 px-3.5" title={$printText.tapeFlex} onclick={() => print(flags)}>{$printText.printFlags.replace('{n}', String(flags.length))}</Button>
        <Button write variant="outline" class="shrink-0 px-3.5" title={$printText.tapeStandard} onclick={() => print(tags)}>{$printText.printTags.replace('{n}', String(tags.length))}</Button>
      {:else}
        <Button write class="shrink-0 px-4.5 font-semibold" title={flags.length ? $printText.tapeFlex : $printText.tapeStandard} onclick={() => print(ids)}>{$printText.printSelected}</Button>
      {/if}
    </div>
  </div>
{/if}
