<script lang="ts">
  import LogoCat from './LogoCat.svelte';
  import { lang, t } from '$lib/i18n';
  import { connection, OFFLINE_ICON } from '$lib/online';

  /** Centred over the nearest positioned ancestor (a block that is loading) instead of the viewport (a whole page). */
  let { inline = false }: { inline?: boolean } = $props();
</script>

{#if $connection !== 'offline'}
  <span class="loading-cat" class:inline role="status" aria-label={$lang === 'ru' ? 'Загрузка' : 'Loading'}>
    <span class="spinner" aria-hidden="true"><LogoCat size={40} /></span>
  </span>
{:else}
  <!-- Offline for certain, the data is not here and cannot come: just the offline icon instead of spinning for ever (the loader returns when the connection does). -->
  <span class="loading-cat" class:inline role="status" aria-label={$t.common.offline}>
    <span class="text-4xl leading-none" aria-hidden="true">{OFFLINE_ICON}</span>
  </span>
{/if}

<style>
  .loading-cat {
    position: fixed;
    left: 50%;
    /* Centre in the viewport below the app's 56px navigation bar. */
    top: calc(50dvh + 28px);
    transform: translate(-50%, -50%);
    display: flex;
    pointer-events: none;
  }
  .loading-cat.inline { position: absolute; left: 50%; top: 50%; z-index: 1; }
  .spinner { display: block; animation: spin 1.5s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) {
    .spinner { animation: none; }
  }
</style>
