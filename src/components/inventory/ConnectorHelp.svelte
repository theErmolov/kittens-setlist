<script lang="ts">
  /**
   * "What does this plug look like": a ❓ right after one power-plug choice, showing that connector's photo. Opens on
   * hover (desktop) and on tap (phones). Photos are from Wikimedia Commons (free licences, credited under each; see
   * docs/printing.md).
   */
  import * as Popover from '$components/ui/popover';
  import { buttonVariants } from '$components/ui/button';
  import { base } from '$app/paths';
  import { inventoryText } from '$lib/inventoryI18n';
  import { useStore } from '$lib/store/bridge';
  import { inventoryStore } from '$lib/store/inventory';
  import { cn } from '$lib/utils';

  let { kind }: { kind: string } = $props();

  /** Photos in static/connectors/, with their Commons page, author and licence. */
  const PHOTOS: Record<string, { file: string; page: string; author: string; licence: string }> = {
    C13: { file: 'C13.jpg', page: 'IEC_60320_C13_connector.jpg', author: 'Christiankral', licence: 'CC BY 4.0' },
    C7: { file: 'C7.jpg', page: 'IEC_60320_C7_connector.jpg', author: 'Swift.Hg', licence: 'CC BY-SA 3.0' },
    C5: { file: 'C5.jpg', page: 'IEC_60320_C5_connector.jpg', author: 'Swift.Hg', licence: 'CC BY-SA 3.0' },
    powerCON: { file: 'powerCON.jpg', page: 'Neutrik_PowerCON_type_B.jpg', author: 'DJSparky', licence: 'CC BY-SA 4.0' },
  };

  const st = inventoryStore.getState;
  const shown = useStore(inventoryStore, s => s.connectorHelp);
  const photo = $derived(PHOTOS[kind]);
  const open = $derived($shown === kind);
  const set = (value: boolean) => st().setConnectorHelp(value ? kind : open ? null : $shown);
</script>

{#if photo}
  <Popover.Root {open} onOpenChange={set}>
    <Popover.Trigger type="button" aria-label={$inventoryText.connectorHelp.replace('{kind}', kind)}
      class={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'shrink-0 text-muted-foreground')}
      onpointerenter={e => { if (e.pointerType === 'mouse') set(true); }}
      onpointerleave={e => { if (e.pointerType === 'mouse') set(false); }}>❓</Popover.Trigger>
    <Popover.Content side="bottom" align="start" collisionPadding={8} class="flex w-60 flex-col gap-1 p-2.5"
      onOpenAutoFocus={e => e.preventDefault()} onCloseAutoFocus={e => e.preventDefault()}>
      <img src="{base}/connectors/{photo.file}" alt={kind} class="aspect-4/3 w-full rounded-md border border-border bg-background object-cover" />
      <span class="text-body font-semibold">{kind}</span>
      <span class="text-small text-muted-foreground">{$inventoryText.connectorHints[kind]}</span>
      <a class="text-micro text-muted-foreground underline-offset-2 hover:underline" href="https://commons.wikimedia.org/wiki/File:{photo.page}" target="_blank" rel="noopener noreferrer">
        {photo.author}, {photo.licence}
      </a>
    </Popover.Content>
  </Popover.Root>
{/if}
