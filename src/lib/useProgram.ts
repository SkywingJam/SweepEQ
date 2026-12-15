import { useEffect, useRef, useState } from 'react';
import { channelsOf, type MusicPlayer, type Version } from '../audio/player';
import { allOf, bandsKey, type Band, type Filters } from '../dsp/bands';
import { runMeasurement } from '../dsp/client';
import { matchLevels, type Measurement } from '../dsp/loudness';
import { predict, type Spectrum } from '../dsp/spectrum';
import type { LoadedTrack, Range } from './useTrack';

/** Dragging the section or a slider should not start a measurement on every step. */
const SETTLE_MS = 250;
/** New filters are handed to the music at most this often. */
const LIVE_MS = 50;

export type Side = 'a' | 'b';

/** What the player has. */
interface Loaded {
  track: LoadedTrack;
  range: Range;
  buffer: AudioBuffer;
  spectrum: Spectrum;
}
interface Matched {
  track: LoadedTrack;
  range: Range;
  key: string;
  tooQuiet: boolean;
}

/**
 * Hands the song or the section to the player, with both EQs at one loudness.
 * A new range is measured before it plays. A new EQ is heard at once, with its
 * loudness predicted from the spectrum until the measurement is in.
 */
export function useProgram(player: MusicPlayer, track: LoadedTrack | null, range: Range, pair: readonly [Filters, Filters | null]) {
  const [matched, setMatched] = useState<Matched | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const loaded = useRef<Loaded | null>(null);
  const lastRange = useRef(range);
  const lastLive = useRef(0);
  // Going back to a range or an EQ from before should not mean waiting again.
  const known = useRef({ track, results: new Map<string, Measurement>(), spectra: new Map<string, Spectrum>() });

  const key = pair.map((filters) => (filters ? bandsKey(allOf(filters)) : '-')).join('|');
  const latest = useRef(pair);
  latest.current = pair;

  useEffect(() => {
    if (known.current.track !== track) known.current = { track, results: new Map(), spectra: new Map() };
    // A removed song should leave the memory too.
    if (!track) {
      loaded.current = null;
      return setMatched(null);
    }
    setFailed(false);
    const { results, spectra } = known.current;
    const { from, to, whole } = range;
    const rangeName = `${whole} ${from} ${to}`;
    const nameOf = (bands: readonly Band[]) => `${rangeName} ${bandsKey(bands)}`;
    const sides = (['a', 'b'] as const).flatMap((id, i) => {
      const filters = latest.current[i];
      return filters ? [{ id, filters, bands: allOf(filters) }] : [];
    });
    const versionsWith = (measure: (bands: readonly Band[]) => Measurement) => {
      // The original sets the level that nothing goes above, whether it can be chosen or not.
      const levels = matchLevels([[], ...sides.map(({ bands }) => bands)].map(measure));
      return {
        tooQuiet: levels.target === null,
        versions: sides.map(({ id, filters: { bands, live } }, i): Version => ({ id, bands, live, gain: levels.gains[i + 1]! })),
      };
    };
    // Going to the section and back makes a new range for the same song.
    const isCurrent = loaded.current?.track === track && sameRange(loaded.current.range, range);

    const finish = (buffer: AudioBuffer) => {
      const { versions, tooQuiet } = versionsWith((bands) => results.get(nameOf(bands))!);
      if (loaded.current?.buffer === buffer && isCurrent) player.setVersions(versions);
      else {
        player.setProgram(
          { buffer, loop: !whole, versions },
          startIn(range, lastRange.current, player.getState().playing ? player.position() : null),
        );
        loaded.current = { track, range, buffer, spectrum: spectra.get(rangeName)! };
        lastRange.current = range;
      }
      setMatched({ track, range, key, tooQuiet });
    };

    let cancel: (() => void) | undefined;
    const prepare = () => {
      const missing = [[], ...sides.map(({ bands }) => bands)].filter(
        (bands, i, all) => !results.has(nameOf(bands)) && all.findIndex((x) => bandsKey(x) === bandsKey(bands)) === i,
      );
      const buffer = isCurrent ? loaded.current!.buffer : whole ? track.buffer : player.cut(track.buffer, from, to);
      if (!missing.length) return finish(buffer);
      cancel = runMeasurement(
        {
          channels: channelsOf(buffer),
          sampleRate: buffer.sampleRate,
          versions: missing,
          loops: !whole,
          spectrum: !spectra.has(rangeName),
        },
        {
          onDone: ({ versions, spectrum }) => {
            missing.forEach((bands, i) => results.set(nameOf(bands), versions[i]!));
            if (spectrum) spectra.set(rangeName, spectrum);
            finish(buffer);
          },
          onError: () => setFailed(true),
        },
      );
    };
    const guarded = () => {
      try {
        prepare();
      } catch {
        // A long song may not fit into the memory of a phone twice.
        setFailed(true);
      }
    };

    let live: ReturnType<typeof setTimeout> | undefined;
    if (isCurrent) {
      const { spectrum } = loaded.current!;
      const original = results.get(nameOf([]))!;
      const hear = () => {
        lastLive.current = performance.now();
        player.setVersions(
          versionsWith((bands) => results.get(nameOf(bands)) ?? predict(spectrum, original, bands)).versions,
        );
      };
      const wait = lastLive.current + LIVE_MS - performance.now();
      if (wait > 0) live = setTimeout(hear, wait);
      else hear();
    }
    const settle = setTimeout(guarded, SETTLE_MS);
    return () => {
      clearTimeout(live);
      clearTimeout(settle);
      cancel?.();
    };
  }, [attempt, key, player, range, track]);

  const current = matched?.track === track ? matched : null;
  return {
    /** The range the player has. It trails the chosen one while that is being measured. */
    playingRange: current?.range ?? range,
    /** Whether the player already has the song or the section, whichever was asked for. */
    ready: current !== null && current.range.whole === range.whole,
    measuring: track !== null && !failed && (current?.range !== range || current.key !== key),
    tooQuiet: current?.tooQuiet ?? false,
    failed,
    retry: () => setAttempt((n) => n + 1),
  };
}

const sameRange = (a: Range, b: Range) => a.whole === b.whole && a.from === b.from && a.to === b.to;

/**
 * Where to begin in a new range: from the start for a new section. Going
 * between the song and the section while music runs stays at the same moment, if
 * the new range has it.
 */
function startIn(next: Range, last: Range, position: number | null): number {
  if (next.whole === last.whole || position === null) return 0;
  const moment = last.from + position;
  return moment >= next.from && moment < next.to ? moment - next.from : 0;
}
