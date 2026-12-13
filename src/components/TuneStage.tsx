import { ArrowRight, Check, Minimize2, Play, RotateCcw, Square } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatApo } from '../dsp/apo';
import type { Band } from '../dsp/bands';
import { suggestedPreamp } from '../dsp/response';
import type { Target } from '../lib/annotations';
import { averageBands, GAIN_RANGE, randomStart, shuffled } from '../lib/blind';
import { useAudio, useDict } from '../lib/context';
import { EqChart, type Series } from './EqChart';
import { ExportPanel } from './ExportPanel';
import { fill } from './range';
import { StageHeader } from './StageHeader';
import { AudioNotice, VolumeControl } from './VolumeControl';

interface Props {
  targets: Target[];
  bandCount: number;
  onResult: (bands: Band[]) => void;
  onVoicing: () => void;
  onCompress: () => void;
  onSweep: () => void;
  onHelp: () => void;
}

interface Pass {
  order: number[];
  step: number;
  /** Gains by target. Peaks that are still to come stay at 0 dB. */
  gains: number[];
  gain: number;
}

const newPass = (count: number): Pass => ({
  order: shuffled(count),
  step: 0,
  gains: Array<number>(count).fill(0),
  gain: randomStart(),
});

export function TuneStage({ targets, bandCount, onResult, onVoicing, onCompress, onSweep, onHelp }: Props) {
  const t = useDict();
  const { engine, mode } = useAudio();
  const [pass, setPass] = useState(() => newPass(targets.length));
  const [passes, setPasses] = useState<number[][]>([]);
  const [measuring, setMeasuring] = useState(true);

  const result = useMemo(
    () => (passes.length ? averageBands(targets, passes) : null),
    [passes, targets],
  );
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

  const play = ({ order, step, gains, gain }: Pass) => {
    const active = order[step]!;
    const bands = targets.map((target, i): Band => ({
      type: 'PK',
      ...target,
      gain: i === active ? gain : gains[i]!,
    }));
    engine.playNoise(bands, active);
  };

  const playing = mode === 'noise';
  const last = pass.step === pass.order.length - 1;

  const advance = () => {
    const gains = pass.gains.with(pass.order[pass.step]!, pass.gain);
    if (!last) {
      const next: Pass = { ...pass, gains, step: pass.step + 1, gain: randomStart() };
      setPass(next);
      if (playing) play(next);
      return;
    }
    engine.stop();
    const nextPasses = [...passes, gains];
    setPasses(nextPasses);
    setMeasuring(false);
    onResult(averageBands(targets, nextPasses));
  };

  const again = () => {
    setPass(newPass(targets.length));
    setMeasuring(true);
  };

  if (!measuring && result) {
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
          <button type="button" className="button quiet" onClick={again}>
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

  return (
    <>
      <StageHeader title={t.tune.title} intro={t.tune.intro} onHelp={onHelp} />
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
            onChange={(e) => {
              const gain = e.target.valueAsNumber;
              setPass({ ...pass, gain });
              engine.setActiveGain(gain);
            }}
          />
          <div className="blind-ends" aria-hidden>
            <span>{t.tune.softer}</span>
            <span>{t.tune.harsher}</span>
          </div>
        </div>

        <div className="transport even">
          <button
            type="button"
            className={`button big ${playing ? 'sounding' : 'primary'}`}
            onClick={() => (playing ? engine.stop() : play(pass))}
          >
            {playing ? <Square aria-hidden /> : <Play aria-hidden />}
            {playing ? t.tune.stop : t.tune.play}
          </button>
          <button type="button" className="button big" onClick={advance}>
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
            onClick={() => {
              engine.stop();
              setMeasuring(false);
            }}
          >
            {t.tune.back}
          </button>
        </div>
      )}
    </>
  );
}
