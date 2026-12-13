import { ArrowRight, AudioWaveform, Play, Square, Trash2, TriangleAlert, Undo2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  annotationMarkers,
  groupMarkers,
  looksNested,
  type AnnotationError,
  type Marker,
  type MarkerType,
} from '../lib/annotations';
import { useAudio, useDict } from '../lib/context';
import { clampFreq, regionOf } from '../lib/freq';
import { SPACE_MARKS, useMarkKeys, useSweep } from '../lib/useSweep';
import { roundTo } from '../dsp/bands';
import { StageHeader } from './StageHeader';
import { SweepTrack } from './SweepTrack';
import { AudioNotice, VolumeControl } from './VolumeControl';

interface Props {
  markers: Marker[];
  /** Adds a mark. False when it would put a second peak inside a region. */
  onAdd: (type: MarkerType, freq: number) => boolean;
  onMarkers: (markers: Marker[]) => void;
  onUndo: () => void;
  canUndo: boolean;
  error: { error: AnnotationError; index: number } | null;
  onNext: () => void;
  onSkip: () => void;
}

const TYPES: MarkerType[] = ['start', 'peak', 'end'];
const SHORTCUT: Record<MarkerType, string> = { start: 'A', peak: 'W', end: 'D' };
const KEYS: Record<string, MarkerType> = {
  a: 'start',
  arrowleft: 'start',
  w: 'peak',
  arrowup: 'peak',
  ' ': 'peak',
  d: 'end',
  arrowright: 'end',
};
const NOTICE_MS = 4000;

export function SweepStage({ markers, onAdd, onMarkers, onUndo, canUndo, error, onNext, onSkip }: Props) {
  const t = useDict();
  const { engine } = useAudio();
  const [notice, setNotice] = useState(false);
  const readout = useRef<HTMLSpanElement>(null);
  const region = useRef<HTMLSpanElement>(null);
  const sweep = useSweep((hz) => {
    if (readout.current) readout.current.textContent = String(hz);
    if (region.current) region.current.textContent = t.regions[regionOf(hz)];
  });
  const { showSweeping, showTone } = sweep;

  const add = (type: MarkerType) => {
    const ok = onAdd(type, roundTo(sweep.position(), 1));
    setNotice(!ok);
  };

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(false), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  useMarkKeys(KEYS, add);

  const change = onMarkers;

  const groups = useMemo(() => groupMarkers(markers), [markers]);

  return (
    <>
      <StageHeader title={t.sweep.title} intro={t.sweep.intro} />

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

        <SweepTrack groups={groups} {...sweep.trackProps} />

        <div className="transport">
          <div className="transport-group">
            <button
              type="button"
              className={`button${showSweeping ? ' sounding' : ''}`}
              onClick={() => (showSweeping ? engine.stop() : engine.playSweep(sweep.freq.current))}
              {...SPACE_MARKS}
            >
              {showSweeping ? <Square aria-hidden /> : <Play aria-hidden />}
              {showSweeping ? t.sweep.stop : t.sweep.play}
            </button>
            <button
              type="button"
              className={`button${showTone ? ' sounding' : ''}`}
              onClick={() => (showTone ? engine.stop() : engine.playTone(sweep.freq.current))}
              {...SPACE_MARKS}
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
                {...SPACE_MARKS}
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
        {canUndo && (
          <button type="button" className="button quiet" onClick={onUndo}>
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
