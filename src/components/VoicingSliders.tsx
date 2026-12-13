import type { CSSProperties } from 'react';
import { VOICING_IDS, VOICING_RANGE, VOICING_STEP, type Voicing } from '../dsp/voicing';
import { useDict } from '../lib/context';
import { formatDb } from './EqChart';

/** Fills the slider from its centre towards the current value. */
const fromCentre = (value: number): CSSProperties => {
  const at = 50 + (value / VOICING_RANGE) * 50;
  return { '--from': `${Math.min(50, at)}%`, '--to': `${Math.max(50, at)}%` } as CSSProperties;
};

interface Props {
  voicing: Voicing;
  onVoicing: (voicing: Voicing) => void;
  /** Shows a line under each slider about what it changes. */
  hints?: boolean;
}

export function VoicingSliders({ voicing, onVoicing, hints }: Props) {
  const t = useDict();
  return (
    <div className="voicing-list">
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
              aria-describedby={hints ? `voicing-${id}-hint` : undefined}
              style={fromCentre(voicing[id])}
              onChange={(e) => onVoicing({ ...voicing, [id]: e.target.valueAsNumber })}
            />
            <div className="ends" aria-hidden>
              <span>{low}</span>
              <span>{high}</span>
            </div>
            {hints && (
              <p className="hint" id={`voicing-${id}-hint`}>
                {hint}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
