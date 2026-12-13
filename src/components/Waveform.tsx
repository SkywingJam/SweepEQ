import { useEffect, useRef } from 'react';
import { useDict, useMusic } from '../lib/context';
import { MIN_SECTION, moveSection, type LoadedTrack, type Section } from '../lib/useTrack';
import { fill } from './range';

/** Minutes, seconds and tenths, as in 1:05.3. */
export const formatTime = (seconds: number): string => {
  const tenths = Math.round(seconds * 10);
  return `${Math.floor(tenths / 600)}:${((tenths % 600) / 10).toFixed(1).padStart(4, '0')}`;
};

interface Props {
  track: LoadedTrack;
  section: Section;
  /** Where the loop that is playing begins. It trails `section` while a change is being measured. */
  playingFrom: number;
  /** Left out while the section must not change. */
  onSection?: (section: Section) => void;
}

/** An overview of the track with the looped section and where the music is in it. */
export function Waveform({ track, section, playingFrom, onSection }: Props) {
  const t = useDict();
  const { player, playing } = useMusic();
  const playhead = useRef<HTMLElement>(null);
  const { seconds, bars } = track;
  const percent = (time: number) => `${(time / seconds) * 100}%`;

  useEffect(() => {
    const place = () => {
      const at = player.position();
      if (playhead.current && at !== null) {
        playhead.current.style.left = `${((playingFrom + at) / seconds) * 100}%`;
      }
    };
    place();
    if (!playing) return;
    let frame = requestAnimationFrame(function tick() {
      place();
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [player, playing, playingFrom, seconds]);

  return (
    <div>
      <div
        className={`wave${onSection ? ' movable' : ''}`}
        aria-hidden
        onClick={(event) => {
          const { left, width } = event.currentTarget.getBoundingClientRect();
          if (!onSection || !width) return;
          const length = section.to - section.from;
          const from = Math.min(((event.clientX - left) / width) * seconds, seconds - length);
          const start = Math.max(0, Math.round(from * 10) / 10);
          onSection({ from: start, to: Math.min(seconds, start + length) });
        }}
      >
        <i className="wave-section" style={{ left: percent(section.from), width: percent(section.to - section.from) }} />
        <svg viewBox={`0 0 ${bars.length} 100`} preserveAspectRatio="none">
          <path d={bars.map((bar, i) => `M${i + 0.5} ${50 - bar * 46 - 0.5}V${50 + bar * 46 + 0.5}`).join('')} />
        </svg>
        <i className="wave-playhead" ref={playhead} />
      </div>
      {onSection && (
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
                value={section[end]}
                aria-valuetext={formatTime(section[end])}
                style={fill(section[end] / seconds)}
                onChange={(e) => onSection(moveSection(section, end, e.target.valueAsNumber, seconds))}
              />
              <output>{formatTime(section[end])}</output>
            </label>
          ))}
          <p className="hint">{t.listen.sectionHint}</p>
        </fieldset>
      )}
    </div>
  );
}
