<script lang="ts">
  /**
   * "Which plug is which": a ❓ next to the power-plug choice opens photos of each connector. A click popover rather than a
   * hover tooltip, so it works on phones too. Photos are from Wikimedia Commons (free licences, credited under each).
   */
  import * as Popover from '$components/ui/popover';
  import { buttonVariants } from '$components/ui/button';
  import { inventoryText } from '$lib/inventoryI18n';
  import { base } from '$app/paths';
  import { cn } from '$lib/utils';

  let { kinds }: { kinds: string[] } = $props();

  /** Photos in static/connectors/, with their Commons page, author and licence. */
  const PHOTOS: Record<string, { file: string; page: string; author: string; licence: string }> = {
    C13: { file: 'C13.jpg', page: 'IEC_60320_C13_connector.jpg', author: 'Christiankral', licence: 'CC BY 4.0' },
    C7: { file: 'C7.jpg', page: 'IEC_60320_C7_connector.jpg', author: 'Swift.Hg', licence: 'CC BY-SA 3.0' },
    C5: { file: 'C5.jpg', page: 'IEC_60320_C5_connector.jpg', author: 'Swift.Hg', licence: 'CC BY-SA 3.0' },
    powerCON: { file: 'powerCON.jpg', page: 'Neutrik_PowerCON_type_B.jpg', author: 'DJSparky', licence: 'CC BY-SA 4.0' },
  };
  const shown = $derived(kinds.filter(k => PHOTOS[k]));
</script>

{#if shown.length}
  <Popover.Root>
    <Popover.Trigger type="button" aria-label={$inventoryText.connectorHelp} title={$inventoryText.connectorHelp}
      class={cn(buttonVariants({ variant: 'outline', size: 'icon' }), 'shrink-0 text-muted-foreground')}>❓</Popover.Trigger>
    <Popover.Content side="bottom" align="start" collisionPadding={8} class="w-[min(40rem,calc(100vw-16px))] p-3">
      <ul class="grid grid-cols-2 gap-3 mid:grid-cols-4">
        {#each shown as kind (kind)}
          {@const photo = PHOTOS[kind]}
          <li class="flex min-w-0 flex-col gap-1">
            <img src="{base}/connectors/{photo.file}" alt={kind} loading="lazy" class="aspect-4/3 w-full rounded-md border border-border bg-background object-cover" />
            <span class="text-body font-semibold">{$inventoryText.kinds[kind] ?? kind}</span>
            <span class="text-small text-muted-foreground">{$inventoryText.connectorHints[kind]}</span>
            <a class="text-micro text-muted-foreground underline-offset-2 hover:underline" href="https://commons.wikimedia.org/wiki/File:{photo.page}" target="_blank" rel="noopener noreferrer">
              {photo.author}, {photo.licence}
            </a>
          </li>
        {/each}
      </ul>
    </Popover.Content>
  </Popover.Root>
{/if}
