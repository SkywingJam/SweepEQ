import {
  Check,
  ChevronLeft,
  CircleOff,
  DoorClosed,
  Headphones,
  LoaderCircle,
  Minus,
  Plus,
  Play,
  Square,
  TriangleAlert,
  Undo2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { formatApo } from '../dsp/apo';
import { bandsKey, roundTo, type Band } from '../dsp/bands';
import { fitError, suggestedPreamp } from '../dsp/response';
import { groupMarkers, type MarkerType } from '../lib/annotations';
import { GAIN_RANGE } from '../lib/blind';
import { copyText, downloadText } from '../lib/clipboard';
import { useAudio, useDict } from '../lib/context';
import { EXAMPLE } from '../lib/example';
import { IMPORT_PHASES, PHASES, type FlowStep } from '../lib/route';
import type { AppState } from '../lib/state';
import { SPACE_MARKS, useMarkKeys, useSweep } from '../lib/useSweep';
import { EqChart, formatHz, type Series } from './EqChart';
import { ParamsTable } from './ParamsTable';
import { Phrases } from './Phrases';
import { fill } from './range';
import { SweepTrack } from './SweepTrack';
import { AudioNotice, VolumeControl } from './VolumeControl';
import { VoicingSliders } from './VoicingSliders';

type Props = { app: AppState };

const BACK: Partial<Record<FlowStep, FlowStep>> = {
  volume: 'prep',
  listen: 'volume',
  mark: 'listen',
  tuneIntro: 'mark',
  tune: 'tuneIntro',
  result: 'tuneIntro',
  slots: 'voicing',
  done: 'slots',
};

const HEAR_MS = 1500;
const MARK_KEYS: Record<string, MarkerType> = { ' ': 'peak', w: 'peak', arrowup: 'peak' };

/** One step per screen: a title, a sentence, one control and one main button. */
export function Flow({ app }: Props) {
  const t = useDict();
  const { mode } = useAudio();
  const step = app.shownStep!;
  const { go, markPlayed } = app;

  // A step counts as heard once anything sounded on it.
  useEffect(() => {
    if (mode !== 'idle') markPlayed(step);
  }, [markPlayed, mode, step]);

  const to = (next: FlowStep) => go({ view: 'flow', step: next });
  const back = () => {
    if (step === 'import') return go({ view: 'home' });
    if (step === 'voicing') {
      return to(app.source === 'paste' ? 'import' : app.tuned && app.targets.length ? 'result' : 'mark');
    }
    if (step === 'tune') app.dropPass();
    const previous = BACK[step];
    if (previous) to(previous);
    else go({ view: 'home' });
  };

  const phases = app.fromImport(step) ? IMPORT_PHASES : PHASES;
  const phase = phases.findIndex((p) => p.includes(step));
  const all = phases.flat();

  return (
    <div className="screen">
      <header className="bar flow-bar">
        <button type="button" className="icon-btn" aria-label={t.back} onClick={back}>
          <ChevronLeft aria-hidden />
        </button>
        <div
          className={`prog${phases.length < 4 ? ' short' : ''}`}
          role="progressbar"
          aria-label={t.flow.progress}
          aria-valuemin={1}
          aria-valuemax={all.length}
          aria-valuenow={all.indexOf(step) + 1}
        >
          {phases.map((p, i) => (
            <i
              key={i}
              style={{ '--f': i < phase ? 1 : i > phase ? 0 : (p.indexOf(step) + 1) / p.length } as CSSProperties}
            />
          ))}
        </div>
        <button type="button" className="text-btn quiet" onClick={() => go({ view: 'home' })}>
          {t.exit}
        </button>
      </header>
      <Step key={step === 'tune' ? `tune-${app.pass?.step ?? 0}` : step} app={app} step={step} to={to} />
    </div>
  );
}

interface StepProps extends Props {
  step: FlowStep;
  to: (step: FlowStep) => void;
}

function Step(props: StepProps) {
  switch (props.step) {
    case 'prep':
      return <Prep {...props} />;
    case 'volume':
      return <Volume {...props} />;
    case 'listen':
      return <Listen {...props} />;
    case 'mark':
      return <Mark {...props} />;
    case 'tuneIntro':
      return <TuneIntro {...props} />;
    case 'tune':
      return <Tune {...props} />;
    case 'result':
      return <Result {...props} />;
    case 'voicing':
      return <VoicingStep {...props} />;
    case 'slots':
      return <Slots {...props} />;
    case 'done':
      return <Done {...props} />;
    case 'import':
      return <Import {...props} />;
  }
}

interface Action {
  label: string;
  onClick: () => void;
  quiet?: boolean;
}

interface ScreenProps {
  title: string;
  lead?: string;
  icon?: ReactNode;
  wide?: boolean;
  primary: Action & { disabled?: boolean; busy?: boolean; done?: boolean };
  secondary?: Action[];
  children?: ReactNode;
}

/** Upright, text, control and button stack. Wider than tall, the control sits in a panel on the right. */
function Screen({ title, lead, icon, wide, primary, secondary, children }: ScreenProps) {
  return (
    <main className={`flow-body enter${wide ? ' wide' : ''}`}>
      <div className="flow-side">
        <div className="flow-text">
          {icon && <div className="hero-ic">{icon}</div>}
          <h1>{title}</h1>
          {lead && (
            <p className="lead">
              <Phrases>{lead}</Phrases>
            </p>
          )}
        </div>
        <footer className="flow-foot">
          <button
            type="button"
            className="btn primary cta"
            disabled={primary.disabled || primary.busy}
            aria-busy={primary.busy || undefined}
            onClick={primary.onClick}
          >
            {primary.busy && <LoaderCircle aria-hidden className="spin" />}
            {primary.done && <Check aria-hidden />}
            {primary.label}
          </button>
          {secondary ? (
            <div className="foot-links">
              {secondary.map((action) => (
                <button
                  key={action.label}
                  type="button"
                  className={`text-btn${action.quiet ? ' quiet' : ''}`}
                  onClick={action.onClick}
                >
                  {action.label}
                </button>
              ))}
            </div>
          ) : (
            <div className="foot-spacer" />
          )}
        </footer>
      </div>
      <div className="flow-stage">
        {children}
        <AudioNotice />
      </div>
    </main>
  );
}

function PlayButton({ on, onClick, small }: { on: boolean; onClick: () => void; small?: boolean }) {
  const t = useDict();
  return (
    <button
      type="button"
      className={`play${small ? ' sm' : ''}${on ? ' on' : ''}`}
      aria-label={on ? t.stop : t.play}
      aria-pressed={on}
      onClick={onClick}
      {...SPACE_MARKS}
    >
      {on ? <Square aria-hidden /> : <Play aria-hidden />}
    </button>
  );
}

function Prep({ to }: StepProps) {
  const t = useDict();
  const icons = [Headphones, CircleOff, DoorClosed];
  return (
    <Screen
      title={t.flow.prep.title}
      icon={<Headphones aria-hidden />}
      primary={{ label: t.next, onClick: () => to('volume') }}
    >
      <ul className="rows">
        {t.flow.prep.rows.map((row, i) => {
          const Icon = icons[i]!;
          return (
            <li key={row.title}>
              <Icon aria-hidden />
              <div>
                <b>{row.title}</b>
                {row.sub && (
                  <small>
                    <Phrases>{row.sub}</Phrases>
                  </small>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </Screen>
  );
}

function Volume({ app, to }: StepProps) {
  const t = useDict();
  const { engine, mode } = useAudio();
  const next = () => {
    app.setVolumeChecked(true);
    const resume = app.resumeTo;
    app.setResumeTo(null);
    to(resume ?? 'listen');
  };
  return (
    <Screen
      title={t.flow.volume.title}
      lead={t.flow.volume.lead}
      primary={{ label: t.next, onClick: next, disabled: !app.played.has('volume') }}
    >
      <div className="stage">
        <PlayButton on={mode === 'noise'} onClick={() => (mode === 'noise' ? engine.stop() : engine.playNoise([]))} />
        <VolumeControl compact />
      </div>
    </Screen>
  );
}

function Listen({ app, to }: StepProps) {
  const t = useDict();
  const { engine } = useAudio();
  const sweep = useSweep();
  // Moving the playhead with the keyboard turns a sweep into a steady tone, which needs a stop button too.
  const sounding = sweep.showSweeping || sweep.showTone;
  const groups = useMemo(() => groupMarkers(app.markers), [app.markers]);
  return (
    <Screen
      title={t.flow.listen.title}
      lead={t.flow.listen.lead}
      wide
      primary={{ label: t.next, onClick: () => to('mark'), disabled: !app.played.has('listen') }}
    >
      <div className="stage">
        <SweepTrack groups={groups} withReadout {...sweep.trackProps} />
        <PlayButton on={sounding} onClick={() => (sounding ? engine.stop() : engine.playSweep(sweep.freq.current))} />
        <p className="hint">{t.flow.listen.hint}</p>
      </div>
    </Screen>
  );
}

function Mark({ app, to }: StepProps) {
  const t = useDict();
  const { engine } = useAudio();
  const sweep = useSweep();
  const sounding = sweep.showSweeping || sweep.showTone;
  const [notice, setNotice] = useState(false);
  const [hearing, setHearing] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const groups = useMemo(() => groupMarkers(app.markers), [app.markers]);
  const chips = useMemo(
    () => [...app.markers].sort((a, b) => a.freq - b.freq),
    [app.markers],
  );

  useEffect(() => () => clearTimeout(timer.current), []);

  const mark = () => setNotice(!app.addMarker('peak', roundTo(sweep.position(), 1)));
  useMarkKeys(MARK_KEYS, mark);

  const hear = (id: number, freq: number) => {
    sweep.moveTo(freq);
    engine.playTone(freq);
    setHearing(id);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (engine.getState().mode === 'tone') engine.stop();
      setHearing(null);
    }, HEAR_MS);
  };

  const next = () => {
    if (app.commitTargets().ok) to('tuneIntro');
  };
  const none = () => {
    app.dropMarkers();
    app.setSource('tuned');
    to('voicing');
  };

  return (
    <Screen
      title={t.flow.mark.title}
      lead={t.flow.mark.lead}
      wide
      primary={{ label: t.next, onClick: next, disabled: app.markers.length === 0 }}
      secondary={[{ label: t.flow.mark.none, onClick: none }]}
    >
      <div className="stage tight">
        <SweepTrack groups={groups} withReadout {...sweep.trackProps} />
        <div className="transport-row">
          <PlayButton
            small
            on={sounding}
            onClick={() => (sounding ? engine.stop() : engine.playSweep(sweep.freq.current))}
          />
          <button
            type="button"
            className="btn heard mark-btn"
            aria-keyshortcuts="Space W ArrowUp"
            onClick={mark}
            {...SPACE_MARKS}
          >
            {t.flow.mark.mark}
            <kbd aria-hidden>{t.flow.mark.key}</kbd>
          </button>
          <button
            type="button"
            className="icon-btn undo-btn"
            aria-label={t.undo}
            disabled={!app.canUndo}
            onClick={app.undo}
          >
            <Undo2 aria-hidden />
          </button>
        </div>
        <ul className="chips" aria-label={t.sweep.list}>
          {chips.map((m) => (
            <li key={m.id} className={`chip${hearing === m.id ? ' on' : ''}`}>
              <button type="button" onClick={() => hear(m.id, m.freq)}>
                {formatHz(m.freq)}
              </button>
              <button
                type="button"
                aria-label={t.sweep.remove(chips.indexOf(m) + 1)}
                onClick={() => app.changeMarkers(app.markers.filter((x) => x.id !== m.id))}
              >
                <X aria-hidden />
              </button>
            </li>
          ))}
        </ul>
        <div aria-live="polite">
          {notice && (
            <p className="notice error">
              <TriangleAlert aria-hidden />
              {t.sweep.secondPeak}
            </p>
          )}
        </div>
        {app.sweepError && (
          <p className="notice error" role="alert">
            <TriangleAlert aria-hidden />
            {t.sweep.errors[app.sweepError.error](app.sweepError.index + 1)}
          </p>
        )}
      </div>
    </Screen>
  );
}

function TuneIntro({ app, to }: StepProps) {
  const t = useDict();
  return (
    <Screen
      title={t.flow.tuneIntro.title}
      lead={t.flow.tuneIntro.lead}
      primary={{
        label: t.flow.tuneIntro.start,
        onClick: () => {
          app.startPass();
          to('tune');
        },
      }}
    >
      <div className="demo" aria-hidden>
        <div className="demo-track">
          <i className="demo-thumb" />
        </div>
        <div className="ends">
          <span>{t.tune.softer}</span>
          <span>{t.tune.harsher}</span>
        </div>
      </div>
      <ol className="rows">
        {t.flow.tuneIntro.rows.map((row, i) => (
          <li key={row}>
            <span className="num">{i + 1}</span>
            <div>
              <b>{row}</b>
            </div>
          </li>
        ))}
      </ol>
      <p className="hint note">{t.flow.tuneIntro.note}</p>
    </Screen>
  );
}

function Tune({ app, to }: StepProps) {
  const t = useDict();
  const { engine, mode } = useAudio();
  const { pass } = app;
  const last = pass ? pass.step === pass.order.length - 1 : false;
  const playing = mode === 'noise';
  return (
    <Screen
      title={t.flow.tune.title}
      lead={t.flow.tune.lead}
      wide
      primary={{
        label: last ? t.flow.tune.finish : t.flow.tune.next,
        disabled: !pass,
        onClick: () => {
          if (app.advance() === 'done') to('result');
        },
      }}
    >
      {pass && (
        <div className="stage">
          <div className="blind-box">
            <p className="count">{t.flow.tune.count(pass.step + 1, pass.order.length)}</p>
            <input
              type="range"
              className="blind-slider"
              min={-GAIN_RANGE}
              max={GAIN_RANGE}
              step={0.1}
              value={pass.gain}
              aria-label={t.tune.slider}
              style={fill((pass.gain + GAIN_RANGE) / (2 * GAIN_RANGE))}
              onChange={(e) => app.setPassGain(e.target.valueAsNumber)}
            />
            <div className="ends" aria-hidden>
              <span>{t.tune.softer}</span>
              <span>{t.tune.harsher}</span>
            </div>
          </div>
          <PlayButton on={playing} onClick={() => (playing ? engine.stop() : app.playPass(pass))} />
        </div>
      )}
    </Screen>
  );
}

function Result({ app, to }: StepProps) {
  const t = useDict();
  const series = useMemo<Series[]>(
    () => [{ id: 'original', label: t.chart.tuned, bands: app.tuned ?? [], visible: true }],
    [app.tuned, t],
  );
  return (
    <Screen
      title={t.flow.result.title}
      lead={t.flow.result.lead(app.passes.length)}
      wide
      primary={{ label: t.next, onClick: () => to('voicing') }}
      secondary={[
        {
          label: t.flow.result.again,
          onClick: () => {
            app.startPass();
            to('tune');
          },
        },
      ]}
    >
      <div className="stage">
        <div className="card">
          <EqChart series={series} compact />
        </div>
      </div>
    </Screen>
  );
}

function VoicingStep({ app, to }: StepProps) {
  const t = useDict();
  const series = useMemo<Series[]>(
    () => [
      { id: 'base', label: t.chart.before, bands: app.base ?? [], visible: app.voicingChanged },
      { id: 'original', label: t.chart.voiced, bands: app.voiced, visible: true },
    ],
    [app.base, app.voiced, app.voicingChanged, t],
  );
  return (
    <Screen
      title={t.flow.voicing.title}
      lead={t.flow.voicing.lead}
      wide
      primary={{ label: t.next, onClick: () => to('slots') }}
      secondary={[{ label: t.voicing.reset, onClick: () => app.setVoicing({ warmth: 0, bass: 0, treble: 0, stage: 0 }) }]}
    >
      <div className="stage tight">
        <div className="card">
          <EqChart series={series} compact />
        </div>
        <div className="card">
          <VoicingSliders voicing={app.voicing} onVoicing={app.setVoicing} />
        </div>
      </div>
    </Screen>
  );
}

const activeCount = (bands: readonly Band[]) => bands.filter((b) => b.gain !== 0).length;

function Slots({ app, to }: StepProps) {
  const t = useDict();
  const { job, voiced, limited, options } = app;
  const [waiting, setWaiting] = useState(false);
  const key = bandsKey(voiced);
  const mine = job && job.key === key && job.options.mode === 'balanced' && job.options.limit && job.options.count === options.count ? job : null;

  // The fit runs in the worker. Move on once it is back; a failure stays on this step.
  useEffect(() => {
    if (!waiting || !mine || mine.status === 'running') return;
    setWaiting(false);
    if (mine.status === 'done') to('done');
  }, [mine, to, waiting]);

  const finish = () => {
    if (!limited) return to('done');
    if (app.fitted) return to('done');
    app.setOptions(app.flowOptions);
    app.run(voiced, app.flowOptions);
    setWaiting(true);
  };
  const busy = waiting || mine?.status === 'running';
  const failure = !busy && mine?.status === 'error' ? mine.failure : null;
  const setCount = (count: number) => app.setOptions({ ...options, count });

  const choice = (value: boolean, { title, sub }: { title: string; sub: string }, extra?: ReactNode) => (
    <div className={`choice${limited === value ? ' on' : ''}`}>
      <button
        type="button"
        className="choice-head"
        role="radio"
        aria-checked={limited === value}
        onClick={() => app.setLimited(value)}
      >
        <i className="radio" />
        <span>
          <b>{title}</b>
          <small>{sub}</small>
        </span>
      </button>
      {extra}
    </div>
  );

  return (
    <Screen
      title={t.flow.slots.title}
      lead={t.flow.slots.lead}
      primary={{ label: busy ? t.flow.slots.busy : t.flow.slots.go, onClick: finish, busy }}
    >
      <div className="stage tight">
        <div className="choices" role="radiogroup" aria-label={t.flow.slots.title}>
          {choice(
            true,
            t.flow.slots.limited,
            limited && (
              <div className="choice-extra">
                <span id="slots-bands">{t.compress.bands}</span>
                <div className="stepper" role="group" aria-labelledby="slots-bands">
                  <button
                    type="button"
                    aria-label={t.compress.fewer}
                    disabled={options.count <= 2 || busy}
                    onClick={() => setCount(options.count - 1)}
                  >
                    <Minus aria-hidden />
                  </button>
                  <output aria-live="polite">{options.count}</output>
                  <button
                    type="button"
                    aria-label={t.compress.more}
                    disabled={options.count >= 10 || busy}
                    onClick={() => setCount(options.count + 1)}
                  >
                    <Plus aria-hidden />
                  </button>
                </div>
              </div>
            ),
          )}
          {choice(false, t.flow.slots.unlimited)}
        </div>
        <p className="hint">{t.flow.slots.have(activeCount(voiced))}</p>
        {failure && (
          <div className="notice error" role="alert">
            <TriangleAlert aria-hidden />
            <span>{failure === 'timeout' ? t.compress.timeout : t.compress.failed}</span>
          </div>
        )}
      </div>
    </Screen>
  );
}

function Done({ app, to }: StepProps) {
  const t = useDict();
  const d = t.flow.done;
  const { voiced, limited, fitted } = app;
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle');

  const final = useMemo(() => {
    if (!limited || !fitted?.result) {
      const bands = voiced.filter((b) => b.gain !== 0).sort((a, b) => a.freq - b.freq);
      return { bands, kind: bands.length ? ('plain' as const) : ('flat' as const), rms: 0 };
    }
    const { bands, kind } = fitted.result;
    return { bands, kind: kind === 'unchanged' ? ('plain' as const) : kind, rms: fitError(voiced, bands).rms };
  }, [fitted, limited, voiced]);

  const series = useMemo<Series[]>(
    () =>
      final.kind === 'fitted'
        ? [
            { id: 'base', label: t.chart.original, bands: voiced, visible: true },
            { id: 'compressed', label: t.chart.compressed, bands: final.bands, visible: true },
          ]
        : [{ id: 'original', label: t.chart.tuned, bands: final.bands, visible: true }],
    [final, t, voiced],
  );

  useEffect(() => {
    if (copy !== 'copied') return;
    const timer = setTimeout(() => setCopy('idle'), 1600);
    return () => clearTimeout(timer);
  }, [copy]);

  const preamp = suggestedPreamp(final.bands);
  const text = formatApo(final.bands, preamp);
  const about =
    final.kind === 'fitted'
      ? // A band beyond ±6 dB is split, so the result can have as many bands as the input or more.
        final.bands.length < activeCount(voiced)
        ? d.fitted(activeCount(voiced), final.bands.length, final.rms.toFixed(1))
        : d.refitted(final.bands.length, final.rms.toFixed(1))
      : d.plain(final.bands.length);
  const lead = final.kind === 'flat' ? d.flat : t.sentences([about, d.lead]);
  const restart = () => {
    app.resetAll();
    to('prep');
  };
  const toTools = () => app.go({ view: 'tools', tool: 'compress' });

  return (
    <Screen
      title={d.title}
      lead={lead}
      wide
      primary={
        final.kind === 'flat'
          ? { label: t.back, onClick: () => app.go({ view: 'home' }) }
          : {
              label: copy === 'copied' ? t.export.copied : d.copy,
              done: copy === 'copied',
              onClick: async () => setCopy((await copyText(text)) ? 'copied' : 'failed'),
            }
      }
      secondary={[
        ...(final.kind === 'flat'
          ? []
          : [{ label: t.export.download, onClick: () => downloadText(`sweepeq-${final.bands.length}-bands.txt`, text) }]),
        { label: d.toTools, onClick: toTools },
        { label: d.restart, onClick: restart, quiet: true },
      ]}
    >
      {final.kind !== 'flat' && (
        <div className="stage tight">
          <div className="card">
            <EqChart series={series} compact />
          </div>
          {final.kind === 'fitted' && (
            <p className="legend">
              <span>
                <i className="key base" />
                {t.chart.original}
              </span>
              <span>
                <i className="key compressed" />
                {t.chart.compressed}
              </span>
            </p>
          )}
          <ParamsTable bands={final.bands} preamp={preamp} />
          {copy === 'failed' && (
            <p className="notice error" role="alert">
              {t.export.copyFailed}
            </p>
          )}
        </div>
      )}
    </Screen>
  );
}

function Import({ app, to }: StepProps) {
  const t = useDict();
  const d = t.flow.import;
  const { parsed, text } = app;
  const ready = parsed.issues.length === 0 && parsed.bands.length > 0;
  const note = parsed.issues.length
    ? d.issues(parsed.issues.length)
    : parsed.bands.length
      ? d.found(parsed.bands.length)
      : d.empty;
  return (
    <Screen
      title={d.title}
      lead={d.lead}
      primary={{
        label: t.next,
        disabled: !ready,
        onClick: () => {
          app.setSource('paste');
          to('voicing');
        },
      }}
    >
      <div className="stage tight">
        <textarea
          aria-label={d.label}
          aria-invalid={parsed.issues.length > 0}
          aria-describedby="import-note"
          value={text}
          rows={9}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          placeholder={'Preamp: -3.0 dB\nFilter 1: ON PK Fc 1000 Hz Gain -3.0 dB Q 1.00'}
          onChange={(e) => app.setText(e.target.value)}
        />
        <div className="import-meta">
          <span className={`hint${parsed.issues.length ? ' bad' : ''}`} id="import-note" aria-live="polite">
            {note}
          </span>
          <button type="button" className="text-btn" onClick={() => app.setText(EXAMPLE)}>
            {t.compress.example}
          </button>
        </div>
      </div>
    </Screen>
  );
}
