import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { AudioEngine } from '../audio/engine';
import { parseApo } from '../dsp/apo';
import { bandsKey, type Band } from '../dsp/bands';
import type { CompressOptions } from '../dsp/compress';
import { NEUTRAL, voicingBands, VOICING_IDS, type Voicing } from '../dsp/voicing';
import {
  addsSecondPeak,
  buildTargets,
  type AnnotationError,
  type Marker,
  type MarkerType,
  type Target,
  type TargetsResult,
} from './annotations';
import { averageBands, randomStart, shuffled } from './blind';
import {
  formatHash,
  IMPORT_PHASES,
  NEEDS_VOLUME,
  parseHash,
  type FlowStep,
  type Route,
} from './route';
import { clearSaved, EMPTY, loadSaved, storeSaved, type Saved, type Source } from './store';
import { useCompression, type Job } from './useCompression';

/** One blind pass over every target. Never stored: a reload starts the pass over. */
export interface Pass {
  order: number[];
  step: number;
  /** Gains by target. Targets that are still to come stay at 0 dB. */
  gains: number[];
  gain: number;
}

const newPass = (count: number): Pass => ({
  order: shuffled(count),
  step: 0,
  gains: Array<number>(count).fill(0),
  gain: randomStart(),
});

const NONE: Band[] = [];
/** Guided steps that tune the marks or show what the tuning gave. */
const TUNING_STEPS: readonly FlowStep[] = ['tuneIntro', 'tune', 'result'];
const targetsKey = (targets: readonly Target[]) => targets.map((t) => `${t.freq},${t.q}`).join(';');
const nextIdAfter = (markers: readonly Marker[]) => Math.max(0, ...markers.map((m) => m.id)) + 1;

