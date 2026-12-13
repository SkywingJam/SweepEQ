import { ArrowRight, AudioWaveform, Play, Square, Trash2, TriangleAlert, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  addsSecondPeak,
  annotationMarkers,
  groupMarkers,
  looksNested,
  type AnnotationError,
  type Marker,
  type MarkerType,
} from '../lib/annotations';
import { useAudio, useDict } from '../lib/context';
import { clampFreq, freqToPos, MAX_FREQ, MIN_FREQ, posToFreq, regionOf } from '../lib/freq';
import { roundTo } from '../dsp/bands';
import { StageHeader } from './StageHeader';
import { SweepTrack } from './SweepTrack';
import { AudioNotice, VolumeControl } from './VolumeControl';

interface Props {
  /** False while another step or the guide is in front. Shortcuts then stay quiet. */
  active: boolean;
  markers: Marker[];
  onMarkers: (markers: Marker[]) => void;
  error: { error: AnnotationError; index: number } | null;
  onNext: () => void;
  onSkip: () => void;
  onHelp: () => void;
}

const TYPES: MarkerType[] = ['start', 'peak', 'end'];
const SHORTCUT: Record<MarkerType, string> = { start: 'A', peak: 'W', end: 'D' };
const KEYS: Record<string, MarkerType> = {
  a: 'start',
  arrowleft: 'start',
  w: 'peak',
  arrowup: 'peak',
  d: 'end',
  arrowright: 'end',
};
const NOTICE_MS = 4000;

const isEditable = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  target.closest('input, textarea, select, [role="slider"], [contenteditable]') !== null;

