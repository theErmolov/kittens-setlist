<script lang="ts">
  /**
   * What a detail page shows at once while its data is on the way: the same top bar as the loaded page (a back button to the list) and the loader below it,
   * so opening a page never looks like nothing happened.
   */
  import IconButton from './IconButton.svelte';
  import LoadingCat from './LoadingCat.svelte';

  let { backHref, backLabel }: { backHref: string; backLabel: string } = $props();
</script>

<div class="sticky top-14 z-10 flex items-center gap-x-2 border-b bg-card px-2 py-1 shadow-sm">
  <IconButton icon="←" label={backLabel} href={backHref} />
</div>
<LoadingCat />