/** All the state the home page, the guided flow and the tools share. */
export function useAppState(engine: AudioEngine) {
  const [initial] = useState(loadSaved);
  const [route, setRoute] = useState<Route>(() => parseHash(location.hash));
  const routeRef = useRef(route);

  const [markers, setMarkers] = useState(initial.markers);
  const nextId = useRef(nextIdAfter(initial.markers));
  const undoStack = useRef<Marker[][]>([]);
  const [sweepError, setSweepError] = useState<{ error: AnnotationError; index: number } | null>(null);
  const [targets, setTargets] = useState(initial.targets);
  const [passes, setPasses] = useState(initial.passes);
  const [pass, setPass] = useState<Pass | null>(null);

  const [voicing, setVoicing] = useState<Voicing>(initial.voicing);
  const [text, setText] = useState(initial.text);
  const [source, setSource] = useState<Source>(initial.source);
  const [options, setOptions] = useState<CompressOptions>(initial.options);
  const [limited, setLimited] = useState(initial.limited);
  const { job, run, reset: resetJob } = useCompression(
    initial.job ? { ...initial.job, status: 'done' } : null,
  );
  const [savedStep, setSavedStep] = useState<FlowStep | null>(initial.step);

  // Only for this visit: the volume is checked again on every new visit.
  const [volumeChecked, setVolumeChecked] = useState(false);
  const [resumeTo, setResumeTo] = useState<FlowStep | null>(null);
  const [played, setPlayed] = useState<ReadonlySet<FlowStep>>(new Set());

  const parsed = useMemo(() => parseApo(text), [text]);
  const tuned = useMemo(
    () => (targets.length && passes.length ? averageBands(targets, passes) : null),
    [passes, targets],
  );
  const base = source === 'tuned' ? (tuned ?? NONE) : parsed.issues.length ? null : parsed.bands;
  const extra = useMemo(() => voicingBands(voicing), [voicing]);
  const voiced = useMemo(() => [...(base ?? []), ...extra], [base, extra]);

  // The filters the marks stand for right now. The tuned ones follow them once a tuning screen opens.
  const built = useMemo(() => buildTargets(markers), [markers]);
  const inSync = built.ok && targetsKey(built.targets) === targetsKey(targets);

  // Keep progress and results in this browser.
  const saved = useMemo<Saved>(
    () => ({
      markers,
      targets,
      passes,
      voicing,
      text,
      source,
      options,
      limited,
      job: job?.status === 'done' && job.result ? { key: job.key, options: job.options, result: job.result } : null,
      step: savedStep,
    }),
    [job, limited, markers, options, passes, savedStep, source, targets, text, voicing],
  );
  useEffect(() => {
    // An empty state removes the entry, so nothing is left behind after clearing.
    if (isEmpty(saved)) clearSaved();
    else storeSaved(saved);
  }, [saved]);

  const go = useCallback(
    (next: Route, replace = false) => {
      engine.stop();
      routeRef.current = next;
      setRoute(next);
      const hash = formatHash(next);
      if (location.hash !== hash) {
        if (replace) history.replaceState(null, '', hash);
        else location.hash = hash;
      }
      window.scrollTo(0, 0);
    },
    [engine],
  );

  // The browser's back and forward buttons.
  useEffect(() => {
    const onHash = () => {
      const next = parseHash(location.hash);
      if (formatHash(next) === formatHash(routeRef.current)) return;
      engine.stop();
      routeRef.current = next;
      setRoute(next);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [engine]);

  /** True while the guided flow follows the path that starts from a pasted EQ. */
  const fromImport = (step: FlowStep | null) =>
    step === 'import' || (source === 'paste' && step !== null && IMPORT_PHASES[1]!.includes(step));

  /** Fits the band count of the flow, kept apart from the compress tool's own mode. */
  const flowOptions: CompressOptions = { count: options.count, mode: 'balanced', limit: true };
  const fitted: Job | null =
    job?.status === 'done' &&
    job.result &&
    job.options.mode === 'balanced' &&
    job.options.limit &&
    job.options.count === options.count &&
    job.key === bandsKey(voiced)
      ? job
      : null;

  /** Steps that need earlier results fall back to where those are made. */
  const resolve = (step: FlowStep): { step: FlowStep; resume: FlowStep | null } => {
    let to = step;
    if (source === 'paste' && IMPORT_PHASES[1]!.includes(to) && !(base ?? []).length) to = 'import';
    if (TUNING_STEPS.includes(to) && !(built.ok && built.targets.length)) to = 'mark';
    if (to === 'result' && !tuned) to = 'tuneIntro';
    if (to === 'done' && limited && !fitted) to = 'slots';
    // A new visit starts quiet again, so the volume is set before anything plays.
    if (NEEDS_VOLUME.includes(to) && !volumeChecked) return { step: 'volume', resume: to };
    return { step: to, resume: null };
  };
  const shown = route.view === 'flow' ? resolve(route.step) : null;

  useEffect(() => {
    if (route.view !== 'flow' || !shown) return;
    if (shown.step !== route.step) {
      if (shown.resume) setResumeTo(shown.resume);
      go({ view: 'flow', step: shown.step }, true);
      return;
    }
    setSavedStep(shown.step);
  });

  // Tuning screens work on the current marks, however they were reached: from the
  // home page, the browser history or a saved step. Changed marks start the test over.
  const tuning =
    (route.view === 'tools' && route.tool === 'tune') ||
    (route.view === 'flow' && shown !== null && TUNING_STEPS.includes(shown.step));
  useLayoutEffect(() => {
    if (!tuning || inSync) return;
    if (built.ok) {
      setTargets(built.targets);
      setPasses([]);
      setPass(null);
      setSweepError(null);
    } else {
      // An unfinished mark has to be fixed on the sweep first.
      setSweepError(built);
      go({ view: 'tools', tool: 'sweep' }, true);
    }
  });

  const wantsPass =
    inSync &&
    targets.length > 0 &&
    pass === null &&
    ((route.view === 'tools' && route.tool === 'tune' && !tuned) ||
      (route.view === 'flow' && shown?.step === 'tune'));
  useEffect(() => {
    if (wantsPass) setPass(newPass(targets.length));
  }, [targets.length, wantsPass]);

  const changeMarkers = (next: Marker[]) => {
    undoStack.current.push(markers);
    setMarkers(next);
    setSweepError(null);
  };

  /** Adds a mark unless it would put a second peak inside a region. */
  const addMarker = (type: MarkerType, freq: number): boolean => {
    if (addsSecondPeak(markers, type, freq)) return false;
    changeMarkers([...markers, { id: nextId.current++, type, freq }]);
    return true;
  };

  /** Nothing sticks out: no marks, no filters to tune and no listening result. */
  const dropMarkers = () => {
    changeMarkers([]);
    setTargets([]);
    setPasses([]);
    setPass(null);
  };

  const undo = () => {
    const previous = undoStack.current.pop();
    if (!previous) return;
    setMarkers(previous);
    setSweepError(null);
  };

  /** Turns the marks into filters to tune. A changed set of marks starts the listening test over. */
  const commitTargets = (): TargetsResult => {
    const built = buildTargets(markers);
    if (!built.ok) {
      setSweepError(built);
      return built;
    }
    setSweepError(null);
    if (targetsKey(built.targets) !== targetsKey(targets)) {
      setTargets(built.targets);
      setPasses([]);
      setPass(null);
    }
    return built;
  };

  const playPass = (current: Pass) => {
    const active = current.order[current.step]!;
    const bands = targets.map((target, i): Band => ({
      type: 'PK',
      ...target,
      gain: i === active ? current.gain : current.gains[i]!,
    }));
    engine.playNoise(bands, active);
  };

  const setPassGain = (gain: number) => {
    if (!pass) return;
    setPass({ ...pass, gain });
    engine.setActiveGain(gain);
  };

  /** Keeps the gain of this target and moves on. Noise that is playing keeps playing. */
  const advance = (): 'next' | 'done' => {
    if (!pass) return 'next';
    const gains = pass.gains.with(pass.order[pass.step]!, pass.gain);
    if (pass.step < pass.order.length - 1) {
      const next: Pass = { ...pass, gains, step: pass.step + 1, gain: randomStart() };
      setPass(next);
      if (engine.getState().mode === 'noise') playPass(next);
      return 'next';
    }
    engine.stop();
    setPasses([...passes, gains]);
    setPass(null);
    setSource('tuned');
    return 'done';
  };

  const startPass = () => setPass(newPass(targets.length));
  const dropPass = () => {
    engine.stop();
    setPass(null);
  };

  const markPlayed = useCallback((step: FlowStep) => {
    setPlayed((current) => (current.has(step) ? current : new Set(current).add(step)));
  }, []);

  /** Back to an empty state, as on a first visit. The volume check of this visit stays. */
  const resetAll = () => {
    engine.stop();
    resetJob();
    undoStack.current = [];
    nextId.current = 1;
    setMarkers(EMPTY.markers);
    setSweepError(null);
    setTargets(EMPTY.targets);
    setPasses(EMPTY.passes);
    setPass(null);
    setVoicing(NEUTRAL);
    setText(EMPTY.text);
    setSource(EMPTY.source);
    setOptions(EMPTY.options);
    setLimited(EMPTY.limited);
    setSavedStep(null);
    setResumeTo(null);
    setPlayed(new Set());
  };
  const clear = () => {
    resetAll();
    clearSaved();
  };

  const voicingChanged = VOICING_IDS.some((id) => voicing[id] !== 0);

  return {
    engine,
    route,
    go,
    shownStep: shown?.step ?? null,
    resumeTo,
    setResumeTo,
    volumeChecked,
    setVolumeChecked,
    played,
    markPlayed,
    savedStep,
    fromImport,
    markers,
    changeMarkers,
    addMarker,
    dropMarkers,
    undo,
    canUndo: undoStack.current.length > 0,
    sweepError,
    commitTargets,
    targets,
    passes,
    pass,
    startPass,
    dropPass,
    playPass,
    setPassGain,
    advance,
    tuned,
    voicing,
    setVoicing,
    voicingChanged,
    text,
    setText,
    parsed,
    source,
    setSource,
    base,
    extra,
    voiced,
    options,
    setOptions,
    flowOptions,
    limited,
    setLimited,
    job,
    run,
    fitted,
    resetAll,
    clear,
  };
}

export type AppState = ReturnType<typeof useAppState>;

function isEmpty(saved: Saved): boolean {
  return JSON.stringify(saved) === JSON.stringify(EMPTY);
}
