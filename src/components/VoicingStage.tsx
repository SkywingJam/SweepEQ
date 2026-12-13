import { Minimize2, RotateCcw, TriangleAlert } from 'lucide-react';
import { useMemo, type CSSProperties } from 'react';
import { formatApo } from '../dsp/apo';
import type { Band } from '../dsp/bands';
import { suggestedPreamp } from '../dsp/response';
import { NEUTRAL, VOICING_IDS, VOICING_RANGE, VOICING_STEP, type Voicing } from '../dsp/voicing';
import { useDict } from '../lib/context';
import type { Source } from './CompressStage';
import { EqChart, formatDb, type Series } from './EqChart';
import { ExportPanel } from './ExportPanel';
import { StageHeader } from './StageHeader';

interface Props {
  source: Source;
  /** The corrections this stage builds on. Null while the pasted text has errors. */
  base: readonly Band[] | null;
  /** The corrections together with the voicing. */
  voiced: readonly Band[];
  voicing: Voicing;
  onVoicing: (voicing: Voicing) => void;
  bandCount: number;
  onCompress: (start: boolean) => void;
}

/** Fills the slider from its centre towards the current value. */
const fromCentre = (value: number): CSSProperties => {
  const at = 50 + (value / VOICING_RANGE) * 50;
  return { '--from': `${Math.min(50, at)}%`, '--to': `${Math.max(50, at)}%` } as CSSProperties;
};

export function VoicingStage({ source, base, voiced, voicing, onVoicing, bandCount, onCompress }: Props) {
  const t = useDict();
  const changed = VOICING_IDS.some((id) => voicing[id] !== 0);
  const series = useMemo<Series[]>(
    () => [
      { id: 'base', label: t.chart.before, bands: base ?? [], visible: changed },
      { id: 'original', label: t.chart.voiced, bands: voiced, visible: true },
    ],
    [base, changed, t, voiced],
  );

  return (
    <>
      <StageHeader title={t.voicing.title} intro={t.voicing.intro} />
      <div className="compress">
        <div className="panel settings">
          {VOICING_IDS.map((id) => {
            const { name, hint, low, high } = t.voicing.controls[id];
            const value = `${formatDb(voicing[id])} dB`;
            return (
              <div key={id} className="voicing">
                <label htmlFor={`voicing-${id}`}>{name}</label>
                <output htmlFor={`voicing-${id}`}>{value}</output>
                <input
                  id={`voicing-${id}`}
                  type="range"
                  className="centred"
                  min={-VOICING_RANGE}
                  max={VOICING_RANGE}
                  step={VOICING_STEP}
                  value={voicing[id]}
                  aria-valuetext={value}
                  aria-describedby={`voicing-${id}-hint`}
                  style={fromCentre(voicing[id])}
                  onChange={(e) => onVoicing({ ...voicing, [id]: e.target.valueAsNumber })}
                />
                <div className="voicing-ends" aria-hidden>
                  <span>{low}</span>
                  <span>{high}</span>
                </div>
                <p className="hint" id={`voicing-${id}-hint`}>
                  {hint}
                </p>
              </div>
            );
          })}
          <button type="button" className="button" disabled={!changed} onClick={() => onVoicing(NEUTRAL)}>
            <RotateCcw aria-hidden />
            {t.voicing.reset}
          </button>
        </div>

        <div className="results">
          <div className="panel">
            <p className="legend">
              {series
                .filter((s) => s.visible)
                .map((s) => (
                  <span key={s.id}>
                    <i className={`key ${s.id}`} />
                    {s.label}
                  </span>
                ))}
            </p>
            <EqChart series={series} />
            {base ? (
              <p className="hint">{t.voicing.base[base.length ? source : 'flat'](base.length)}</p>
            ) : (
              <p className="notice error" role="status">
                <TriangleAlert aria-hidden />
                {t.voicing.blocked}
              </p>
            )}
          </div>
          <div className="actions">
            <button
              type="button"
              className="button primary"
              disabled={!base || !voiced.length}
              onClick={() => onCompress(true)}
            >
              <Minimize2 aria-hidden />
              {t.tune.compress(bandCount)}
            </button>
            <button type="button" className="button quiet" onClick={() => onCompress(false)}>
              {t.voicing.options}
            </button>
          </div>
          {base && voiced.length > 0 && (
            <div className="panel">
              <ExportPanel text={formatApo(voiced, suggestedPreamp(voiced))} fileName="sweepeq-voiced.txt" />
            </div>
          )}
        </div>
      </div>
    </>
  );
}
