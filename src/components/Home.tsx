import { AudioWaveform, ChevronRight, Ear, Headphones, Minimize2, SlidersHorizontal } from 'lucide-react';
import { useDict } from '../lib/context';
import { TOOLS, type Tool } from '../lib/route';
import type { AppState } from '../lib/state';
import { Brand, Prefs } from './Bar';
import { Phrases } from './Phrases';

const ICONS: Record<Tool, typeof Ear> = {
  sweep: AudioWaveform,
  tune: Ear,
  voicing: SlidersHorizontal,
  compress: Minimize2,
  blind: Headphones,
};

export function Home({ app }: { app: AppState }) {
  const t = useDict();
  const { markers, tuned, parsed, voicingChanged, savedStep, fromImport, go } = app;

  // What this browser has kept from earlier visits, in a few words.
  const parts = [
    markers.length > 0 && t.home.marks(markers.length),
    tuned?.length && t.home.tuned(tuned.length),
    parsed.bands.length > 0 && t.home.text(parsed.bands.length),
    voicingChanged && t.home.voicing,
  ].filter((part): part is string => typeof part === 'string');

  const imported = fromImport(savedStep);
  const resumable = imported ? markers.length > 0 || tuned !== null : savedStep !== null;

  const start = () => {
    // The path from a pasted EQ has its own entry, so this button always leads into the listening test.
    if (!imported) return go({ view: 'flow', step: savedStep ?? 'prep' });
    app.setSource('tuned');
    go({ view: 'flow', step: tuned ? 'result' : markers.length ? 'mark' : 'prep' });
  };

  return (
    <div className="screen">
      <header className="bar">
        <Brand onHome={() => go({ view: 'home' })} />
        <Prefs />
      </header>
      <main className="home-main">
        <h1>{t.home.title}</h1>
        <p className="lead">
          <Phrases>{t.home.lead}</Phrases>
        </p>
        <div className="home-cta">
          <button type="button" className="btn primary cta" onClick={start}>
            {resumable ? t.home.resume : t.home.start}
          </button>
          <div className="home-links">
            <button type="button" className="text-btn" onClick={() => go({ view: 'flow', step: 'import' })}>
              {t.home.existing}
            </button>
            {(parts.length > 0 || savedStep !== null) && (
              <button type="button" className="text-btn quiet" onClick={app.clear}>
                {t.home.clear}
              </button>
            )}
          </div>
          {parts.length > 0 && (
            <p className="saved">
              <Phrases>{t.home.saved(parts)}</Phrases>
            </p>
          )}
        </div>
        <p className="label" id="tools-label">
          {t.home.tools}
        </p>
        <ul className="list" aria-labelledby="tools-label">
          {TOOLS.map((id) => {
            const Icon = ICONS[id];
            return (
              <li key={id}>
                <button type="button" className="list-item" onClick={() => go({ view: 'tools', tool: id })}>
                  <Icon aria-hidden className="lead-ic" />
                  <span>
                    <b>{t.tools[id].name}</b>
                    <small>{t.tools[id].desc}</small>
                  </span>
                  <ChevronRight aria-hidden className="tail-ic" />
                </button>
              </li>
            );
          })}
        </ul>
      </main>
      <p className="foot-note">
        <Phrases>{t.privacy}</Phrases>
      </p>
    </div>
  );
}
