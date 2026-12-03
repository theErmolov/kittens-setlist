<script lang="ts">
  import LinkifiedText from '$components/shared/LinkifiedText.svelte';
  import IconButton from '$components/shared/IconButton.svelte';
  import type { Song, SetlistEntry } from '$lib/types';
  import { t } from '$lib/i18n';
  import { online } from '$lib/online';
  import { createQuery } from '@tanstack/svelte-query';
  import { musiciansQuery } from '$lib/query/queries';
  import { useStageMark } from '$lib/query/stage';
  import { useStore } from '$lib/store/bridge';
  import { stageStore, stageCanMark, stageIsApproved } from '$lib/store/stage';
  import StageRow, { type RosterCell } from './StageRow.svelte';

  let {
    song,
    entry,
    position,
    startTime,
  }: {
    song: Song;
    entry: SetlistEntry;
    position: number;
    startTime?: string;
  } = $props();

  const musiciansQ = createQuery(() => ({ ...musiciansQuery(), enabled: $stageIsApproved }));
  const markMut = useStageMark(() => stageStore.getState().setlistId);
  const selectedMusicianStore = useStore(stageStore, s => s.selectedMusician);
  const canMark = stageCanMark;
  const marking = useStore(stageStore, s => s.marking);
  const markable = $derived($canMark && $marking && $online); // marking a song as played changes data

  let musicians = $derived(musiciansQ.data ?? []);
  let selectedMusician = $derived($selectedMusicianStore);

  function ontoggle() {
    if (!markable || !entry.songId) return;
    markMut.mark({ kind: 'song', songId: entry.songId });
  }
  function onlyricsclick() { stageStore.getState().setLyricsSong(entry.songId ?? null); }
  function onnoteclick() { stageStore.getState().setNoteSong(entry.songId ?? null); }

  let permanentNames = $derived(new Set(musicians.map(m => m.name)));

  // Keep band order, followed by guests, and omit musicians with no part.
  let rosterCells = $derived.by((): RosterCell[] => {
    const cells: RosterCell[] = musicians.flatMap(({ name }) => {
      const instruments = song.musicians[name]?.instruments ?? [];
      return instruments.length ? [{ name, instruments, highlight: name === selectedMusician }] : [];
    });
    for (const [name, role] of Object.entries(song.musicians)) {
      if (!permanentNames.has(name) && role.instruments.length > 0) {
        cells.push({ name, instruments: role.instruments, highlight: name === selectedMusician, plain: musicians.length > 0 });
      }
    }
    return cells;
  });
</script>

<StageRow
  {song}
  {position}
  {startTime}
  played={!!entry.played}
  interactive={markable}
  onclick={ontoggle}
  onlyrics={onlyricsclick}
  actions={entry.personalComment ? noteButton : undefined}
  personalComment={entry.personalComment}
  cells={rosterCells}
  compactComment
  hasComment={!!entry.comment}
>
  {#snippet comment()}
    {#if entry.comment}<div><LinkifiedText text={entry.comment} /></div>{/if}
  {/snippet}
</StageRow>

{#snippet noteButton()}
  <IconButton class="no-tint h-auto min-h-10 w-full rounded-none min-mid:w-16 min-mid:text-glyph" variant="secondary" icon="🤫" label={$t.common.personalComment} onclick={e => { e.stopPropagation(); onnoteclick(); }} />
{/snippet}
