<script lang="ts">
  import { createQuery } from '@tanstack/svelte-query';
  import { currentUser } from '$lib/auth';
  import { online, OFFLINE_ICON } from '$lib/online';
  import { t } from '$lib/i18n';
  import { notificationPreferencesQuery } from '$lib/query/queries';
  import { useUpdateNotificationPreferences } from '$lib/query/shell';
  import { rehearsalText as rt } from '$lib/rehearsalI18n';
  import { Switch } from '$components/ui/switch';
  import { Label } from '$components/ui/label';
  import TelegramIcon from './TelegramIcon.svelte';

  const prefs = createQuery(() => ({
    ...notificationPreferencesQuery(),
    enabled: $currentUser?.status === 'approved' && !!$currentUser.telegramId,
  }));
  const update = useUpdateNotificationPreferences();
  const enabled = $derived(prefs.data?.enabled ?? true);
  const loading = $derived(prefs.isPending);
  // Without a connection the settings cannot change (or load): a small offline icon instead of an error message.
  const error = $derived($online && (prefs.isError || update.isError) ? $rt.notificationsError : '');
  const id = $props.id();
</script>

{#if $currentUser?.status === 'approved' && $currentUser.telegramId}
  <div class="reminder-setting min-w-0">
    <!-- Bordered chip around the switch and its two-line label. -->
    <div class="flex h-10 w-fit items-center gap-2.5 rounded-lg border bg-background px-2.5">
      <!-- Controlled: the visible state always follows the server value (reverts on failure). -->
      {#if $online}
        <Switch id="{id}-reminders" bind:checked={() => enabled, v => update.mutate(v)} disabled={loading || update.isPending} />
      {:else}
        <!-- No connection: the setting can neither load nor change, so an offline icon takes the switch's place (no error message). -->
        <span class="inline-flex w-9 justify-center text-lead leading-none" role="img" aria-label={$t.common.offline} title={$t.common.offline}>{OFFLINE_ICON}</span>
      {/if}
<!-- «Напоминать / мне в [Telegram]» on two lines at every size (the full text stays as the tooltip). -->
      <Label for="{id}-reminders" title={$rt.personalReminders} class="{$online ? 'cursor-pointer' : 'pointer-events-none'} text-small leading-compact font-normal whitespace-nowrap {loading || update.isPending || !$online ? 'opacity-50' : ''}"><span class="flex flex-col">{$rt.remindShort}<span class="inline-flex items-center gap-1">{$rt.remindShortMe} <TelegramIcon class="size-3.5 shrink-0" /></span></span></Label>
    </div>
    {#if error}<p class="mt-2 text-destructive" role="alert">{error}</p>{/if}
  </div>
{/if}
