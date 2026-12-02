<script lang="ts">
  import NotFound from '$components/shared/NotFound.svelte';
  import DetailLoading from '$components/shared/DetailLoading.svelte';
  import { base } from '$app/paths';
  import { t } from '$lib/i18n';
  import { page } from '$app/state';
  import { createQuery } from '@tanstack/svelte-query';
  import SetlistEditor from '$components/setlist/SetlistEditor.svelte';
  import { stageSetlistQuery } from '$lib/query/stage';
  import { painted } from '$lib/painted';

  let id = $derived(page.params.id ?? '');
  const setlistQ = createQuery(() => ({ ...stageSetlistQuery(id), enabled: !!id }));
</script>

{#if !$painted || setlistQ.isPending}
  <DetailLoading backHref="{base}/setlists" backLabel={$t.notFound.backToSetlists} />
{:else if setlistQ.data}
  <SetlistEditor setlistId={id} />
{:else}
  <NotFound />
{/if}
