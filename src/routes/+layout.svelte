<script lang="ts">
  import '../app.css';
  import { PersistQueryClientProvider } from '@tanstack/svelte-query-persist-client';
  import { queryClient } from '$lib/query/client';
  import { persistOptions, refreshRestored } from '$lib/query/persist';
  import AppShell from '$components/shared/AppShell.svelte';

  let { children } = $props();
</script>

<!-- The previous session's data is restored first and shown at once; then everything is marked stale, so what is on screen refreshes in the background
     (the old data stays in place until the new one arrives) and every other list refreshes the next time it is opened. -->
<PersistQueryClientProvider client={queryClient} {persistOptions} onSuccess={() => { void refreshRestored(queryClient); }}>
  <AppShell>{@render children()}</AppShell>
</PersistQueryClientProvider>
