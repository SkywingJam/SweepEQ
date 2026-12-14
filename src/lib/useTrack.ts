import { useCallback, useMemo, useRef, useState } from 'react';
import { channelsOf, type MusicPlayer } from '../audio/player';

export interface Section {
  from: number;
  to: number;
}
/** What is played: the whole track once, or a section over and over. */
export interface Range extends Section {
  whole: boolean;
}
export type TrackError = 'size' | 'unreadable' | 'short' | 'long';

export const MAX_FILE_BYTES = 200 * 2 ** 20;
export const MAX_TRACK_SECONDS = 20 * 60;
export const MIN_SECTION = 1;
const DEFAULT_SECTION = 20;
const WHOLE_TRACK = 30;
const BARS = 300;

export interface LoadedTrack {
  name: string;
  buffer: AudioBuffer;
  seconds: number;
  /** Highest level in each slice of the track, for the overview. */
  bars: number[];
}

function overview(buffer: AudioBuffer): number[] {
  const channels = channelsOf(buffer);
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

/** The section to begin with: all of a short track, or 20 seconds from a third of the way into a longer one. */
export function firstSection(seconds: number): Section {
  if (seconds <= WHOLE_TRACK) return { from: 0, to: seconds };
  const from = Math.round(seconds / 3);
  return { from, to: Math.min(seconds, from + DEFAULT_SECTION) };
}

/** Moves one end of the section. The other end follows when the section would get too short. */
export function moveSection(section: Section, end: keyof Section, value: number, seconds: number): Section {
  if (end === 'from') {
    const from = Math.min(Math.max(0, value), seconds - MIN_SECTION);
    return { from, to: Math.max(from + MIN_SECTION, section.to) };
  }
  const to = Math.max(Math.min(seconds, value), MIN_SECTION);
  return { from: Math.min(to - MIN_SECTION, section.from), to };
}

/** The music of this visit. It stays in memory, is never stored, and goes when the page closes. */
export function useTrack(player: MusicPlayer) {
  const [track, setTrack] = useState<LoadedTrack | null>(null);
  const [section, setSection] = useState<Section>({ from: 0, to: 0 });
  const [whole, setWhole] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<TrackError | null>(null);
  const request = useRef(0);

  const open = useCallback(
    async (file: File) => {
      const id = ++request.current;
      if (file.size > MAX_FILE_BYTES) {
        setLoading(false);
        return setError('size');
      }
      player.pause();
      setLoading(true);
      setError(null);
      let result: LoadedTrack | TrackError;
      try {
        const buffer = await player.decode(await file.arrayBuffer());
        const seconds = buffer.duration;
        result =
          seconds < MIN_SECTION
            ? 'short'
            : seconds > MAX_TRACK_SECONDS
              ? 'long'
              : { name: file.name, buffer, seconds, bars: overview(buffer) };
      } catch {
        result = 'unreadable';
      }
      // A newer choice wins over one that is still being read.
      if (id !== request.current) return;
      setLoading(false);
      if (typeof result === 'string') return setError(result);
      player.setProgram(null);
      setWhole(true);
      setSection(firstSection(result.seconds));
      setTrack(result);
    },
    [player],
  );

  const remove = useCallback(() => {
    request.current++;
    player.setProgram(null);
    setTrack(null);
    setLoading(false);
    setError(null);
  }, [player]);

  const seconds = track?.seconds ?? 0;
  const range = useMemo<Range>(
    () => (whole ? { from: 0, to: seconds, whole } : { ...section, whole }),
    [seconds, section, whole],
  );

  return useMemo(
    () => ({ player, track, range, setSection, setWhole, loading, error, open, remove }),
    [error, loading, open, player, range, remove, track],
  );
}

export type TrackState = ReturnType<typeof useTrack>;
