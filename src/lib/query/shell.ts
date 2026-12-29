/**
 * Queries and mutations for the app shell, admin area, budget and shared
 * components. Components call these hooks during init (they need the
 * QueryClient context); module code uses `queryClient.query(...)`.
 */
import { createMutation, queryOptions, useQueryClient } from '@tanstack/svelte-query';
import * as api from '$lib/api';
import { keys } from './queries';
import type { BudgetEntry, InventoryFields, InventoryItem, PrintJob, PrintJobDetail } from '$lib/types';

// ─── Presence heartbeat ───────────────────────────────────────────────────────

/** Always-fresh heartbeat; use with `queryClient.query`. The result (the other live viewers) stays in the query cache and is read from there. */
export const presenceHeartbeatQuery = (room: string, clientId: string) => queryOptions({
  queryKey: ['presence-heartbeat', room, clientId] as const,
  queryFn: () => api.heartbeatPresence(room, clientId),
  staleTime: 0,
  gcTime: 60_000,
  retry: false,
  meta: { ignoreForbidden: true },
});

// ─── Audit log (one page at a time, cursor-addressed) ──────────────────────────

export const auditPageQuery = (limit: number, cursor: string | undefined, enabled: boolean) => queryOptions({
  queryKey: [...keys.audit, 'page', limit, cursor ?? null] as const,
  queryFn: () => api.getAuditLog(limit, cursor),
  enabled,
  staleTime: 0,
});

// ─── Links page statistics (admin) ─────────────────────────────────────────────

export const linkStatsQuery = (days: number, enabled: boolean) => queryOptions({
  queryKey: [...keys.linkStats, days] as const,
  queryFn: () => api.getLinkStats(days),
  enabled,
});

// ─── Users / musicians (admin) ─────────────────────────────────────────────────

export function useAdminUserMutations() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: keys.users });
  const patchUser = createMutation(() => ({
    mutationFn: ({ id, patch }: { id: string; patch: api.UserPatch }) => api.patchUser(id, patch),
    onSuccess: refresh,
  }));
  const addMusician = createMutation(() => ({
    mutationFn: (m: Parameters<typeof api.addMusician>[0]) => api.addMusician(m),
    onSuccess: refresh,
  }));
  const updateMusician = createMutation(() => ({
    mutationFn: (m: Parameters<typeof api.updateMusician>[0]) => api.updateMusician(m),
  }));
  const deleteMusician = createMutation(() => ({
    mutationFn: (id: string) => api.deleteMusician(id),
    onSuccess: refresh,
  }));
  return { patchUser, addMusician, updateMusician, deleteMusician, refresh };
}

// ─── Budget ───────────────────────────────────────────────────────────────────

export function useBudgetMutations() {
  const qc = useQueryClient();
  const upsert = (saved: BudgetEntry) => qc.setQueryData<BudgetEntry[]>(keys.budget, old => {
    const list = old ?? [];
    return list.some(e => e.id === saved.id) ? list.map(e => e.id === saved.id ? saved : e) : [...list, saved];
  });
  const add = createMutation(() => ({
    mutationFn: (e: Parameters<typeof api.addBudgetEntry>[0]) => api.addBudgetEntry(e),
    onSuccess: upsert,
  }));
  const update = createMutation(() => ({
    mutationFn: (e: BudgetEntry) => api.updateBudgetEntry(e),
    onSuccess: upsert,
  }));
  const remove = createMutation(() => ({
    mutationFn: (id: string) => api.deleteBudgetEntry(id),
    onSuccess: (_: void, id: string) => qc.setQueryData<BudgetEntry[]>(keys.budget, old => (old ?? []).filter(e => e.id !== id)),
  }));
  const uploadReceipt = createMutation(() => ({
    mutationFn: ({ entryId, file }: { entryId: string; file: File }) => api.uploadReceipt(entryId, file),
  }));
  /** Opens a receipt in a new tab (fresh presigned URL each time). */
  const openReceipt = createMutation(() => ({
    mutationFn: (entryId: string) => qc.query({ queryKey: keys.receipt(entryId), queryFn: () => api.getReceiptUrl(entryId), staleTime: 0 }),
    onSuccess: (url: string) => { window.open(url, '_blank'); },
  }));
  return { add, update, remove, uploadReceipt, openReceipt };
}

// ─── Inventory ────────────────────────────────────────────────────────────────

export function useInventoryMutations() {
  const qc = useQueryClient();
  const upsert = (saved: InventoryItem[]) => qc.setQueryData<InventoryItem[]>(keys.inventory, old => {
    const byId = new Map((old ?? []).map(i => [i.id, i]));
    for (const item of saved) byId.set(item.id, item);
    return [...byId.values()];
  });
  const add = createMutation(() => ({
    mutationFn: (input: Parameters<typeof api.addInventoryItems>[0]) => api.addInventoryItems(input),
    onSuccess: upsert,
  }));
  const update = createMutation(() => ({
    mutationFn: ({ id, fields }: { id: string; fields: InventoryFields }) => api.updateInventoryItem(id, fields),
    onSuccess: (item: InventoryItem) => upsert([item]),
  }));
  const remove = createMutation(() => ({
    mutationFn: (id: string) => api.deleteInventoryItem(id),
    onSuccess: (_: void, id: string) => qc.setQueryData<InventoryItem[]>(keys.inventory, old => (old ?? []).filter(i => i.id !== id)),
  }));
  return { add, update, remove };
}

// ─── Label printing ─────────────────────────────────────────────────────────────

export function usePrintMutations() {
  const qc = useQueryClient();
  const remember = (job: PrintJob) => {
    qc.setQueryData<PrintJobDetail>(keys.printJob(job.id), old => (old ? { ...old, job } : old));
    qc.setQueryData<PrintJob[]>(keys.printJobs, old => (old ? [job, ...old.filter(j => j.id !== job.id)] : old));
  };
  const create = createMutation(() => ({
    mutationFn: (input: Parameters<typeof api.createPrintJob>[0]) => api.createPrintJob(input),
    onSuccess: (detail: PrintJobDetail) => { qc.setQueryData(keys.printJob(detail.job.id), detail); remember(detail.job); },
  }));
  const confirm = createMutation(() => ({ mutationFn: (id: string) => api.confirmPrintJob(id), onSuccess: remember }));
  const remove = createMutation(() => ({
    mutationFn: (id: string) => api.deletePrintJob(id),
    onSuccess: (_: void, id: string) => {
      qc.removeQueries({ queryKey: keys.printJob(id) });
      qc.setQueryData<PrintJob[]>(keys.printJobs, old => old?.filter(j => j.id !== id));
    },
  }));
  const approveAgent = createMutation(() => ({
    mutationFn: (code: string) => api.approvePrintAgent(code),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.printAgents }),
  }));
  const revokeAgent = createMutation(() => ({
    mutationFn: (id: string) => api.revokePrintAgent(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.printAgents }),
  }));
  return { create, confirm, remove, approveAgent, revokeAgent };
}

// ─── Notification preferences ──────────────────────────────────────────────────

export function useUpdateNotificationPreferences() {
  const qc = useQueryClient();
  return createMutation(() => ({
    mutationFn: (enabled: boolean) => api.updateNotificationPreferences(enabled),
    onSuccess: value => qc.setQueryData(keys.notificationPreferences, value),
  }));
}
