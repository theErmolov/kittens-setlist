<script lang="ts">
  import LoadingCat from '$components/shared/LoadingCat.svelte';
  import { lang } from '$lib/i18n';
  import { printText } from '$lib/printI18n';
  import { currentUser, authLoading } from '$lib/auth';
  import { createQuery } from '@tanstack/svelte-query';
  import { printAgentsQuery, printJobsQuery } from '$lib/query/queries';
  import { usePrintMutations } from '$lib/query/shell';
  import { useStore } from '$lib/store/bridge';
  import { printStore } from '$lib/store/print';
  import { showToast } from '$lib/store/toast';
  import { agentOnline, canReprint, codesSummary, formatWhen, isActive } from '$lib/print';
  import type { PrintAgentInfo, PrintJob } from '$lib/types';
  import { Button } from '$components/ui/button';
  import { Input } from '$components/ui/input';
  import { Label } from '$components/ui/label';
  import { getCoreRowModel, type ColumnDef } from '@tanstack/table-core';
  import { createSvelteTable, renderSnippet } from '$components/ui/data-table';
  import DataTableView from '$components/shared/DataTableView.svelte';
  import * as Empty from '$components/ui/empty';
  import IconButton from '$components/shared/IconButton.svelte';
  import RowActions, { type RowAction } from '$components/shared/RowActions.svelte';
  import ConfirmDialog from '$components/shared/ConfirmDialog.svelte';
  import PrintLabelsModal from '$components/inventory/PrintLabelsModal.svelte';
  import PrintStatusBadge from '$components/inventory/PrintStatusBadge.svelte';

  const isAdminUser = $derived(!$authLoading && $currentUser?.isAdmin === true);
  // Poll while something is queued or printing, so the list follows the agent.
  const jobs = createQuery(() => ({
    ...printJobsQuery(), enabled: isAdminUser,
    refetchInterval: query => ((query.state.data ?? []).some(j => isActive(j.status)) ? 3000 : 15_000),
  }));
  const agents = createQuery(() => ({ ...printAgentsQuery(), enabled: isAdminUser, refetchInterval: 10_000 }));
  const mutations = usePrintMutations();

  const st = printStore.getState;
  const printing = useStore(printStore, s => s.itemIds);
  const pairCode = useStore(printStore, s => s.pairCode);
  const deleteJobId = useStore(printStore, s => s.deleteJobId);
  const revokeAgentId = useStore(printStore, s => s.revokeAgentId);

  // Drafts belong to the print dialog; the list shows what was sent.
  const sent = $derived((jobs.data ?? []).filter(j => j.status !== 'DRAFT'));
  const revokeTarget = $derived((agents.data ?? []).find(a => a.id === $revokeAgentId));

  async function pair(e: SubmitEvent) {
    e.preventDefault();
    const code = st().pairCode.trim();
    if (!code) return;
    try {
      await mutations.approveAgent.mutateAsync(code);
      st().setPairCode('');
    } catch { showToast($printText.pairError); }
  }

  function agentLine(a: PrintAgentInfo): string {
    if (a.status === 'pending') return $printText.pending.replace('{code}', a.code ?? '');
    if (agentOnline(a, Date.now())) return [$printText.online, a.message].filter(Boolean).join(' · ');
    return [$printText.offline, a.lastSeenAt ? $printText.lastSeen.replace('{when}', formatWhen(a.lastSeenAt, $lang)) : ''].filter(Boolean).join(' · ');
  }

  async function retry(job: PrintJob) {
    try { await mutations.confirm.mutateAsync(job.id); } catch { showToast($printText.requestFailed); }
  }

  function jobActions(job: PrintJob): RowAction[] {
    return [
      { icon: '🔍', label: $printText.open, primary: true, onselect: () => st().openJob(job.id, job.items.map(i => i.id)) },
      { icon: '🗑️', label: $printText.delete, destructive: true, write: true, separatorBefore: true, onselect: () => st().setDeleteJob(job.id) },
    ];
  }

  const columns = $derived<ColumnDef<PrintJob>[]>([
    { id: 'created', header: $printText.cols.created, meta: { cellClass: 'whitespace-nowrap max-mid:basis-full' }, cell: ({ row }) => formatWhen(row.original.confirmedAt ?? row.original.createdAt, $lang) },
    { id: 'labels', header: $printText.cols.labels, meta: { cellClass: 'whitespace-normal font-mono' }, cell: ({ row }) => codesSummary(row.original.items.map(i => i.id)) },
    { id: 'status', header: $printText.cols.status, cell: ({ row }) => renderSnippet(statusCell, row.original) },
    { id: 'actions', header: '', meta: { cellClass: 'w-1 whitespace-nowrap max-mid:ml-auto' }, cell: ({ row }) => renderSnippet(actionsCell, row.original) },
  ]);
  const table = createSvelteTable<PrintJob>({
    get data() { return sent; },
    get columns() { return columns; },
    getRowId: j => j.id,
    getCoreRowModel: getCoreRowModel(),
  });

  async function handleDelete() {
    const id = st().deleteJobId;
    st().setDeleteJob(null);
    if (!id) return;
    try { await mutations.remove.mutateAsync(id); } catch { showToast($printText.requestFailed); }
  }

  async function handleRevoke() {
    const id = st().revokeAgentId;
    st().setRevokeAgent(null);
    if (!id) return;
    try { await mutations.revokeAgent.mutateAsync(id); } catch { showToast($printText.requestFailed); }
  }
