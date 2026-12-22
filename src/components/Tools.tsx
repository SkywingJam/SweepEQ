import { useDict } from '../lib/context';
import { TOOL_STEP, TOOLS, type Tool } from '../lib/route';
import type { AppState } from '../lib/state';
import { Brand, Prefs } from './Bar';
import { BlindStage } from './BlindStage';
import { CompressStage } from './CompressStage';
import { Phrases } from './Phrases';
import { SweepStage } from './SweepStage';
import { Thumb } from './Thumb';
import { TuneStage } from './TuneStage';
import { VoicingStage } from './VoicingStage';

const NONE: never[] = [];

/** The tools, each on its own page, sharing their data with the guided flow. */
export function Tools({ app, tool }: { app: AppState; tool: Tool }) {
  const t = useDict();
  const { go, engine } = app;
  const show = (next: Tool) => go({ view: 'tools', tool: next });

  const open = (next: Tool) => {
    if (next === tool) return;
    if (next !== 'tune') return show(next);
    // The marks become filters on the way in. An unfinished mark keeps you on the sweep.
    if (!app.commitTargets().ok) return show('sweep');
    show('tune');
  };

  const step = TOOL_STEP[tool];
  const guide = () => {
    if (!step) return;
    go({ view: 'flow', step: step === 'tuneIntro' && !app.markers.length ? 'listen' : step });
  };

  const leaveTune = (next: Tool) => {
    app.setSource('tuned');
    if (next === 'compress' && app.tuned) app.run([...app.tuned, ...app.extra], app.options);
    show(next);
  };

  return (
    <div className="screen tools">
      <header className="bar tools-bar">
        <Brand onHome={() => go({ view: 'home' })} />
        <nav className="seg" aria-label={t.tools.label}>
          <Thumb />
          {TOOLS.map((id) => (
            <button
              key={id}
              type="button"
              aria-current={id === tool ? 'page' : undefined}
              onClick={() => open(id)}
            >
              {t.tools[id].name}
            </button>
          ))}
        </nav>
        <Prefs>
          {step && (
            <button type="button" className="text-btn" onClick={guide}>
              {t.guide}
            </button>
          )}
        </Prefs>
      </header>

      <main key={tool} className="tool-main">
        {tool === 'sweep' && (
          <SweepStage
            markers={app.markers}
            onAdd={app.addMarker}
            onMarkers={app.changeMarkers}
            onUndo={app.undo}
            canUndo={app.canUndo}
            error={app.sweepError}
            onNext={() => open('tune')}
            onSkip={() => {
              app.setSource('paste');
              show('compress');
            }}
          />
        )}
        {tool === 'tune' && (
          <TuneStage
            targets={app.targets}
            pass={app.pass}
            passes={app.passes}
            result={app.tuned}
            bandCount={app.options.count}
            onGain={app.setPassGain}
            onPlay={app.playPass}
            onAdvance={() => void app.advance()}
            onAgain={app.startPass}
            onShowResult={app.dropPass}
            onVoicing={() => leaveTune('voicing')}
            onCompress={() => leaveTune('compress')}
            onSweep={() => show('sweep')}
          />
        )}
        {tool === 'voicing' && (
          <VoicingStage
            source={app.source}
            base={app.base}
            voiced={app.voiced}
            voicing={app.voicing}
            onVoicing={app.setVoicing}
            bandCount={app.options.count}
            onCompress={(start) => {
              if (start) app.run(app.voiced, app.options);
              show('compress');
            }}
          />
        )}
        {tool === 'compress' && (
          <CompressStage
            tuned={app.tuned}
            source={app.source}
            onSource={app.setSource}
            text={app.text}
            onText={app.setText}
            parsed={app.parsed}
            voicing={app.voicing}
            onEditVoicing={() => {
              engine.stop();
              show('voicing');
            }}
            bands={app.base ? app.voiced : NONE}
            options={app.options}
            onOptions={app.setOptions}
            job={app.job}
            onRun={app.run}
          />
        )}
        {tool === 'blind' && <BlindStage />}
      </main>

      <footer className="tool-foot">
        <Phrases>{t.privacy}</Phrases>
      </footer>
    </div>
  );
}
