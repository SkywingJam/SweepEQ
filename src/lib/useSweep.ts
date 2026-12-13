import { useCallback, useEffect, useRef, useState } from 'react';
import type { MarkerType } from './annotations';
import { useAudio } from './context';
import { clampFreq, freqToPos, MAX_FREQ, MIN_FREQ, posToFreq } from './freq';

/**
 * The playhead of a sweep track and what pressing on the track does.
 * Holding the track plays that spot as a steady tone while held. A running
 * sweep picks up from the release point; a tone that was already on stays on.
 */
export function useSweep(onMove?: (freq: number) => void) {
  const { engine, mode } = useAudio();
  // The playhead moves every frame, so it is written straight to the page.
  const freq = useRef(MIN_FREQ);
  const playhead = useRef<HTMLDivElement>(null);
  const readout = useRef<HTMLOutputElement>(null);
  const [dragging, setDragging] = useState(false);
  const before = useRef<'sweep' | 'tone' | 'idle'>('idle');
  const moved = useRef(onMove);
  moved.current = onMove;

  const moveTo = useCallback((next: number) => {
    freq.current = clampFreq(next);
    const hz = Math.round(freq.current);
    const head = playhead.current;
    if (head) {
      head.style.left = `${freqToPos(freq.current) * 100}%`;
      head.setAttribute('aria-valuenow', String(hz));
      head.setAttribute('aria-valuetext', `${hz} Hz`);
    }
    if (readout.current) readout.current.textContent = `${hz} Hz`;
    moved.current?.(hz);
  }, []);

  useEffect(() => moveTo(freq.current), [moveTo]);

  const sweeping = mode === 'sweep';
  useEffect(() => {
    if (!sweeping) return;
    let frame = requestAnimationFrame(function tick() {
      const position = engine.sweepPosition();
      if (position !== null) moveTo(position);
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [engine, moveTo, sweeping]);

  const seek = (next: number) => {
    moveTo(next);
    engine.setFrequency(freq.current);
  };
  const dragStart = (pos: number) => {
    const current = engine.getState().mode;
    before.current = current === 'sweep' || current === 'tone' ? current : 'idle';
    setDragging(true);
    moveTo(posToFreq(pos));
    if (before.current === 'tone') engine.setFrequency(freq.current);
    else engine.playTone(freq.current);
  };
  const dragEnd = (released: boolean) => {
    setDragging(false);
    const was = before.current;
    before.current = 'idle';
    // Something else stopped the tone mid-drag, such as leaving the window.
    if (engine.getState().mode !== 'tone' || was === 'tone') return;
    if (was === 'sweep' && released && freq.current < MAX_FREQ * 0.99) engine.playSweep(freq.current);
    else engine.stop();
  };
  const nudge = (next: number) => {
    if (engine.getState().mode === 'sweep') engine.playTone(next);
    seek(next);
  };

  const showSweeping = sweeping || (dragging && before.current === 'sweep' && mode === 'tone');
  const showTone = mode === 'tone' && !showSweeping && !(dragging && before.current === 'idle');

  /** Where a new mark goes: the running sweep as heard, or else the playhead. */
  const position = () => engine.sweepPosition() ?? freq.current;

  const trackProps = {
    playhead,
    readout,
    onDragStart: dragStart,
    onDrag: (pos: number) => seek(posToFreq(pos)),
    onDragEnd: dragEnd,
    onNudge: (ratio: number) => nudge(freq.current * ratio),
    onJump: nudge,
  };

  return { freq, moveTo, position, showSweeping, showTone, trackProps };
}

const isEditable = (target: EventTarget | null) =>
  target instanceof Element &&
  target.closest('input, textarea, select, [role="slider"], [contenteditable]') !== null;

/** Buttons that leave Space to the mark shortcut, since focus stays on them after a click. */
export const SPACE_MARKS = { 'data-space-marks': '' } as const;

/**
 * Window shortcuts that place marks. Space marks too, even while focus sits on
 * the play or mark button; on every other button Space keeps pressing that button.
 */
export function useMarkKeys(keys: Record<string, MarkerType>, onMark: (type: MarkerType) => void) {
  const mark = useRef(onMark);
  mark.current = onMark;
  useEffect(() => {
    const typeOf = (event: KeyboardEvent): MarkerType | undefined => {
      if (event.ctrlKey || event.metaKey || event.altKey || isEditable(event.target)) return;
      if (
        event.key === ' ' &&
        event.target instanceof Element &&
        event.target.closest('button') &&
        !event.target.closest('[data-space-marks]')
      ) {
        return;
      }
      return keys[event.key.toLowerCase()];
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const type = typeOf(event);
      if (!type) return;
      event.preventDefault();
      if (!event.repeat) mark.current(type);
    };
    // A button reacts to Space when the key comes up, so that has to be held back as well.
    const onKeyUp = (event: KeyboardEvent) => {
      if (typeOf(event)) event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [keys]);
}
