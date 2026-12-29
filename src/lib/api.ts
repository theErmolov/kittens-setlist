/**
 * API layer — all calls go to the AWS backend via PUBLIC_API_URL.
 * To swap the backend, only this file needs to change.
 */
import { PUBLIC_API_URL } from '$env/static/public';
import type { Rehearsal, RehearsalDraft, Song, Setlist, SetlistSummary, SetlistEntry, SetlistSubset, BandMusician, User, UserRole, UserStatus, Instrument, LearningStage, AuditLogEntry, LinkStats, BudgetEntry, InventoryCategory, InventoryFields, InventoryItem, PresenceEntry, PrintAgentInfo, PrintJob, PrintJobDetail } from '$lib/types';
import { getToken } from '$lib/auth';
import { ApiError } from '$lib/apiError';
export { ApiError, isAuthError } from '$lib/apiError';

const BASE = PUBLIC_API_URL;

// A request that gets no answer (bad connection) must fail instead of waiting for ever: pages then show what they have, and the app notices it is offline.
const REQUEST_TIMEOUT_MS = 10_000;

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getToken();
  const res = await fetch(`${BASE}${path}`, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  });
  if (!res.ok) throw new ApiError(`${init?.method ?? 'GET'} ${path} → ${res.status}`, res.status);
  return res.json() as Promise<T>;
}

// ─── Musicians ────────────────────────────────────────────────────────────────

export async function getMusicians(): Promise<BandMusician[]> {
  const items = await req<BandMusician[]>('/musicians');
  return items.sort((a, b) =>
    (a.sortOrder ?? Number.MAX_SAFE_INTEGER) - (b.sortOrder ?? Number.MAX_SAFE_INTEGER)
      || a.name.localeCompare(b.name)
  );
}

export async function addMusician(m: Omit<BandMusician, 'id'>): Promise<BandMusician> {
  return req('/musicians', { method: 'POST', body: JSON.stringify(m) });
}

export async function updateMusician(m: BandMusician): Promise<BandMusician> {
  return req(`/musicians/${m.id}`, { method: 'PUT', body: JSON.stringify(m) });
}

export async function deleteMusician(id: string): Promise<void> {
  await req(`/musicians/${id}`, { method: 'DELETE' });
}

// ─── Songs ────────────────────────────────────────────────────────────────────

export async function getSongs(): Promise<Song[]> {
  return req('/songs');
}

export async function addSong(song: Omit<Song, 'id'>): Promise<Song> {
  return req('/songs', { method: 'POST', body: JSON.stringify(song) });
}

export async function updateSong(song: Song, noaudit = false): Promise<Song> {
  const path = noaudit ? `/songs/${song.id}?noaudit=1` : `/songs/${song.id}`;
  return req(path, { method: 'PUT', body: JSON.stringify(song) });
}

export async function getSong(id: string): Promise<Song | null> {
  try { return await req<Song>(`/songs/${id}`); } catch { return null; }
}

export async function deleteSong(id: string): Promise<void> {
  await req(`/songs/${id}`, { method: 'DELETE' });
}

// ─── Setlists ─────────────────────────────────────────────────────────────────

export async function getSetlists(): Promise<SetlistSummary[]> {
  return req('/setlists');
}

export async function getSetlist(id: string): Promise<Setlist | undefined> {
  return req(`/setlists/${id}`);
}

export async function createSetlist(name: string, date?: string, startTime?: string, vibe?: boolean): Promise<Setlist> {
  return req('/setlists', { method: 'POST', body: JSON.stringify({ name, date, startTime, vibe }) });
}

export async function markThrough(setlistId: string, targetOrder: number): Promise<Setlist> {
  return req(`/setlists/${setlistId}/mark-through`, { method: 'POST', body: JSON.stringify({ targetOrder }) });
}

export async function updateSetlist(setlist: Setlist): Promise<Setlist> {
  return req(`/setlists/${setlist.id}`, { method: 'PUT', body: JSON.stringify(setlist) });
}

export async function deleteSetlist(id: string): Promise<void> {
  await req(`/setlists/${id}`, { method: 'DELETE' });
}

export async function addBreakToSetlist(setlistId: string, minutes: number): Promise<Setlist> {
  return req(`/setlists/${setlistId}/breaks`, { method: 'POST', body: JSON.stringify({ minutes }) });
}

export async function removeBreakFromSetlist(setlistId: string, order: number): Promise<Setlist> {
  return req(`/setlists/${setlistId}/breaks/${order}`, { method: 'DELETE' });
}

export async function updateBreak(setlistId: string, order: number, minutes: number): Promise<Setlist> {
  return req(`/setlists/${setlistId}/breaks/${order}`, { method: 'PATCH', body: JSON.stringify({ minutes }) });
}

export async function addSongsToSetlist(setlistId: string, songs: Song[]): Promise<Setlist> {
  return req(`/setlists/${setlistId}/songs`, { method: 'POST', body: JSON.stringify({ songs }) });
}

