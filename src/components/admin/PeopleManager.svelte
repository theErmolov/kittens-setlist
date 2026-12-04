<script lang="ts">
  import OnlineUsersPanel from './OnlineUsersPanel.svelte';
  import { Button } from '$components/ui/button';
  import { Badge } from '$components/ui/badge';
  import { Input } from '$components/ui/input';
  import * as Select from '$components/ui/select';
  import { Toggle } from '$components/ui/toggle';
  import { getCoreRowModel, type ColumnDef } from '@tanstack/table-core';
  import { createSvelteTable, renderSnippet } from '$components/ui/data-table';
  import DataTableView from '$components/shared/DataTableView.svelte';
  import { Alert } from '$components/ui/alert';
  import { Card } from '$components/ui/card';
  import * as Item from '$components/ui/item';
  import * as Empty from '$components/ui/empty';
  import RowActions, { type RowAction } from '$components/shared/RowActions.svelte';
  import ButtonRow from '$components/shared/ButtonRow.svelte';
  import ConfirmDialog from '$components/shared/ConfirmDialog.svelte';
  import { createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { t } from '$lib/i18n';
  import type { BandMusician, Instrument, User, UserRole } from '$lib/types';
  import { cn, INSTRUMENT_ICONS } from '$lib/utils';
  import type { UserPatch } from '$lib/api';
  import { keys, usersQuery } from '$lib/query/queries';
  import { useAdminUserMutations } from '$lib/query/shell';
  import { useStore } from '$lib/store/bridge';
  import { noteStore, peopleStore } from '$lib/store/shell';

  const allInstruments: Instrument[] = ['guitar', 'bass', 'drums', 'keys', 'cajon', 'violin', 'saxophone', 'trumpet', 'percussion', 'vocals'];

  const qc = useQueryClient();
  const usersResult = createQuery(() => usersQuery());
  const users = $derived(usersResult.data ?? []);
  const hasAvatars = $derived(users.some(user => user.photoUrl));
  const mutations = useAdminUserMutations();
  const ps = peopleStore.getState;

  const showArchived = useStore(peopleStore, s => s.showArchived);
  const saving = useStore(peopleStore, s => s.saving);
  const error = useStore(peopleStore, s => s.error);
  const roleSelections = useStore(peopleStore, s => s.roleSelections);
  const approvalMusicianSelections = useStore(peopleStore, s => s.approvalSelections);
  const approvalMusicianNames = useStore(peopleStore, s => s.approvalNames);
  const approvalMusicianInstruments = useStore(peopleStore, s => s.approvalInstruments);
  const editorKind = useStore(peopleStore, s => s.editorKind);
  const editorUserId = useStore(peopleStore, s => s.editorUserId);
  const draftName = useStore(peopleStore, s => s.draftName);
  const draftInstruments = useStore(peopleStore, s => s.draftInstruments);
  const draftMergeTargetId = useStore(peopleStore, s => s.draftMergeTargetId);
  const dragId = useStore(peopleStore, s => s.dragId);
  const dragOverId = useStore(peopleStore, s => s.dragOverId);
  const canDrag = useStore(peopleStore, s => s.canDrag);
  const removeTarget = useStore(peopleStore, s => s.removeTarget);
  const mobile = useStore(noteStore, s => s.mobile);

  let musicians = $derived(
    users
      .filter((user): user is User & { musicianName: string } => Boolean(user.musicianName))
      .sort((a, b) =>
        (a.sortOrder ?? Number.MAX_SAFE_INTEGER) - (b.sortOrder ?? Number.MAX_SAFE_INTEGER)
          || a.musicianName.localeCompare(b.musicianName)
      )
  );
  let mergeTargets = $derived(musicians.filter(user => !user.telegramId));
  let orderedUsers = $derived(users
    .filter(user => $showArchived || user.status !== 'rejected' || user.musicianName)
    .sort(comparePeople));

  // Data Table: rows are the users in their stored display order; the cells are snippets below.
  const columns = $derived<ColumnDef<User>[]>([
    { id: 'person', header: $t.admin.person, meta: { cellClass: 'min-w-0 whitespace-normal' }, cell: ({ row }) => renderSnippet(personCell, row.original) },
    { id: 'musician', header: $t.musicians.title, meta: { cellClass: 'min-w-0 whitespace-normal' }, cell: ({ row }) => renderSnippet(musicianCell, row.original) },
    { id: 'role', header: $t.admin.role, cell: ({ row }) => renderSnippet(roleCell, row.original) },
    { id: 'status', header: $t.admin.status, meta: { headClass: 'text-right', cellClass: 'text-right' }, cell: ({ row }) => renderSnippet(statusCell, row.original) },
    { id: 'actions', header: '', meta: { cellClass: 'w-16' }, cell: ({ row }) => renderSnippet(actionsCell, row.original) },
  ]);
  const table = createSvelteTable<User>({
    get data() { return orderedUsers; },
    get columns() { return columns; },
    getRowId: user => user.id,
    getCoreRowModel: getCoreRowModel(),
  });

  function comparePeople(a: User, b: User): number {
    const rank = (user: User) => {
      if (user.status === 'pending') return 0;
      if (user.musicianName) return 1;
      if (user.status === 'approved') return 2;
      return 3;
    };
    const rankDiff = rank(a) - rank(b);
    if (rankDiff) return rankDiff;
    if (a.musicianName && b.musicianName) {
      const orderDiff = (a.sortOrder ?? Number.MAX_SAFE_INTEGER) - (b.sortOrder ?? Number.MAX_SAFE_INTEGER);
      if (orderDiff) return orderDiff;
    }
    return displayName(a).localeCompare(displayName(b));
  }

  function displayName(user: User): string {
    return [user.firstName, user.lastName].filter(Boolean).join(' ') || user.musicianName || user.id;
  }

  function asMusician(user: User & { musicianName: string }): BandMusician {
    return {
      id: user.id,
      name: user.musicianName,
      ...(user.defaultInstruments ? { defaultInstruments: user.defaultInstruments } : {}),
      ...(user.sortOrder !== undefined ? { sortOrder: user.sortOrder } : {}),
      ...(user.guest !== undefined ? { guest: user.guest } : {}),
    };
  }

  async function refresh() {
    await mutations.refresh();
    ps().clearRoles();
  }

  async function setStatus(user: User, status: 'approved' | 'rejected') {
    const s = ps();
    s.setSaving(user.id);
    s.setError(false);
    try {
      const patch: UserPatch = {
        status,
        role: s.roleSelections[user.id] ?? user.role ?? 'reader',
      };
      const choice = s.approvalSelections[user.id] ?? '';
      if (status === 'approved' && !user.musicianName && choice === '__new__') {
        const name = s.approvalNames[user.id]?.trim();
        if (!name) return;
        patch.musicianName = name;
        patch.defaultInstruments = s.approvalInstruments[user.id] ?? [];
        patch.sortOrder = musicians.length;
      } else if (status === 'approved' && !user.musicianName && choice) {
        patch.mergeIntoUserId = choice;
      }
      await mutations.patchUser.mutateAsync({ id: user.id, patch });
      await refresh();
    } catch {
      ps().setError(true);
    } finally {
      ps().setSaving(null);
    }
  }

  async function saveRole(user: User, role: UserRole) {
    ps().setSaving(user.id);
    ps().setError(false);
    try {
      await mutations.patchUser.mutateAsync({ id: user.id, patch: { role } });
      await refresh();
    } catch {
      ps().setRole(user.id, user.role ?? 'reader');
      ps().setError(true);
    } finally {
      ps().setSaving(null);
    }
  }

  function handleRoleChange(user: User, role: UserRole) {
    ps().setRole(user.id, role);
    if (user.status === 'approved') void saveRole(user, role);
  }

  async function saveMusician() {
    const s = ps();
    const kind = s.editorKind;
    if (!kind) return;
    const userId = s.editorUserId;
    const name = s.draftName.trim();
    s.setSaving(userId ?? '__new__');
    s.setError(false);
    try {
      if (kind === 'standalone') {
        if (!name) return;
        await mutations.addMusician.mutateAsync({
          name,
          defaultInstruments: s.draftInstruments,
          sortOrder: musicians.length,
        });
      } else if (kind === 'attach' && userId) {
        if (s.draftMergeTargetId) {
          await mutations.patchUser.mutateAsync({ id: userId, patch: { mergeIntoUserId: s.draftMergeTargetId } });
        } else {
          if (!name) return;
          await mutations.patchUser.mutateAsync({
            id: userId,
            patch: { musicianName: name, defaultInstruments: s.draftInstruments, sortOrder: musicians.length },
          });
        }
      } else if (kind === 'edit' && userId) {
        const user = users.find(item => item.id === userId);
        if (!user?.musicianName || !name) return;
        await mutations.updateMusician.mutateAsync({
          ...asMusician(user as User & { musicianName: string }),
          name,
          defaultInstruments: s.draftInstruments,
        });
      }
      ps().cancelEditor();
      await refresh();
    } catch {
      ps().setError(true);
    } finally {
      ps().setSaving(null);
    }
  }

  async function removeMusician(id: string) {
    ps().setRemoveTarget(null);
    ps().setSaving(id);
    ps().setError(false);
    try {
      await mutations.deleteMusician.mutateAsync(id);
      await refresh();
    } catch {
      ps().setError(true);
    } finally {
      ps().setSaving(null);
    }
  }

  function onDragOver(event: DragEvent, id: string) {
    event.preventDefault();
    ps().setDragOver(id);
  }

  function dragProps(user: User) {
    const draggable = $canDrag && Boolean(user.musicianName);
    return {
      draggable: draggable && !$editorKind,
      ondragstart: draggable ? () => ps().setDrag(user.id) : undefined,
      ondragover: draggable ? (event: DragEvent) => onDragOver(event, user.id) : undefined,
      ondrop: draggable ? onDrop : undefined,
      ondragend: draggable ? () => ps().resetDrag() : undefined,
    };
  }

  function isDragTarget(user: User) {
    return $dragOverId === user.id && $dragId !== user.id;
  }

  async function onDrop(event: DragEvent) {
    event.preventDefault();
    const { dragId: from_, dragOverId: to_ } = ps();
    if (!from_ || !to_ || from_ === to_) {
      ps().resetDrag();
      return;
    }
    const reordered = [...musicians];
    const from = reordered.findIndex(user => user.id === from_);
    const to = reordered.findIndex(user => user.id === to_);
    if (from < 0 || to < 0) return;
    const [moved] = reordered.splice(from, 1);
    reordered.splice(to, 0, moved);
    const orderById = new Map(reordered.map((user, index) => [user.id, index]));
    qc.setQueryData<User[]>(keys.users, old => (old ?? []).map(user => orderById.has(user.id) ? { ...user, sortOrder: orderById.get(user.id) } : user));
    ps().resetDrag();
    ps().setError(false);
    try {
      await Promise.all(reordered.map((user, index) => mutations.updateMusician.mutateAsync({ ...asMusician(user), sortOrder: index })));
      await refresh();
    } catch {
      ps().setError(true);
      await refresh();
    }
  }

  // Row actions («⋯» menu): the same actions the inline buttons offered, by user state; destructive ones last.
  function rowActions(user: User): RowAction[] {
    const out: RowAction[] = [];
    const canAct = Boolean(user.telegramId) && !user.isAdmin;
    const approveBlocked = user.status === 'pending' && $approvalMusicianSelections[user.id] === '__new__' && !$approvalMusicianNames[user.id]?.trim();
    if (canAct && user.status !== 'approved') out.push({ icon: '✅', label: $t.admin.approve, disabled: approveBlocked, onselect: () => void setStatus(user, 'approved') });
    if ($editorUserId !== user.id) {
      if (user.musicianName) out.push({ icon: '✏️', label: $t.common.edit, onselect: () => ps().startEdit(user.id, user.musicianName ?? '', user.defaultInstruments ?? []) });
      else if (user.status !== 'pending') out.push({ icon: '🎸', label: $t.admin.makeMusician, onselect: () => ps().startAttach(user.id) });
    }
    const destructive: RowAction[] = [];
    if (canAct && user.status === 'pending') destructive.push({ icon: '❌', label: $t.admin.archiveRequest, destructive: true, onselect: () => void setStatus(user, 'rejected') });
    if (canAct && user.status === 'approved') destructive.push({ icon: '🚫', label: $t.admin.revoke, destructive: true, onselect: () => void setStatus(user, 'rejected') });
    if (user.musicianName && $editorUserId !== user.id) destructive.push({ icon: '🗑️', label: $t.budget.delete, destructive: true, onselect: () => ps().setRemoveTarget({ id: user.id, linked: Boolean(user.telegramId) }) });
    if (destructive.length && out.length) destructive[0].separatorBefore = true;
    return [...out, ...destructive];
  }

  const btnCls = 'whitespace-nowrap';
  const NONE = '__none__';
  const roleLabel = (role: string) => role === 'writer' ? $t.admin.roleWriter : $t.admin.roleReader;

  function statusLabel(user: User): string {
    if (user.status === 'pending') return $t.admin.pending;
    if (user.status === 'rejected') return $t.admin.rejected;
    return $t.admin.approved;
  }
</script>

<OnlineUsersPanel />

<section class="mb-7 max-mid:mb-4">
  <ButtonRow justify="end" wrap class="mb-2.5 max-mid:justify-start">
    {#if users.some(user => user.status === 'rejected' && !user.musicianName)}
      <Toggle variant="outline" pressed={$showArchived} onPressedChange={ps().setShowArchived}>{$t.admin.showArchived}</Toggle>
    {/if}
    <Button onclick={() => ps().startStandalone()}>{$t.musicians.addBtn}</Button>
  </ButtonRow>

  {#if $error}<Alert variant="destructive" class="error mb-2 border-0 bg-transparent p-0 text-small">{$t.common.requestFailed}</Alert>{/if}

  {#if $editorKind === 'standalone'}
    <Card class="standalone-editor mb-2.5 gap-0 rounded-soft p-3">
      {@render MusicianEditor()}
    </Card>
  {/if}

  {#if usersResult.isError && !usersResult.data}
    <Alert variant="destructive">{$t.common.requestFailed}</Alert>
  {:else if orderedUsers.length === 0}
    <Empty.Root class="border">
      <Empty.Header><Empty.Description>{$t.admin.empty}</Empty.Description></Empty.Header>
    </Empty.Root>
  {:else if $mobile}
    <Item.Group class="gap-2" aria-label={$t.admin.users}>
      {#each orderedUsers as user (user.id)}
        <Item.Root role="listitem" variant="outline" size="xs" {...dragProps(user)}
          class={cn('bg-card', isDragTarget(user) && 'shadow-[inset_0_2px_var(--primary)]')}>
          <div class="grid min-w-0 flex-[1_1_16rem] grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] items-center gap-2">
            {@render personCell(user, true)}
            <div class="min-w-0">
              {#if user.musicianName && $editorUserId !== user.id}{@render musicianSummary(user, true)}{/if}
            </div>
          </div>
          <div class="ml-auto grid min-h-10 shrink-0 grid-cols-[6.5rem_5.75rem_2.5rem] items-center gap-2">
            <div>{@render roleCell(user)}</div>
            <div class="text-right leading-tight">{@render statusCell(user)}</div>
            <div>{@render actionsCell(user)}</div>
          </div>
          {#if $editorUserId === user.id || (!user.musicianName && user.status === 'pending')}
            <div class="w-full min-w-0 border-t pt-2">
              <div class="max-w-sm">{@render musicianCell(user)}</div>
            </div>
          {/if}
        </Item.Root>
      {/each}
    </Item.Group>
  {:else}
    <DataTableView {table}
      rowClass={row => isDragTarget(row.original) ? 'shadow-[inset_0_2px_var(--primary)]' : undefined}
      rowProps={row => dragProps(row.original)}
    />
  {/if}
</section>

<ConfirmDialog
  open={$removeTarget !== null}
  description={$removeTarget?.linked ? $t.musicians.removeConfirm : $t.musicians.deleteConfirm}
  confirmLabel={$removeTarget?.linked ? $t.editor.remove : $t.budget.delete}
  onopenchange={open => { if (!open) ps().setRemoveTarget(null); }}
  onconfirm={() => { const target = ps().removeTarget; if (target) return removeMusician(target.id); }}
/>

{#snippet personCell(user: User, compact = false)}
  <div class="flex min-w-0 items-center gap-2">
    {#if $canDrag}
      <span class="w-4 shrink-0 select-none text-muted-foreground" class:cursor-grab={!!user.musicianName} title={user.musicianName ? $t.admin.dragToReorder : undefined}>{user.musicianName ? '⠿' : ''}</span>
    {/if}
    {#if hasAvatars}
      <span class="size-8 shrink-0">
        {#if user.photoUrl}<img class="size-full rounded-full" src={user.photoUrl} alt="" />{/if}
      </span>
    {/if}
    <div class={cn('flex min-w-0 items-baseline gap-x-2', compact ? 'flex-wrap' : 'overflow-hidden whitespace-nowrap')}>
      <span class={cn('max-w-full font-semibold', compact ? 'wrap-anywhere text-small' : 'shrink-0 truncate text-body-lg')} title={displayName(user)}>{displayName(user)}</span>
      {#if user.username}<span class="max-w-full truncate text-small text-muted-foreground" title="@{user.username}">@{user.username}</span>{/if}
    </div>
  </div>
{/snippet}

{#snippet statusCell(user: User)}
  {#if user.isAdmin}
    <Badge variant="secondary" class="bg-primary px-1.5 text-micro font-bold uppercase text-primary-foreground-ink">{$t.admin.adminBadge}</Badge>
  {:else if user.telegramId}
    <Badge variant="secondary" class="px-1.5 text-micro font-bold uppercase {user.status === 'pending' ? 'bg-warning-soft text-warning-ink' : user.status === 'rejected' ? 'bg-danger-soft text-danger-ink' : 'bg-success-soft text-success-ink'}">{statusLabel(user)}</Badge>
  {:else}
    <span class="text-small text-muted-foreground max-mid:text-tiny">{$t.admin.noTelegramAccess}</span>
  {/if}
{/snippet}

{#snippet roleCell(user: User)}
  {#if user.telegramId && !user.isAdmin}
    {@const role = $roleSelections[user.id] ?? user.role ?? 'reader'}
    <Select.Root type="single" value={role} disabled={$saving === user.id} onValueChange={v => handleRoleChange(user, v as UserRole)}>
      <Select.Trigger class="bg-control-bg text-small max-mid:w-full" aria-label={$t.admin.role}>{roleLabel(role)}</Select.Trigger>
      <Select.Content>
        <Select.Item value="writer" label={$t.admin.roleWriter} />
        <Select.Item value="reader" label={$t.admin.roleReader} />
      </Select.Content>
    </Select.Root>
  {/if}
{/snippet}

{#snippet actionsCell(user: User)}
  {@const actions = rowActions(user)}
  {#if actions.length}<RowActions inline {actions} disabled={$saving === user.id} />{/if}
{/snippet}

{#snippet musicianCell(user: User)}
  {#if $editorUserId === user.id}
    {@render MusicianEditor()}
  {:else if user.musicianName}
    {@render musicianSummary(user)}
  {:else if user.status === 'pending'}
    <div class="approval-musician flex w-full min-w-0 flex-col items-start gap-1.75">
      {@render musicianSelect($approvalMusicianSelections[user.id] ?? '', v => ps().setApprovalSelection(user.id, v), $t.admin.accessOnly, true)}
      {#if $approvalMusicianSelections[user.id] === '__new__'}
        <Input class="bg-control-bg text-small max-mid:text-base" value={$approvalMusicianNames[user.id] ?? ''} oninput={event => ps().setApprovalName(user.id, event.currentTarget.value)} placeholder={$t.musicians.name} aria-label={$t.musicians.name} />
        {@render instrumentToggles($approvalMusicianInstruments[user.id] ?? [], instrument => ps().toggleApprovalInstrument(user.id, instrument))}
      {/if}
    </div>
  {/if}
{/snippet}

{#snippet musicianSummary(user: User, compact = false)}
  <div class="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
    <span class={cn('wrap-anywhere font-semibold', compact ? 'text-small' : 'text-body-lg')}>{user.musicianName}</span>
    {#if user.defaultInstruments?.length}
      <span class="flex flex-wrap items-center gap-1">
        {#each user.defaultInstruments as instrument}
          <span title={$t.instrument[instrument]}>{INSTRUMENT_ICONS[instrument]}</span>
        {/each}
      </span>
    {:else}
      <span class="text-small text-muted-foreground">{$t.musicians.free}</span>
    {/if}
  </div>
{/snippet}

{#snippet musicianSelect(value: string, onChange: (value: string) => void, noneLabel: string, withNew: boolean)}
  {@const current = value || NONE}
  <Select.Root type="single" value={current} onValueChange={v => onChange(v === NONE ? '' : v)}>
    <Select.Trigger class="musician-select w-full bg-control-bg text-small max-mid:text-base" aria-label={$t.musicians.title}>
      <span class="min-w-0 truncate">{current === NONE ? noneLabel : current === '__new__' ? $t.admin.newMusician : `${$t.admin.mergeMusician}: ${musicians.find(m => m.id === current)?.musicianName ?? ''}`}</span>
    </Select.Trigger>
    <Select.Content>
      <Select.Item value={NONE} label={noneLabel} />
      {#if withNew}<Select.Item value="__new__" label={$t.admin.newMusician} />{/if}
      {#each mergeTargets as musician (musician.id)}
        <Select.Item value={musician.id} label="{$t.admin.mergeMusician}: {musician.musicianName}" />
      {/each}
    </Select.Content>
  </Select.Root>
{/snippet}

{#snippet instrumentToggles(selected: Instrument[], toggle: (instrument: Instrument) => void)}
  <div class="instrument-buttons flex flex-wrap gap-2">
    {#each allInstruments as instrument}
      <Toggle variant="outline" class="instrument-btn p-0 on:border-primary-ink on:bg-primary on:text-primary-foreground hover:on:bg-primary/90"
        pressed={selected.includes(instrument)} onPressedChange={() => toggle(instrument)} title={$t.instrument[instrument]} aria-label={$t.instrument[instrument]}>{INSTRUMENT_ICONS[instrument]}</Toggle>
    {/each}
  </div>
{/snippet}

{#snippet MusicianEditor()}
  <div class="musician-editor flex w-full min-w-0 flex-col items-start gap-1.75">
    {#if $editorKind === 'attach' && mergeTargets.length > 0}
      {@render musicianSelect($draftMergeTargetId, v => ps().setDraftMergeTarget(v), $t.admin.newMusician, false)}
    {/if}
    {#if !$draftMergeTargetId}
      <Input class="bg-control-bg text-small max-mid:text-base" value={$draftName} oninput={event => ps().setDraftName(event.currentTarget.value)} placeholder={$t.musicians.name} aria-label={$t.musicians.name} />
      {@render instrumentToggles($draftInstruments, instrument => ps().toggleDraftInstrument(instrument))}
    {/if}
    <ButtonRow class="editor-actions">
      <Button variant="outline" class={btnCls} onclick={() => ps().cancelEditor()}>{$t.musicians.cancel}</Button>
      <Button class={btnCls} disabled={$saving !== null || (!$draftMergeTargetId && !$draftName.trim())} onclick={saveMusician}>{$t.musicians.save}</Button>
    </ButtonRow>
  </div>
{/snippet}
