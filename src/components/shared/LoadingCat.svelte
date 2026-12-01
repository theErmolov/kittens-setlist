<script lang="ts">
  import LogoCat from './LogoCat.svelte';
  import { lang } from '$lib/i18n';

  /** Centred over the nearest positioned ancestor (a block that is loading) instead of the viewport (a whole page). */
  let { inline = false }: { inline?: boolean } = $props();
</script>

<span class="loading-cat" class:inline role="status" aria-label={$lang === 'ru' ? 'Загрузка' : 'Loading'}>
  <span class="spinner" aria-hidden="true"><LogoCat size={40} /></span>
</span>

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