export async function addSetlistOnlySong(setlistId: string, song: Song): Promise<Setlist> {
  return req(`/setlists/${setlistId}/songs`, {
    method: 'POST',
    body: JSON.stringify({ songs: [song], setlistOnly: true }),
  });
}

export async function updateEntrySong(setlistId: string, order: number, song: Song): Promise<Setlist> {
  return req(`/setlists/${setlistId}/entry-song`, { method: 'PATCH', body: JSON.stringify({ order, song }) });
}

export async function removeSongFromSetlist(setlistId: string, songId: string): Promise<Setlist> {
  return req(`/setlists/${setlistId}/songs/${songId}`, { method: 'DELETE' });
}

export async function togglePlayed(setlistId: string, songId: string): Promise<Setlist> {
  return req(`/setlists/${setlistId}/played`, { method: 'POST', body: JSON.stringify({ songId }) });
}

export async function toggleBreakPlayed(setlistId: string, breakOrder: number): Promise<Setlist> {
  return req(`/setlists/${setlistId}/played`, { method: 'POST', body: JSON.stringify({ breakOrder }) });
}

export async function updateEntryComment(setlistId: string, order: number, comment: string): Promise<Setlist> {
  return req(`/setlists/${setlistId}/entry-comment`, { method: 'PATCH', body: JSON.stringify({ order, comment }) });
}

export async function reorderEntries(setlistId: string, entries: SetlistEntry[], subsets?: SetlistSubset[]): Promise<Setlist> {
  return req(`/setlists/${setlistId}/order`, { method: 'PUT', body: JSON.stringify(subsets !== undefined ? { entries, subsets } : { entries }) });
}

// ─── Auth (admin) ──────────────────────────────────────────────────────────────

export async function getUsers(): Promise<User[]> {
  return req('/auth/users');
}

export interface UserPatch {
  status?: UserStatus;
  role?: UserRole | null;
  musicianName?: string | null;
  defaultInstruments?: Instrument[];
  sortOrder?: number;
  guest?: boolean;
  mergeIntoUserId?: string;
}

export async function patchUser(id: string, patch: UserPatch): Promise<User> {
  return req(`/auth/users/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) });
}

export async function getAuditLog(limit: number, cursor?: string): Promise<{ items: AuditLogEntry[]; nextCursor?: string }> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (cursor) params.set('cursor', cursor);
  return req(`/auth/audit-log?${params}`);
}

export async function getLinkStats(days: number): Promise<LinkStats> {
  return req(`/link-stats?days=${days}`);
}

// ─── Inventory (admin only) ─────────────────────────────────────────────────────

export async function getInventory(): Promise<InventoryItem[]> {
  return req('/inventory');
}

/** Creates `count` items with consecutive numbers; returns them in number order. */
export async function addInventoryItems(input: InventoryFields & { category: InventoryCategory; count: number }): Promise<InventoryItem[]> {
  return req('/inventory', { method: 'POST', body: JSON.stringify(input) });
}

export async function updateInventoryItem(id: string, fields: InventoryFields): Promise<InventoryItem> {
  return req(`/inventory/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(fields) });
}

