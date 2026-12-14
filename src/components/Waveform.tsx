import { useCallback, useEffect, useRef } from 'react';
import { useDict, useMusic } from '../lib/context';
import { MIN_SECTION, moveSection, type LoadedTrack, type Range, type Section } from '../lib/useTrack';
import { fill } from './range';

/** Minutes, seconds and tenths, as in 1:05.3. */
export const formatTime = (seconds: number): string => {
  const tenths = Math.round(seconds * 10);
  return `${Math.floor(tenths / 600)}:${((tenths % 600) / 10).toFixed(1).padStart(4, '0')}`;
};

/** Minutes and full seconds, as in 1:05. */
const clock = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

interface Props {
  track: LoadedTrack;
  range: Range;
  /** What the player has. It trails `range` while a change is being measured. */
  playingRange: Range;
  /** Whether the player already has the song or the section, whichever was asked for. */
  ready: boolean;
  /** Left out while the section must not change. */
  onSection?: (section: Section) => void;
  /** Moves to a second of the whole song. */
  onSeek: (to: number) => void;
}

/** An overview of the track with the looped section, if there is one, and where the music is. */
export function Waveform({ track, range, playingRange, ready, onSection, onSeek }: Props) {
  const t = useDict();
  const { player, playing } = useMusic();
  const playhead = useRef<HTMLElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const time = useRef<HTMLElement>(null);
  /** Where the slider was dragged to, until it is let go. */
  const dragged = useRef<number | null>(null);
  const seek = useRef(onSeek);
  seek.current = onSeek;
  const { seconds, bars } = track;
  const { whole } = range;
  const percent = (at: number) => `${(at / seconds) * 100}%`;

  // The place changes with every frame, so it is written to the page directly.
  const place = useCallback(() => {
    const at = playingRange.from + (dragged.current ?? player.position() ?? 0);
    if (playhead.current) playhead.current.style.left = `${(at / seconds) * 100}%`;
    if (!slider.current || !time.current) return;
    slider.current.value = String(at);
    slider.current.style.setProperty('--fill', `${(at / seconds) * 100}%`);
    const text = `${clock(at)} / ${clock(seconds)}`;
    if (time.current.textContent === text) return;
    time.current.textContent = text;
    slider.current.setAttribute('aria-valuetext', text);
  }, [player, playingRange, seconds]);

  useEffect(() => {
    place();
    if (!playing) return;
    let frame = requestAnimationFrame(function tick() {
      place();
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [place, playing, whole]);

  // A drag moves the music once, when it ends. React has no event for that on a slider.
  useEffect(() => {
    const input = slider.current;
    if (!input) return;
    const onInput = () => {
      dragged.current = input.valueAsNumber;
      place();
    };
    const onEnd = () => {
      if (dragged.current === null) return;
      const to = dragged.current;
      dragged.current = null;
      seek.current(to);
      place();
    };
    const ends = ['change', 'pointerup', 'pointercancel'];
    input.addEventListener('input', onInput);
    ends.forEach((name) => input.addEventListener(name, onEnd));
    return () => {
      input.removeEventListener('input', onInput);
      ends.forEach((name) => input.removeEventListener(name, onEnd));
    };
  }, [place, whole]);

  return (
    <div>
      <div
        className={`wave${whole || onSection ? ' movable' : ''}`}
        aria-hidden
        onClick={(event) => {
          const { left, width } = event.currentTarget.getBoundingClientRect();
          if (!width) return;
          const at = ((event.clientX - left) / width) * seconds;
          if (whole) {
            if (!ready) return;
            onSeek(at);
            return place();
          }
          if (!onSection) return;
          const length = range.to - range.from;
          const start = Math.max(0, Math.round(Math.min(at, seconds - length) * 10) / 10);
          onSection({ from: start, to: Math.min(seconds, start + length) });
        }}
      >
        {!whole && (
          <i className="wave-section" style={{ left: percent(range.from), width: percent(range.to - range.from) }} />
        )}
        <svg viewBox={`0 0 ${bars.length} 100`} preserveAspectRatio="none">
          <path d={bars.map((bar, i) => `M${i + 0.5} ${50 - bar * 46 - 0.5}V${50 + bar * 46 + 0.5}`).join('')} />
        </svg>
        <i className="wave-playhead" ref={playhead} />
      </div>
      {whole && (
        <div className="song-place">
          <input
            type="range"
            ref={slider}
            aria-label={t.listen.position}
            min={0}
            max={seconds}
            step="any"
            defaultValue={0}
            disabled={!ready}
          />
          <span aria-hidden ref={time} />
        </div>
      )}
      {!whole && onSection && (
        <fieldset className="section-ends">
          <legend className="sr-only">{t.listen.section}</legend>
          {(['from', 'to'] as const).map((end) => (
            <label key={end}>
              <span>{t.listen[end]}</span>
              <input
                type="range"
                min={end === 'from' ? 0 : MIN_SECTION}
                max={end === 'from' ? seconds - MIN_SECTION : seconds}
                step={0.1}
                value={range[end]}
                aria-valuetext={formatTime(range[end])}
                style={fill(range[end] / seconds)}
                onChange={(e) => onSection(moveSection(range, end, e.target.valueAsNumber, seconds))}
              />
              <output>{formatTime(range[end])}</output>
            </label>
          ))}
          <p className="hint">{t.listen.sectionHint}</p>
        </fieldset>
      )}
    </div>
  );
}
