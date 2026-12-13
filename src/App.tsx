import { AudioLines, Moon, Sun } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AudioEngine, DEFAULT_VOLUME } from './audio/engine';
import { CompressStage, type Source } from './components/CompressStage';
import { GuideDialog } from './components/GuideDialog';
import { SweepStage } from './components/SweepStage';
import { TuneStage } from './components/TuneStage';
import { VoicingStage } from './components/VoicingStage';
import { parseApo } from './dsp/apo';
import type { Band } from './dsp/bands';
import { DEFAULT_OPTIONS } from './dsp/compress';
import { NEUTRAL, voicingBands } from './dsp/voicing';
import { buildTargets, type AnnotationError, type Marker, type Target } from './lib/annotations';
import { AudioControlsContext, DictContext } from './lib/context';
import { DICTS } from './lib/i18n';
import { initialLang, initialTheme, readPref, writePref, type Lang, type Theme } from './lib/prefs';
import { useCompression } from './lib/useCompression';

const STAGES = ['sweep', 'tune', 'voicing', 'compress'] as const;
type Stage = (typeof STAGES)[number];
type Guide = 'sweep' | 'tune';

const NONE: Band[] = [];

const targetsKey = (targets: readonly Target[]) => targets.map((t) => `${t.freq},${t.q}`).join(';');

export function App({ createEngine = () => new AudioEngine() }: { createEngine?: () => AudioEngine }) {
  const [engine] = useState(createEngine);
  const [volume, setVolumeState] = useState(DEFAULT_VOLUME);
  const [lang, setLang] = useState<Lang>(initialLang);
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [stage, setStage] = useState<Stage>('sweep');
  const [guide, setGuide] = useState<Guide | null>(() => (readPref('guide-sweep') ? null : 'sweep'));

  const [markers, setMarkers] = useState<Marker[]>([]);
  const [sweepError, setSweepError] = useState<{ error: AnnotationError; index: number } | null>(null);
  const [targets, setTargets] = useState<Target[]>([]);
  const [tuned, setTuned] = useState<Band[] | null>(null);

  const [source, setSource] = useState<Source>('paste');
  const [text, setText] = useState('');
  const [options, setOptions] = useState(DEFAULT_OPTIONS);
  const { job, run } = useCompression();
  const [voicing, setVoicing] = useState(NEUTRAL);

  const parsed = useMemo(() => parseApo(text), [text]);
  const base = source === 'tuned' ? (tuned ?? NONE) : parsed.issues.length ? null : parsed.bands;
  const extra = useMemo(() => voicingBands(voicing), [voicing]);
  const voiced = useMemo(() => [...(base ?? []), ...extra], [base, extra]);

  const t = DICTS[lang];

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    document.title = t.title;
  }, [lang, t]);

  // Never keep sounding in the background.
  useEffect(() => {
    const stop = () => engine.stop();
    const onVisibility = () => {
      if (document.hidden) stop();
    };
    window.addEventListener('blur', stop);
    window.addEventListener('pagehide', stop);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', stop);
      window.removeEventListener('pagehide', stop);
      document.removeEventListener('visibilitychange', onVisibility);
      stop();
    };
  }, [engine]);

  const setVolume = useCallback(
    (next: number) => {
      engine.setVolume(next);
      setVolumeState(next);
    },
    [engine],
  );
  const audio = useMemo(() => ({ engine, volume, setVolume }), [engine, volume, setVolume]);

  const show = (next: Stage) => {
    engine.stop();
    setStage(next);
    window.scrollTo(0, 0);
  };

  const openGuide = (next: Guide) => {
    engine.stop();
    setGuide(next);
  };

  const goTo = (next: Stage) => {
    if (next === stage) return;
    if (next !== 'tune') return show(next);
    const built = buildTargets(markers);
    if (!built.ok) {
      setSweepError(built);
      return show('sweep');
    }
    setSweepError(null);
    if (targetsKey(built.targets) !== targetsKey(targets)) {
      setTargets(built.targets);
      setTuned(null);
    }
    show('tune');
    if (built.targets.length && !readPref('guide-tune')) setGuide('tune');
  };

  const changeMarkers = (next: Marker[]) => {
    setMarkers(next);
    setSweepError(null);
  };

  const leaveTune = (next: Stage) => {
    setSource('tuned');
    if (next === 'compress' && tuned) run([...tuned, ...extra], options);
    show(next);
  };

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    writePref('theme', next);
    setTheme(next);
  };
  const toggleLang = () => {
    const next = lang === 'en' ? 'zh' : 'en';
    writePref('lang', next);
    setLang(next);
  };

  return (
    <DictContext value={t}>
      <AudioControlsContext value={audio}>
        <div className="app" inert={guide !== null}>
          <header className="topbar">
            <div className="brand">
              <AudioLines aria-hidden className="brand-mark" />
              <span className="brand-name">SweepEQ</span>
              <span className="brand-tag">{t.tagline}</span>
            </div>
            <nav className="steps" aria-label={t.steps.label}>
              {STAGES.map((id, i) => (
                <button
                  key={id}
                  type="button"
                  aria-current={stage === id ? 'step' : undefined}
                  onClick={() => goTo(id)}
                >
                  <span className="step-number">{i + 1}</span>
                  {t.steps[id]}
                </button>
              ))}
            </nav>
            <div className="prefs">
              <button
                type="button"
                className="icon-button lang"
                aria-label={t.otherLang.aria}
                onClick={toggleLang}
              >
                {t.otherLang.label}
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label={theme === 'dark' ? t.theme.toLight : t.theme.toDark}
                onClick={toggleTheme}
              >
                {theme === 'dark' ? <Sun aria-hidden /> : <Moon aria-hidden />}
              </button>
            </div>
          </header>

          <main>
            <section hidden={stage !== 'sweep'}>
              <SweepStage
                active={stage === 'sweep' && guide === null}
                markers={markers}
                onMarkers={changeMarkers}
                error={sweepError}
                onNext={() => goTo('tune')}
                onSkip={() => {
                  setSource('paste');
                  show('compress');
                }}
                onHelp={() => openGuide('sweep')}
              />
            </section>
            <section hidden={stage !== 'tune'}>
              <TuneStage
                key={targetsKey(targets)}
                targets={targets}
                bandCount={options.count}
                onResult={(bands) => {
                  setTuned(bands);
                  setSource('tuned');
                }}
                onVoicing={() => leaveTune('voicing')}
                onCompress={() => leaveTune('compress')}
                onSweep={() => show('sweep')}
                onHelp={() => openGuide('tune')}
              />
            </section>
            <section hidden={stage !== 'voicing'}>
              <VoicingStage
                source={source}
                base={base}
                voiced={voiced}
                voicing={voicing}
                onVoicing={setVoicing}
                bandCount={options.count}
                onCompress={(start) => {
                  if (start) run(voiced, options);
                  show('compress');
                }}
              />
            </section>
            <section hidden={stage !== 'compress'}>
              <CompressStage
                tuned={tuned}
                source={source}
                onSource={setSource}
                text={text}
                onText={setText}
                parsed={parsed}
                voicing={voicing}
                onEditVoicing={() => show('voicing')}
                bands={base ? voiced : NONE}
                options={options}
                onOptions={setOptions}
                job={job}
                onRun={run}
              />
            </section>
          </main>

          <footer>{t.privacy}</footer>
        </div>
        {guide && (
          <GuideDialog
            {...t[guide].guide}
            onClose={() => {
              writePref(`guide-${guide}`, 'seen');
              setGuide(null);
            }}
          />
        )}
      </AudioControlsContext>
    </DictContext>
  );
}
