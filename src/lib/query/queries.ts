/**
 * Read queries for every backend resource. Components call
 * `createQuery(() => songsQuery())` (or `createQuery(() => setlistQuery(id))`);
 * module code uses `queryClient.query(...)`. Keys are the single source of
 * truth for invalidation — mutations in `$lib/query/*` use the same keys.
 */
import { queryOptions } from '@tanstack/svelte-query';
import * as api from '$lib/api';
import { pollUnlessDenied } from './client';

export const keys = {
  musicians: ['musicians'] as const,
  songs: ['songs'] as const,
  song: (id: string) => ['songs', id] as const,
  setlists: ['setlists'] as const,
  setlist: (id: string) => ['setlists', id] as const,
  rehearsals: ['rehearsals'] as const,
  rehearsal: (id: string) => ['rehearsals', id] as const,
  users: ['users'] as const,
  audit: ['audit-log'] as const,
  linkStats: ['link-stats'] as const,
  budget: ['budget'] as const,
  inventory: ['inventory'] as const,
  printJobs: ['print', 'jobs'] as const,
  printJob: (id: string) => ['print', 'jobs', id] as const,
  printAgents: ['print', 'agents'] as const,
  receipt: (entryId: string) => ['budget', 'receipt', entryId] as const,
  onlinePresence: ['online-presence'] as const,
  notificationPreferences: ['notification-preferences'] as const,
};

export const musiciansQuery = () => queryOptions({ queryKey: keys.musicians, queryFn: api.getMusicians });
export const songsQuery = () => queryOptions({ queryKey: keys.songs, queryFn: api.getSongs });
export const setlistsQuery = () => queryOptions({ queryKey: keys.setlists, queryFn: api.getSetlists });
export const setlistQuery = (id: string) => queryOptions({ queryKey: keys.setlist(id), queryFn: () => api.getSetlist(id) });
export const rehearsalsQuery = () => queryOptions({ queryKey: keys.rehearsals, queryFn: api.getRehearsals });
export const rehearsalQuery = (id: string) => queryOptions({ queryKey: keys.rehearsal(id), queryFn: () => api.getRehearsal(id) });
export const usersQuery = () => queryOptions({ queryKey: keys.users, queryFn: api.getUsers });
export const budgetQuery = () => queryOptions({ queryKey: keys.budget, queryFn: api.getBudget });
export const inventoryQuery = () => queryOptions({ queryKey: keys.inventory, queryFn: api.getInventory });
export const printJobsQuery = () => queryOptions({ queryKey: keys.printJobs, queryFn: api.getPrintJobs });
export const printJobQuery = (id: string) => queryOptions({ queryKey: keys.printJob(id), queryFn: () => api.getPrintJob(id) });
export const printAgentsQuery = () => queryOptions({ queryKey: keys.printAgents, queryFn: api.getPrintAgents });
export const notificationPreferencesQuery = () => queryOptions({ queryKey: keys.notificationPreferences, queryFn: api.getNotificationPreferences });
export const onlinePresenceQuery = () => queryOptions({ queryKey: keys.onlinePresence, queryFn: api.getOnlinePresence, refetchInterval: pollUnlessDenied(10_000) });

