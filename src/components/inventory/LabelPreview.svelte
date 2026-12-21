<script lang="ts">
  /**
   * How a printed label reads: "🐱 XL-014". A cable gets a flag laid out as printed (api/src/print/layout.ts):
   * "🐱 XL-014 ┆ XL-014 🐱" — the cats at the outer ends, the blank centre (around the cable) between the codes.
   */
  import { LABEL_MARK } from '$lib/inventory';
  import { inventoryText } from '$lib/inventoryI18n';
  import { cn } from '$lib/utils';

  let { code, flag = false, class: className }: { code: string; flag?: boolean; class?: string } = $props();
</script>

{#snippet half(catFirst: boolean)}
  <span class="inline-flex items-center gap-1.5 whitespace-nowrap">
    {#if catFirst}<span aria-hidden="true">{LABEL_MARK}</span>{/if}{code}{#if !catFirst}<span aria-hidden="true">{LABEL_MARK}</span>{/if}
  </span>
{/snippet}

<span
  class={cn('inline-flex items-center gap-2.5 rounded-sm border border-border bg-background px-2.5 py-1 font-mono text-body font-bold tracking-wide text-foreground', className)}
  title={flag ? $inventoryText.flag : $inventoryText.sticker}
>
  {@render half(true)}
  {#if flag}
    <span class="self-stretch border-l border-dashed border-border" aria-hidden="true"></span>
    <span aria-hidden="true" class="contents">{@render half(false)}</span>
  {/if}
</span>