</script>

{#if $currentUser?.isAdmin}
  {#if jobs.isPending || agents.isPending}
    <LoadingCat />
  {:else}
    <section class="mb-8" aria-labelledby="print-printer">
      <h2 id="print-printer" class="mb-3 text-title font-bold">{$printText.printerTitle}</h2>
      {#if agents.data?.length}
        <ul class="mb-4 flex flex-col gap-2">
          {#each agents.data as agent (agent.id)}
            <li class="flex items-center gap-3">
              <span aria-hidden="true" class="size-2.5 shrink-0 rounded-full {agentOnline(agent, Date.now()) ? 'bg-success' : 'bg-neutral-border'}"></span>
              <span class="min-w-0">
                <span class="font-semibold">{agent.name}</span>
                <span class="block text-small text-muted-foreground">{agentLine(agent)}</span>
              </span>
              <IconButton icon="🗑️" write label={$printText.revoke} class="ml-auto text-muted-foreground hover:border-destructive" onclick={() => st().setRevokeAgent(agent.id)} />
            </li>
          {/each}
        </ul>
      {:else}
        <p class="mb-4 max-w-160 text-body text-muted-foreground">{$printText.agentsEmpty}</p>
      {/if}
      <form class="flex flex-wrap items-end gap-2" onsubmit={pair}>
        <div class="flex flex-col gap-1.5">
          <Label for="print-pair" class="text-body font-normal text-muted-foreground">{$printText.pairLabel}</Label>
          <Input id="print-pair" class="w-40 font-mono uppercase" autocomplete="off" value={$pairCode} oninput={e => st().setPairCode(e.currentTarget.value)} />
        </div>
        <Button write type="submit" variant="outline" disabled={!$pairCode.trim() || mutations.approveAgent.isPending}>{$printText.pair}</Button>
      </form>
    </section>

    <section aria-labelledby="print-jobs">
      <h2 id="print-jobs" class="mb-3 text-title font-bold">{$printText.jobsTitle}</h2>
      {#if sent.length === 0}
        <Empty.Root class="mb-7 border">
          <Empty.Header><Empty.Description>{$printText.jobsEmpty}</Empty.Description></Empty.Header>
        </Empty.Root>
      {:else}
        <DataTableView
          {table}
          class="table-stack mb-7"
          rowClass={() => 'max-mid:flex max-mid:flex-wrap max-mid:items-center max-mid:gap-x-3 max-mid:gap-y-1 max-mid:px-3 max-mid:py-2'}
          cellClass="max-mid:not-last:border-r-0 max-mid:p-0"
        />
      {/if}
    </section>
  {/if}

  {#if $printing}
    <PrintLabelsModal />
  {/if}

  <ConfirmDialog
    open={$deleteJobId !== null}
    description={$printText.deleteConfirm}
    confirmLabel={$printText.delete}
    onopenchange={open => { if (!open) st().setDeleteJob(null); }}
    onconfirm={handleDelete}
  />
  <ConfirmDialog
    open={$revokeAgentId !== null}
    description={$printText.revokeConfirm.replace('{name}', revokeTarget?.name ?? '')}
    confirmLabel={$printText.revoke}
    onopenchange={open => { if (!open) st().setRevokeAgent(null); }}
    onconfirm={handleRevoke}
  />
{/if}

{#snippet statusCell(job: PrintJob)}
  <span class="inline-flex flex-wrap items-center gap-2">
    <PrintStatusBadge status={job.status} />
    {#if job.error}<span class="text-small text-muted-foreground">{$printText.errors[job.error] ?? job.error}</span>{/if}
  </span>
{/snippet}
{#snippet actionsCell(job: PrintJob)}
  <span class="inline-flex items-center gap-2">
    {#if canReprint(job.status)}
      <Button write variant="outline" class="px-3" disabled={mutations.confirm.isPending} onclick={() => void retry(job)}>🖨️&nbsp;{$printText.retry}</Button>
    {/if}
    <RowActions actions={jobActions(job)} />
  </span>
{/snippet}