export function SweepStage({ active, markers, onMarkers, error, onNext, onSkip, onHelp }: Props) {
  const t = useDict();
  const { engine, mode } = useAudio();
  const nextId = useRef(1);
  const history = useRef<Marker[][]>([]);
  const [notice, setNotice] = useState(false);

  // The playhead moves every frame, so it is written straight to the page.
  const freq = useRef(MIN_FREQ);
  const playhead = useRef<HTMLDivElement>(null);
  const readout = useRef<HTMLSpanElement>(null);
  const region = useRef<HTMLSpanElement>(null);
  const [dragging, setDragging] = useState(false);
  const resumeSweep = useRef(false);

  const moveTo = useCallback(
    (next: number) => {
      freq.current = clampFreq(next);
      const hz = Math.round(freq.current);
      const head = playhead.current;
      if (head) {
        head.style.left = `${freqToPos(freq.current) * 100}%`;
        head.setAttribute('aria-valuenow', String(hz));
        head.setAttribute('aria-valuetext', `${hz} Hz`);
      }
      if (readout.current) readout.current.textContent = String(hz);
      if (region.current) region.current.textContent = t.regions[regionOf(hz)];
    },
    [t],
  );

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

  const change = (next: Marker[]) => {
    history.current.push(markers);
    onMarkers(next);
  };

  const add = (type: MarkerType) => {
    const at = roundTo(engine.sweepPosition() ?? freq.current, 1);
    if (addsSecondPeak(markers, type, at)) {
      setNotice(true);
      return;
    }
    setNotice(false);
    change([...markers, { id: nextId.current++, type, freq: at }]);
  };

  const undo = () => {
    const previous = history.current.pop();
    if (previous) onMarkers(previous);
  };

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(false), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const addRef = useRef(add);
  addRef.current = add;
  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditable(event.target)) return;
      const type = KEYS[event.key.toLowerCase()];
      if (!type) return;
      event.preventDefault();
      addRef.current(type);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);

  const seek = (next: number) => {
    moveTo(next);
    engine.setFrequency(freq.current);
  };
  const dragStart = (pos: number) => {
    // Hold a steady tone while dragging. The sweep picks up from there on release.
    resumeSweep.current = engine.getState().mode === 'sweep';
    setDragging(true);
    moveTo(posToFreq(pos));
    if (resumeSweep.current) engine.playTone(freq.current);
    else engine.setFrequency(freq.current);
  };
  const dragEnd = (released: boolean) => {
    setDragging(false);
    const resume = resumeSweep.current && engine.getState().mode === 'tone';
    resumeSweep.current = false;
    if (!resume) return;
    if (released && freq.current < MAX_FREQ * 0.99) engine.playSweep(freq.current);
    else engine.stop();
  };
  const nudge = (next: number) => {
    if (engine.getState().mode === 'sweep') engine.playTone(next);
    seek(next);
  };

  const showSweeping = sweeping || (dragging && resumeSweep.current && mode === 'tone');
  const showTone = mode === 'tone' && !showSweeping;

  const groups = useMemo(() => groupMarkers(markers), [markers]);

  return (
    <>
      <StageHeader title={t.sweep.title} intro={t.sweep.intro} onHelp={onHelp} />

      <div className="panel">
        <div className="scope-top">
          <div className="readout">
            <span className="readout-value" ref={readout}>
              20
            </span>
            <span className="readout-unit">Hz</span>
            <span className="readout-region" ref={region} />
          </div>
          <VolumeControl />
        </div>

        <SweepTrack
          groups={groups}
          playhead={playhead}
          onDragStart={dragStart}
          onDrag={(pos) => seek(posToFreq(pos))}
          onDragEnd={dragEnd}
          onNudge={(ratio) => nudge(freq.current * ratio)}
          onJump={nudge}
        />

        <div className="transport">
          <div className="transport-group">
            <button
              type="button"
              className={`button ${showSweeping ? 'sounding' : 'primary'}`}
              onClick={() => (showSweeping ? engine.stop() : engine.playSweep(freq.current))}
            >
              {showSweeping ? <Square aria-hidden /> : <Play aria-hidden />}
              {showSweeping ? t.sweep.stop : t.sweep.play}
            </button>
            <button
              type="button"
              className={`button ${showTone ? 'sounding' : ''}`}
              onClick={() => (showTone ? engine.stop() : engine.playTone(freq.current))}
            >
              {showTone ? <Square aria-hidden /> : <AudioWaveform aria-hidden />}
              {showTone ? t.sweep.stopTone : t.sweep.tone}
            </button>
          </div>
          <div className="transport-group marks" role="group" aria-label={t.sweep.add}>
            <span className="transport-label">{t.sweep.add}</span>
            {TYPES.map((type) => (
              <button
                key={type}
                type="button"
                className="button mark"
                aria-keyshortcuts={SHORTCUT[type]}
                onClick={() => add(type)}
              >
                {t.markers[type]}
                <kbd aria-hidden>{SHORTCUT[type]}</kbd>
              </button>
            ))}
          </div>
        </div>
        <AudioNotice />
        <div aria-live="polite">
          {notice && (
            <p className="notice error">
              <TriangleAlert aria-hidden />
              {t.sweep.secondPeak}
            </p>
          )}
        </div>
      </div>

      <div className="marks-head">
        <h2>{t.sweep.list}</h2>
        {history.current.length > 0 && (
          <button type="button" className="button quiet" onClick={undo}>
            <Undo2 aria-hidden />
            {t.sweep.undo}
          </button>
        )}
      </div>
      {groups.length === 0 ? (
        <p className="empty">{t.sweep.empty}</p>
      ) : (
        <ul className="marks-list">
          {groups.map((group, i) => {
            const members = annotationMarkers(group);
            const ids = new Set(members.map((m) => m.id));
            return (
              <li key={members[0]!.id} className={error?.index === i ? 'invalid' : undefined}>
                <span className="marks-index">{i + 1}</span>
                {TYPES.map((type) => {
                  const marker = group[type];
                  return (
                    <div key={type} className="marks-cell">
                      <span className="marks-type">{t.markers[type]}</span>
                      {marker ? (
                        <FreqInput
                          label={t.sweep.markerFreq(t.markers[type], i + 1)}
                          value={marker.freq}
                          onCommit={(next) =>
                            change(markers.map((m) => (m.id === marker.id ? { ...m, freq: next } : m)))
                          }
                        />
                      ) : (
                        <span className="marks-none">–</span>
                      )}
                    </div>
                  );
                })}
                <button
                  type="button"
                  className="icon-button"
                  aria-label={t.sweep.remove(i + 1)}
                  onClick={() => change(markers.filter((m) => !ids.has(m.id)))}
                >
                  <Trash2 aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {!error && looksNested(markers) && (
        <p className="notice">
          <TriangleAlert aria-hidden />
          {t.sweep.nested}
        </p>
      )}
      {error && (
        <p className="notice error" role="alert">
          <TriangleAlert aria-hidden />
          {t.sweep.errors[error.error](error.index + 1)}
        </p>
      )}

      <div className="actions">
        <button type="button" className="button primary" disabled={!markers.length} onClick={onNext}>
          {t.sweep.next}
          <ArrowRight aria-hidden />
        </button>
        <button type="button" className="button quiet" onClick={onSkip}>
          {t.sweep.skip}
        </button>
      </div>
    </>
  );
}

function FreqInput({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: number;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    setDraft(null);
    const next = Number(draft);
    if (draft.trim() === '' || !Number.isFinite(next)) return;
    const freq = roundTo(clampFreq(next), 1);
    if (freq !== Math.round(value)) onCommit(freq);
  };
  return (
    <input
      className="freq-input"
      inputMode="decimal"
      aria-label={label}
      value={draft ?? Math.round(value)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') setDraft(null);
      }}
    />
  );
}
