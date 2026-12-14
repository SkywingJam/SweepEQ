import { useEffect, useMemo, useState } from 'react';
import type { MusicPlayer } from '../audio/player';
import { parseApo } from '../dsp/apo';
import type { Filters } from '../dsp/bands';
import { NEUTRAL, voicingSlots } from '../dsp/voicing';
import { playerAt } from './route';
import type { AppState } from './state';
import { useProgram, type Side } from './useProgram';
import { useTrack } from './useTrack';
import { latestOf, versionsOf, type Eq, type EqId } from './versions';

/** `latest` follows the EQ as it goes through the steps. */
export type Choice = EqId | 'latest';
export interface BlindChoice {
  ids: [Choice, Choice];
  /** A pasted EQ for each side. Kept while the page is open, never stored. */
  texts: [string, string];
}

const NO_EQ: Eq = { id: 'original', bands: [], live: [] };
const PLAIN = voicingSlots(NEUTRAL);

/** The song of this visit, what it is compared with, and its way to the player. */
export function useMusicState(player: MusicPlayer, app: AppState) {
  const song = useTrack(player);
  const { track, range } = song;
  const [choice, setChoice] = useState<[Choice, Choice]>(['original', 'latest']);
  const [blind, setBlind] = useState<BlindChoice>({ ids: ['original', 'latest'], texts: ['', ''] });
  const [side, setSide] = useState<Side>('b');
  const [open, setOpen] = useState(false);
  /** A running blind test keeps the pair it began with, and the player out of the way. */
  const [testing, setTesting] = useState<readonly [Eq, Eq] | null>(null);

  const { route, shownStep: step, limited } = app;
  const { base, extra, voiced, job, voicing } = app;
  const versions = useMemo(() => versionsOf({ base, extra, voiced, job }), [base, extra, job, voiced]);
  // The compressed version is ahead of the page while the voicing is still being set,
  // and it is not the result when the guided flow keeps every band.
  const early = route.view === 'flow' ? step === 'result' || step === 'voicing' || !limited : route.view === 'tools' && route.tool === 'voicing';
  const latest = latestOf(versions, !early);
  const onBlind = route.view === 'tools' && route.tool === 'blind';

  const pick = (wanted: Choice, text: string): Eq | null => {
    if (wanted === 'paste') {
      const { bands, issues } = parseApo(text);
      return bands.length && !issues.length ? { id: 'paste', bands, live: [] } : null;
    }
    const id = wanted === 'latest' ? latest : wanted;
    const bands = id && versions[id];
    if (!id || !bands) return null;
    // The voicing has its filters in place before a slider moves, so the music need not stop for them.
    if (id === 'corrected') return { id, bands, live: PLAIN };
    if (id === 'voiced') return { id, bands: base!, live: voicingSlots(voicing) };
    return { id, bands, live: [] };
  };
  const eqs: readonly [Eq | null, Eq | null] =
    testing ??
    (onBlind
      ? [pick(blind.ids[0], blind.texts[0]), pick(blind.ids[1], blind.texts[1])]
      : [pick(choice[0], '') ?? NO_EQ, pick(choice[1], '')]);
  const pair: readonly [Filters, Filters | null] = [eqs[0] ?? NO_EQ, eqs[1]];
  const program = useProgram(player, track, range, pair);

  // Without a second EQ there is only one thing to hear.
  const heard: Side = eqs[1] ? side : 'a';
  useEffect(() => {
    if (!testing) player.select(heard);
  }, [heard, player, testing]);

  const place = playerAt(route, step);
  const shown = !testing && (place === 'always' || (place === 'withSong' && track !== null));
  // The place in the song is kept for when the player is back.
  useEffect(() => {
    if (place === 'never') player.pause();
  }, [place, player]);

  return {
    ...song,
    ...program,
    versions,
    latest,
    eqs,
    heard,
    setSide,
    choice,
    setChoice,
    blind,
    setBlind,
    testing,
    setTesting,
    open: open && track !== null,
    setOpen,
    onBlind,
    shown,
  };
}

export type MusicState = ReturnType<typeof useMusicState>;
