import { useEffect, useRef, useState } from 'react';
import { channelsOf } from '../audio/player';
import { bandsKey } from '../dsp/bands';
import { runMeasurement } from '../dsp/client';
import { matchLevels, type Levels, type Measurement } from '../dsp/loudness';
import type { LoadedTrack, Range, TrackState } from './useTrack';
import { VERSION_IDS, type VersionId, type Versions } from './versions';

/** Dragging the section should not start a measurement on every step. */
const SETTLE_MS = 200;

export interface Matched {
  track: LoadedTrack;
  range: Range;
  key: string;
  levels: Levels;
  gains: Partial<Record<VersionId, number>>;
}

/**
 * Prepares the song or the section, measures every available version of it and
 * hands the matched result to the player. Until then the player keeps what it had.
 */
export function useProgram({ player, track, range }: TrackState, versions: Versions) {
  const [matched, setMatched] = useState<Matched | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const playing = useRef(range);
  // Going back to a range or an EQ from before should not mean waiting again.
  const known = useRef({ track, results: new Map<string, Measurement>() });

  const ids = VERSION_IDS.filter((id) => versions[id]);
  const key = ids.map((id) => `${id}:${bandsKey(versions[id]!)}`).join('|');
  const latest = useRef(versions);
  latest.current = versions;

  useEffect(() => {
    if (known.current.track !== track) known.current = { track, results: new Map() };
    // A removed song should leave the memory too.
    if (!track) return setMatched(null);
    setFailed(false);
    const { results } = known.current;
    let cancel: (() => void) | undefined;
    const prepare = () => {
      const { from, to, whole } = range;
      const buffer = whole ? track.buffer : player.cut(track.buffer, from, to);
      const list = VERSION_IDS.filter((id) => latest.current[id]).map((id) => {
        const bands = [...latest.current[id]!];
        return { id, bands, name: `${whole} ${from} ${to} ${bandsKey(bands)}` };
      });

      const finish = () => {
        const levels = matchLevels(list.map(({ name }) => results.get(name)!));
        player.setProgram(
          { buffer, loop: !whole, versions: list.map(({ id, bands }, i) => ({ id, bands, gain: levels.gains[i]! })) },
          startIn(range, playing.current, player.getState().playing ? player.position() : null),
        );
        playing.current = range;
        const gains = Object.fromEntries(list.map(({ id }, i) => [id, levels.gains[i]!]));
        setMatched({ track, range, key, levels, gains });
      };

      const missing = list.filter(({ name }) => !results.has(name));
      if (!missing.length) return finish();
      cancel = runMeasurement(
        {
          channels: channelsOf(buffer),
          sampleRate: buffer.sampleRate,
          versions: missing.map(({ bands }) => bands),
          loops: !whole,
        },
        {
          onDone: (measured) => {
            missing.forEach(({ name }, i) => results.set(name, measured[i]!));
            finish();
          },
          onError: () => setFailed(true),
        },
      );
    };
    const timer = setTimeout(() => {
      try {
        prepare();
      } catch {
        // A long song may not fit into the memory of a phone twice.
        setFailed(true);
      }
    }, SETTLE_MS);
    return () => {
      clearTimeout(timer);
      cancel?.();
    };
  }, [attempt, key, player, range, track]);

  const current = matched?.track === track ? matched : null;
  return {
    /** The last finished measurement for this track. */
    matched: current,
    /** True while the levels on screen belong to an older range or EQ. */
    measuring: track !== null && !failed && (current?.range !== range || current.key !== key),
    failed,
    retry: () => setAttempt((n) => n + 1),
  };
}

/**
 * Where to begin in a new range: at the same place while the EQ is all that
 * changed, and from the start for a new section. Going between the song and the
 * section while music runs stays at the same moment, if the new range has it.
 */
function startIn(next: Range, last: Range, position: number | null): number | undefined {
  if (next === last) return undefined;
  if (next.whole === last.whole || position === null) return 0;
  const moment = last.from + position;
  return moment >= next.from && moment < next.to ? moment - next.from : 0;
}
