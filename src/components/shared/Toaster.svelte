<script lang="ts">
  import IconButton from '$components/shared/IconButton.svelte';
  import { t } from '$lib/i18n';
  import { useStore } from '$lib/store/bridge';
  import { toastStore } from '$lib/store/toast';

  const toasts = useStore(toastStore, s => s.toasts);
  const { dismiss } = toastStore.getState();
</script>

<!-- Top middle on small screens (the bottom has the action bars), bottom right from mid up. -->
<div class="pointer-events-none fixed inset-x-0 top-3 z-100 flex flex-col items-center gap-2 px-3 mid:inset-x-auto mid:top-auto mid:right-4 mid:bottom-4 mid:items-end mid:px-0" role="status" aria-live="polite">
  {#each $toasts as toast (toast.id)}
    <div class="pointer-events-auto flex max-w-md items-center gap-2 rounded-lg border border-danger-border bg-card py-1.5 pr-1.5 pl-4 text-body font-semibold text-danger-ink shadow-lg">
      <span class="min-w-0 flex-1">{toast.message}</span>
      <IconButton icon="✕" label={$t.common.close} onclick={() => dismiss(toast.id)} />
    </div>
  {/each}
</div>
