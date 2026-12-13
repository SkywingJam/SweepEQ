import { useCallback, useMemo, useRef, useState } from 'react';
import { demoClip } from '../audio/demo';
import type { MusicPlayer, Track } from '../audio/player';

export interface Section {
  from: number;
  to: number;
}
export type TrackError = 'size' | 'unreadable' | 'short' | 'long';

export const MAX_FILE_BYTES = 200 * 2 ** 20;
export const MAX_TRACK_SECONDS = 20 * 60;
export const MIN_SECTION = 1;
export const MAX_SECTION = 180;
const DEFAULT_SECTION = 20;
const WHOLE_TRACK = 30;
const BARS = 300;

export interface LoadedTrack extends Track {
  /** Null for the synthetic clip. */
  name: string | null;
  /** Highest level in each slice of the track, for the overview. */
  bars: number[];
}

function overview({ channels }: Track): number[] {
  const size = channels[0]!.length / BARS;
  const bars = Array.from({ length: BARS }, (_, bar) => {
    let peak = 0;
    for (const samples of channels) {
      for (let i = Math.floor(bar * size); i < Math.floor((bar + 1) * size); i++) {
        const level = Math.abs(samples[i]!);
        if (level > peak) peak = level;
      }
    }
    return peak;
  });
  const top = Math.max(...bars);
  return top > 0 ? bars.map((bar) => bar / top) : bars;
}

/** A short track loops as a whole. A longer one starts with 20 seconds from a third of the way in. */
export function firstSection(seconds: number): Section {
  if (seconds <= WHOLE_TRACK) return { from: 0, to: seconds };
  const from = Math.round(seconds / 3);
  return { from, to: Math.min(seconds, from + DEFAULT_SECTION) };
}

/** Moves one end of the section. The other end follows when the length would leave its limits. */
export function moveSection(section: Section, end: keyof Section, value: number, seconds: number): Section {
  if (end === 'from') {
    const from = Math.min(Math.max(0, value), seconds - MIN_SECTION);
    return { from, to: Math.min(from + MAX_SECTION, Math.max(from + MIN_SECTION, section.to)) };
  }
  const to = Math.max(Math.min(seconds, value), MIN_SECTION);
  return { from: Math.max(to - MAX_SECTION, Math.min(to - MIN_SECTION, section.from)), to };
}

/** The music of this visit. It stays in memory, is never stored, and goes when the page closes. */
export function useTrack(player: MusicPlayer) {
  const [track, setTrack] = useState<LoadedTrack | null>(null);
  const [section, setSection] = useState<Section>({ from: 0, to: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<TrackError | null>(null);
  const request = useRef(0);

  const load = useCallback(
    async (name: string | null, read: () => Promise<Track>) => {
      const id = ++request.current;
      player.pause();
      setLoading(true);
      setError(null);
      let result: LoadedTrack | TrackError;
      try {
        const loaded = await read();
        result =
          loaded.seconds < MIN_SECTION
            ? 'short'
            : loaded.seconds > MAX_TRACK_SECONDS
              ? 'long'
              : { ...loaded, name, bars: overview(loaded) };
      } catch {
        result = 'unreadable';
      }
      // A newer choice wins over one that is still being read.
      if (id !== request.current) return;
      setLoading(false);
      if (typeof result === 'string') return setError(result);
      player.setProgram(null, true);
      setSection(firstSection(result.seconds));
      setTrack(result);
    },
    [player],
  );

  const open = useCallback(
    (file: File) => {
      if (file.size > MAX_FILE_BYTES) {
        request.current++;
        setLoading(false);
        return setError('size');
      }
      void load(file.name, async () => player.decode(await file.arrayBuffer()));
    },
    [load, player],
  );
  const openDemo = useCallback(
    () =>
      void load(null, async () => {
        const { sampleRate } = player;
        const channels = demoClip(sampleRate);
        return { channels, sampleRate, seconds: channels[0]!.length / sampleRate };
      }),
    [load, player],
  );
  const remove = useCallback(() => {
    request.current++;
    player.setProgram(null, true);
    setTrack(null);
    setLoading(false);
    setError(null);
  }, [player]);

  return useMemo(
    () => ({ player, track, section, setSection, loading, error, open, openDemo, remove }),
    [error, loading, open, openDemo, player, remove, section, track],
  );
}

export type TrackState = ReturnType<typeof useTrack>;
