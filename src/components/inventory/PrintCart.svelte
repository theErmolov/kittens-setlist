<script lang="ts">
  /**
   * The print cart: a bar pinned to the bottom of the inventory page while items are ticked or just added. Fixed height
   * (codes stay on one line and the rest is counted), so nothing on the page jumps. Print opens the print dialog; once
   * the job is sent, the printed items leave the cart.
   */
  import { Button } from '$components/ui/button';
  import IconButton from '$components/shared/IconButton.svelte';
  import { MAX_PRINT_LABELS, codesSummary } from '$lib/print';
  import { printText } from '$lib/printI18n';
  import { useStore } from '$lib/store/bridge';
  import { printStore } from '$lib/store/print';
  import { showToast } from '$lib/store/toast';
  import type { InventoryItem } from '$lib/types';

  /** The cart's items that still exist, in cart order. */
  let { items }: { items: InventoryItem[] } = $props();

  const st = printStore.getState;
  const ids = $derived(items.map(i => i.id));

  function print() {
    if (ids.length > MAX_PRINT_LABELS) { showToast($printText.tooMany.replace('{max}', String(MAX_PRINT_LABELS))); return; }
    st().openForItems(ids);
  }
</script>

{#if items.length}
  <div class="fixed inset-x-0 bottom-0 z-40 safe-bar-lg border-t border-border bg-card shadow-lg" role="region" aria-label={$printText.cart.replace('{n}', String(items.length))}>
    <div class="mx-auto flex h-16 max-w-6xl items-center gap-2 px-3 mid:px-6">
      <!-- The emoji in its own element: the emoji-to-image swap replaces text nodes, which would freeze the count. -->
      <span class="shrink-0 text-body font-semibold tabular-nums"><span aria-hidden="true">🖨️</span>&nbsp;<span>{$printText.cart.replace('{n}', String(items.length))}</span></span>
      <span class="min-w-0 flex-1 truncate font-mono text-small text-muted-foreground max-mid:hidden">{codesSummary(ids, 12)}</span>
      <span class="flex-1 mid:hidden"></span>
      <IconButton icon="✕" label={$printText.clearSelection} class="shrink-0 text-muted-foreground" onclick={() => st().setSelected([])} />
      <Button write class="shrink-0 px-4.5 font-semibold" onclick={print}>{$printText.printSelected}</Button>
    </div>
  </div>
{/if}
