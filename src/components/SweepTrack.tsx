import { useRef, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { bandDb } from '../dsp/response';
import { annotationMarkers, annotationTarget, annotationError, type Annotation } from '../lib/annotations';
import { useDict } from '../lib/context';
import { formatTick, FREQ_TICKS, freqToPos, MAX_FREQ, MIN_FREQ, posToFreq } from '../lib/freq';

interface Props {
  groups: Annotation[];
  playhead: RefObject<HTMLDivElement | null>;
  readout: RefObject<HTMLOutputElement | null>;
  /** Shows the frequency in the corner of the track. */
  withReadout?: boolean;
  onDragStart: (pos: number) => void;
  onDrag: (pos: number) => void;
  onDragEnd: (released: boolean) => void;
  onNudge: (ratio: number) => void;
  onJump: (freq: number) => void;
}

const MINOR = [30, 40, 60, 70, 80, 90, 300, 400, 600, 700, 800, 900, 3000, 4000, 6000, 7000, 8000, 9000];
/** Labels kept where the track is small or busy. */
const SPARSE = [20, 100, 1000, 10000];
const PREVIEW_DB = 6;
const STEPS = 400;

/** Outline of the filter a finished mark will become, drawn in a 1000 by 100 box. */
function previewPath(group: Annotation): string | null {
  const target = annotationError(group) ? null : annotationTarget(group);
  if (!target) return null;
  const band = { type: 'PK' as const, ...target, gain: PREVIEW_DB };
  const top = (db: number) => (100 - (db / PREVIEW_DB) * 58).toFixed(2);
  const points = Array.from({ length: STEPS + 1 }, (_, i) => {
    const pos = i / STEPS;
    return [pos, posToFreq(pos)] as const;
  });
  points.push([freqToPos(target.freq), target.freq]);
  points.sort((a, b) => a[0] - b[0]);
  return `M0 100 ${points.map(([pos, f]) => `L${(pos * 1000).toFixed(1)} ${top(bandDb(band, f))}`).join(' ')} L1000 100 Z`;
}

export function SweepTrack(props: Props) {
  const { groups, playhead, readout, withReadout, onDragStart, onDrag, onDragEnd, onNudge, onJump } = props;
  const t = useDict();
  /** The part from 20 Hz to 20 kHz. The track is a little wider, so the handle fits at both ends. */
  const area = useRef<HTMLDivElement>(null);
  const pointer = useRef<number | null>(null);

  const positionOf = (event: PointerEvent) => {
    const { left, width } = area.current!.getBoundingClientRect();
    return width ? Math.min(1, Math.max(0, (event.clientX - left) / width)) : 0;
  };
  const finish = (event: PointerEvent, released: boolean) => {
    if (pointer.current !== event.pointerId) return;
    pointer.current = null;
    onDragEnd(released);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const step = event.shiftKey ? 2 ** (1 / 3) : 2 ** (1 / 48);
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') onNudge(step);
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') onNudge(1 / step);
    else if (event.key === 'Home') onJump(MIN_FREQ);
    else if (event.key === 'End') onJump(MAX_FREQ);
    else return;
    event.preventDefault();
  };

  return (
    <div
      className="track"
      onMouseDown={(event) => {
        // Keep focus where it was, so the arrow keys go on placing marks.
        event.preventDefault();
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      }}
      onPointerDown={(event) => {
        if (pointer.current !== null || event.button !== 0) return;
        pointer.current = event.pointerId;
        event.currentTarget.setPointerCapture?.(event.pointerId);
        onDragStart(positionOf(event));
      }}
      onPointerMove={(event) => {
        if (pointer.current === event.pointerId) onDrag(positionOf(event));
      }}
      onPointerUp={(event) => finish(event, true)}
      onPointerCancel={(event) => finish(event, false)}
    >
      <div className="track-area" ref={area}>
        {MINOR.map((f) => (
          <i key={f} className="track-line minor" style={{ left: `${freqToPos(f) * 100}%` }} />
        ))}
        {FREQ_TICKS.map((f) => (
          <i
            key={f}
            className={`track-line${SPARSE.includes(f) ? ' sparse' : ''}`}
            style={{ left: `${freqToPos(f) * 100}%` }}
          >
            <span>{formatTick(f)}</span>
          </i>
        ))}

        {groups.map((group) => {
          const path = previewPath(group);
          const key = annotationMarkers(group)[0]!.id;
          return (
            <div key={key} className="track-mark">
              {group.start && group.end && (
                <div
                  className="track-region"
                  style={{
                    left: `${freqToPos(group.start.freq) * 100}%`,
                    width: `${(freqToPos(group.end.freq) - freqToPos(group.start.freq)) * 100}%`,
                  }}
                />
              )}
              {path && (
                <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden>
                  <path d={path} vectorEffect="non-scaling-stroke" />
                </svg>
              )}
              {annotationMarkers(group).map((marker) => (
                <div
                  key={marker.id}
                  className={`track-handle ${marker.type}`}
                  style={{ left: `${freqToPos(marker.freq) * 100}%` }}
                >
                  <span>{t.markers[marker.type].charAt(0)}</span>
                </div>
              ))}
            </div>
          );
        })}

        {withReadout && <output className="track-readout" ref={readout} aria-hidden />}
        <div
          ref={playhead}
          className="playhead"
          role="slider"
          tabIndex={0}
          aria-label={t.sweep.position}
          aria-valuemin={MIN_FREQ}
          aria-valuemax={MAX_FREQ}
          aria-valuenow={MIN_FREQ}
          onKeyDown={onKeyDown}
        />
      </div>
    </div>
  );
}
