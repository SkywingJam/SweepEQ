import { ArrowRight, Check, Minimize2, Play, RotateCcw, Square } from 'lucide-react';
import { useMemo } from 'react';
import { formatApo } from '../dsp/apo';
import type { Band } from '../dsp/bands';
import { suggestedPreamp } from '../dsp/response';
import type { Target } from '../lib/annotations';
import { GAIN_RANGE } from '../lib/blind';
import { useAudio, useDict } from '../lib/context';
import type { Pass } from '../lib/state';
import { EqChart, type Series } from './EqChart';
import { ExportPanel } from './ExportPanel';
import { fill } from './range';
import { StageHeader } from './StageHeader';
import { AudioNotice, VolumeControl } from './VolumeControl';

interface Props {
  targets: Target[];
  /** The blind pass in progress, or null while the result is shown. */
  pass: Pass | null;
  passes: number[][];
  result: Band[] | null;
  bandCount: number;
  onGain: (gain: number) => void;
  onPlay: (pass: Pass) => void;
  onAdvance: () => void;
  onAgain: () => void;
  onShowResult: () => void;
  onVoicing: () => void;
  onCompress: () => void;
  onSweep: () => void;
}

export function TuneStage(props: Props) {
  const { targets, pass, passes, result, bandCount, onGain, onPlay, onAdvance, onAgain } = props;
  const { onShowResult, onVoicing, onCompress, onSweep } = props;
  const t = useDict();
  const { engine, mode } = useAudio();

  const series = useMemo<Series[]>(
    () => [{ id: 'original', label: t.chart.tuned, bands: result ?? [], visible: true }],
    [result, t],
  );

  if (!targets.length) {
    return (
      <div className="blank">
        <h1>{t.tune.emptyTitle}</h1>
        <p>{t.tune.empty}</p>
        <button type="button" className="button primary" onClick={onSweep}>
          {t.tune.toSweep}
        </button>
      </div>
    );
  }

  const playing = mode === 'noise';

  if (!pass && result) {
    return (
      <>
        <StageHeader title={t.tune.results} intro={t.tune.resultsIntro(passes.length)} />
        <div className="panel">
          <EqChart series={series} />
        </div>
        <div className="actions">
          <button type="button" className="button primary" onClick={onVoicing}>
            {t.tune.voicing}
            <ArrowRight aria-hidden />
          </button>
          <button type="button" className="button" onClick={onCompress}>
            <Minimize2 aria-hidden />
            {t.tune.compress(bandCount)}
          </button>
          <button type="button" className="button quiet" onClick={onAgain}>
            <RotateCcw aria-hidden />
            {t.tune.again}
          </button>
        </div>
        <div className="panel">
          <ExportPanel text={formatApo(result, suggestedPreamp(result))} fileName="sweepeq.txt" />
        </div>
      </>
    );
  }

  if (!pass) return null;
  const last = pass.step === pass.order.length - 1;

  return (
    <>
      <StageHeader title={t.tune.title} intro={t.tune.intro} />
      <div className="panel">
        <div className="scope-top">
          <div className="progress">
            <p>
              <strong>{t.tune.progress(pass.step + 1, targets.length)}</strong>
              <span>{t.tune.pass(passes.length + 1)}</span>
            </p>
            <div className="progress-bar" aria-hidden>
              <i style={{ width: `${(pass.step / targets.length) * 100}%` }} />
            </div>
          </div>
          <VolumeControl />
        </div>

        <div className="blind">
          <input
            type="range"
            className="blind-slider"
            min={-GAIN_RANGE}
            max={GAIN_RANGE}
            step={0.1}
            value={pass.gain}
            aria-label={t.tune.slider}
            style={fill((pass.gain + GAIN_RANGE) / (2 * GAIN_RANGE))}
            onChange={(e) => onGain(e.target.valueAsNumber)}
          />
          <div className="blind-ends" aria-hidden>
            <span>{t.tune.softer}</span>
            <span>{t.tune.harsher}</span>
          </div>
        </div>

        <div className="transport even">
          <button
            type="button"
            className={`button big${playing ? ' sounding' : ''}`}
            onClick={() => (playing ? engine.stop() : onPlay(pass))}
          >
            {playing ? <Square aria-hidden /> : <Play aria-hidden />}
            {playing ? t.tune.stop : t.tune.play}
          </button>
          <button type="button" className="button big primary" onClick={onAdvance}>
            {last ? <Check aria-hidden /> : <ArrowRight aria-hidden />}
            {last ? t.tune.finish : t.tune.next}
          </button>
        </div>
        <AudioNotice />
      </div>
      {result && (
        <div className="actions">
          <button
            type="button"
            className="button quiet"
            onClick={onShowResult}
          >
            {t.tune.back}
          </button>
        </div>
      )}
    </>
  );
}
