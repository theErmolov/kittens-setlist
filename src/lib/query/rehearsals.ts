/**
 * Rehearsal write operations. Callers decide how the saved rehearsal lands in the
 * detail cache (the detail page writes optimistically and must not let a late
 * acknowledgement replace a newer local order), so the update/delete hooks only
 * invalidate the list. Call these hooks during component init.
 */
import { createMutation, useQueryClient } from '@tanstack/svelte-query';
import * as api from '$lib/api';
import { ApiError } from '$lib/apiError';
import { keys } from './queries';
import type { Rehearsal, RehearsalDraft, RehearsalSong, Song, LearningStage } from '$lib/types';

export function useCreateRehearsal() {
  const qc = useQueryClient();
  return createMutation<Rehearsal, Error, { draft: RehearsalDraft; copyFromId?: string }>(() => ({
    mutationFn: ({ draft, copyFromId }) => api.createRehearsal(draft, copyFromId),
    onSuccess: created => {
      qc.setQueryData(keys.rehearsal(created.id), created);
      qc.invalidateQueries({ queryKey: keys.rehearsals, exact: true });
    },
  }));
}

/**
 * Saves run against the LATEST server version: the change is a function applied to a freshly fetched rehearsal, never a
 * stale copy, so edits made elsewhere are kept. The server still checks `version`; if someone writes between our read and
 * our write it answers 409 and we read again.
 */
const MAX_ATTEMPTS = 5;
async function onLatest<T>(id: string, write: (latest: Rehearsal) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const latest = await api.getRehearsal(id);
    try { return await write(latest); }
    catch (e) { if (!(e instanceof ApiError && e.status === 409) || attempt >= MAX_ATTEMPTS) throw e; }
  }
}

export function useUpdateRehearsal() {
  const qc = useQueryClient();
  return createMutation<Rehearsal, Error, { id: string; change: (latest: Rehearsal) => Rehearsal }>(() => ({
    mutationFn: ({ id, change }) => onLatest(id, latest => api.updateRehearsal({ ...change(latest), id, version: latest.version })),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.rehearsals, exact: true }),
  }));
}

export function useDeleteRehearsal() {
  const qc = useQueryClient();
  return createMutation<void, Error, string>(() => ({
    mutationFn: id => onLatest(id, latest => api.deleteRehearsal(latest)),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.rehearsals, exact: true }),
  }));
}

export function useUpdateRehearsalProgress() {
  const qc = useQueryClient();
  return createMutation<Rehearsal, Error, { id: string; song: Pick<RehearsalSong, 'songId' | 'sourceSetlistId'>; musicianName: string; stage: LearningStage }>(() => ({
    mutationFn: v => api.updateRehearsalProgress(v.id, v.song, v.musicianName, v.stage),
    onSuccess: (rehearsal, v) => {
      qc.setQueryData(keys.rehearsal(v.id), rehearsal);
      // Picker readiness should also reflect this latest canonical progress.
      qc.setQueryData<Song[]>(keys.songs, songs => songs?.map(song => song.id === v.song.songId ? { ...song, progress: { ...(song.progress ?? {}), [v.musicianName]: v.stage } } : song));
      qc.invalidateQueries({ queryKey: keys.rehearsals, exact: true });
    },
  }));
}