export async function deleteInventoryItem(id: string): Promise<void> {
  await req(`/inventory/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

// ─── Label printing (admin only) ────────────────────────────────────────────────

export async function getPrintJobs(): Promise<PrintJob[]> {
  return req('/print/jobs');
}

export async function getPrintJob(id: string): Promise<PrintJobDetail> {
  return req(`/print/jobs/${encodeURIComponent(id)}`);
}

/** Renders the labels on the server and stores a draft: nothing prints until it is confirmed. */
export async function createPrintJob(input: { itemIds: string[]; copies: Record<string, number>; centerMm: number; printName: boolean }): Promise<PrintJobDetail> {
  return req('/print/jobs', { method: 'POST', body: JSON.stringify(input) });
}

/** Sends a draft to the printer queue, or a failed/unknown job again. */
export async function confirmPrintJob(id: string): Promise<PrintJob> {
  return req(`/print/jobs/${encodeURIComponent(id)}/confirm`, { method: 'POST' });
}

export async function deletePrintJob(id: string): Promise<void> {
  await req(`/print/jobs/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function getPrintAgents(): Promise<PrintAgentInfo[]> {
  return req('/print/agents');
}

export async function approvePrintAgent(code: string): Promise<PrintAgentInfo> {
  return req('/print/agents/approve', { method: 'POST', body: JSON.stringify({ code }) });
}

export async function revokePrintAgent(id: string): Promise<void> {
  await req(`/print/agents/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

// ─── Budget (admin only) ────────────────────────────────────────────────────────

export async function getBudget(): Promise<BudgetEntry[]> {
  return req('/budget');
}

export async function addBudgetEntry(entry: Omit<BudgetEntry, 'id' | 'createdAt' | 'createdBy'>): Promise<BudgetEntry> {
  return req('/budget', { method: 'POST', body: JSON.stringify(entry) });
}

export async function updateBudgetEntry(entry: BudgetEntry): Promise<BudgetEntry> {
  return req(`/budget/${entry.id}`, { method: 'PUT', body: JSON.stringify(entry) });
}

export async function deleteBudgetEntry(id: string): Promise<void> {
  await req(`/budget/${id}`, { method: 'DELETE' });
}

/** Upload a receipt file to S3 via a presigned URL; returns the stored object key. */
export async function uploadReceipt(entryId: string, file: File): Promise<string> {
  const { url, key } = await req<{ url: string; key: string }>(
    `/budget/${entryId}/receipt-url`,
    { method: 'POST', body: JSON.stringify({ contentType: file.type || 'application/octet-stream' }) },
  );
  const res = await fetch(url, { method: 'PUT', headers: { 'Content-Type': file.type || 'application/octet-stream' }, body: file });
  if (!res.ok) throw new Error(`Receipt upload failed → ${res.status}`);
  return key;
}

/** Get a short-lived presigned URL to view a stored receipt. */
export async function getReceiptUrl(entryId: string): Promise<string> {
  const { url } = await req<{ url: string }>(`/budget/${entryId}/receipt-url`);
  return url;
}

// ─── Presence ─────────────────────────────────────────────────────────────────

/** Heartbeat: upsert our presence on a room; returns the other live viewers. */
export async function heartbeatPresence(room: string, clientId: string): Promise<{ others: PresenceEntry[] }> {
  return req(`/presence/${encodeURIComponent(room)}`, { method: 'POST', body: JSON.stringify({ clientId }) });
}

// ─── Auth ─────────────────────────────────────────────────────────────────────

export async function telegramLogin(data: Record<string, string>): Promise<{ token: string; user: User }> {
  return req('/auth/telegram', { method: 'POST', body: JSON.stringify(data) });
}

/** Invalidates the token server-side (the response body is ignored). */
export async function logoutRequest(): Promise<void> {
  const token = getToken();
  if (!token) return;
  await fetch(`${BASE}/auth/logout`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
}

/**
 * Best-effort leave: removes our presence. The one deliberate call outside TanStack Query: it runs
 * from `pagehide`/teardown where a mutation could not finish, so it is a `keepalive` fetch that survives tab close.
 */
export function leavePresence(room: string, clientId: string): void {
  const token = getToken();
  fetch(`${BASE}/presence/${encodeURIComponent(room)}?clientId=${encodeURIComponent(clientId)}`, {
    method: 'DELETE',
    keepalive: true,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  }).catch(() => {});
}

export async function updatePersonalSongComment(songId: string, comment: string): Promise<void> {
  await req(`/songs/${songId}/personal-comment`, { method: 'PATCH', body: JSON.stringify({ comment }) });
}

export async function updatePersonalEntryComment(setlistId: string, songId: string, comment: string): Promise<void> {
  await req(`/setlists/${setlistId}/personal-comment`, { method: 'PATCH', body: JSON.stringify({ songId, comment }) });
}

// Rehearsals — approved admins and writers only, including reads.
export const getRehearsals = (): Promise<Rehearsal[]> => req('/rehearsals');
export const getRehearsal = (id: string): Promise<Rehearsal> => req(`/rehearsals/${encodeURIComponent(id)}`);
export const createRehearsal = (draft: RehearsalDraft, copyFromId?: string): Promise<Rehearsal> => req('/rehearsals', { method: 'POST', body: JSON.stringify({ ...draft, copyFromId }) });
export const updateRehearsal = (rehearsal: Rehearsal): Promise<Rehearsal> => req(`/rehearsals/${encodeURIComponent(rehearsal.id)}`, { method: 'PUT', body: JSON.stringify(rehearsal) });
export const deleteRehearsal = (rehearsal: Rehearsal): Promise<void> => req(`/rehearsals/${encodeURIComponent(rehearsal.id)}`, { method: 'DELETE', body: JSON.stringify({ version: rehearsal.version }) });
export const updateRehearsalProgress = (id: string, song: RehearsalSongRef, musicianName: string, stage: LearningStage): Promise<Rehearsal> => req(`/rehearsals/${encodeURIComponent(id)}/progress`, { method: 'PATCH', body: JSON.stringify({ ...song, musicianName, stage }) });
type RehearsalSongRef = { songId: string; sourceSetlistId?: string };

// Approved users can manage their own personal rehearsal reminders.
export const getNotificationPreferences = (): Promise<{ enabled: boolean }> => req('/notification-preferences');
export const updateNotificationPreferences = (enabled: boolean): Promise<{ enabled: boolean }> => req('/notification-preferences', { method: 'PATCH', body: JSON.stringify({ enabled }) });

/** Existing collaborative presence, listed only for admins. */
export function getOnlinePresence(): Promise<PresenceEntry[]> {
  return req('/online-presence', { signal: AbortSignal.timeout(10_000) });
}
