import { useEffect, useRef, useState } from 'react';
import { cutLoop } from '../audio/loop';
import { bandsKey } from '../dsp/bands';
import { runMeasurement } from '../dsp/client';
import { matchLevels, type Levels } from '../dsp/loudness';
import type { LoadedTrack, Section, TrackState } from './useTrack';
import { VERSION_IDS, type VersionId, type Versions } from './versions';

/** Dragging the section should not start a measurement on every step. */
const SETTLE_MS = 200;

export interface Matched {
  track: LoadedTrack;
  section: Section;
  key: string;
  levels: Levels;
  gains: Partial<Record<VersionId, number>>;
}

/**
 * Cuts the loop, measures every available version of it and hands the matched
 * result to the player. Until then the player keeps what it had.
 */
export function useProgram({ player, track, section }: TrackState, versions: Versions) {
  const [matched, setMatched] = useState<Matched | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const playing = useRef(section);

  const ids = VERSION_IDS.filter((id) => versions[id]);
  const key = ids.map((id) => `${id}:${bandsKey(versions[id]!)}`).join('|');
  const latest = useRef(versions);
  latest.current = versions;

  useEffect(() => {
    if (!track) return;
    setFailed(false);
    let cancel: (() => void) | undefined;
    const timer = setTimeout(() => {
      const { sampleRate } = track;
      const channels = track.channels.map((samples) => cutLoop(samples, sampleRate, section.from, section.to));
      const measured = VERSION_IDS.filter((id) => latest.current[id]);
      const bands = measured.map((id) => [...latest.current[id]!]);
      cancel = runMeasurement(
        { channels, sampleRate, versions: bands },
        {
          onDone: (result) => {
            const levels = matchLevels(result);
            player.setProgram(
              {
                channels,
                sampleRate,
                versions: measured.map((id, i) => ({ id, bands: bands[i]!, gain: levels.gains[i]! })),
              },
              playing.current !== section,
            );
            playing.current = section;
            const gains = Object.fromEntries(measured.map((id, i) => [id, levels.gains[i]!]));
            setMatched({ track, section, key, levels, gains });
          },
          onError: () => setFailed(true),
        },
      );
    }, SETTLE_MS);
    return () => {
      clearTimeout(timer);
      cancel?.();
    };
  }, [attempt, key, player, section, track]);

  const current = matched?.track === track ? matched : null;
  return {
    /** The last finished measurement for this track. */
    matched: current,
    /** True while the levels on screen belong to an older section or EQ. */
    measuring: track !== null && !failed && (current?.section !== section || current.key !== key),
    failed,
    retry: () => setAttempt((n) => n + 1),
  };
}
