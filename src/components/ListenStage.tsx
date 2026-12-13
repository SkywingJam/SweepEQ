import { FolderOpen, LoaderCircle, Minimize2, Music, Pause, Play, SkipBack, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { bandsKey } from '../dsp/bands';
import { hear, isOver, versionOf, type BlindTest, type Slot } from '../lib/blindtest';
import { useDict, useMusic } from '../lib/context';
import type { Tool } from '../lib/route';
import type { AppState } from '../lib/state';
import { useProgram } from '../lib/useProgram';
import { VERSION_IDS, versionsOf, type VersionId, type Versions } from '../lib/versions';
import { BlindTestResult, BlindTestRun, BlindTestSetup } from './BlindTestPanel';
import { formatDb } from './EqChart';
import { Segmented } from './Segmented';
import { StageHeader } from './StageHeader';
import { PlaybackNotice, VolumeControl } from './VolumeControl';
import { Waveform } from './Waveform';

interface Props {
  app: AppState;
  onTool: (tool: Tool) => void;
}

export function ListenStage({ app, onTool }: Props) {
  const t = useDict();
  const music = useMusic();
  const { player, track, section, setSection, loading, error, openDemo, remove, playing, failed } = music;
  const [selected, setSelected] = useState<VersionId>('original');
  const [test, setTest] = useState<BlindTest | null>(null);
  // A running test keeps the versions it began with.
  const [frozen, setFrozen] = useState<Versions | null>(null);

  const running = test !== null && !isOver(test);
  const versions = (running && frozen) || versionsOf(app);
  const { matched, measuring, failed: unmatched, retry } = useProgram(music, versions);
  const existing = VERSION_IDS.filter((id) => versions[id]);
  // Only a measured version can be played.
  const available = existing.filter((id) => matched?.gains[id] !== undefined);
  const shown = available.includes(selected) ? selected : 'original';
  const heard = running ? versionOf(test, test.slot) : shown;

  useEffect(() => player.select(heard), [heard, player]);
  // The music never goes on in another tool.
  useEffect(() => () => player.pause(), [player]);
  // A sound counts as heard once its button is on while the music plays.
  useEffect(() => {
    if (playing && running) setTest(hear(test, test.slot));
  }, [playing, running, test]);

  const begin = (next: BlindTest) => {
    setFrozen(versions);
    changeTest(next);
  };
  const changeTest = (next: BlindTest) => {
    setTest(next);
    if (isOver(next)) return player.pause();
    // Every trial starts over, so the change into it says nothing about the one before.
    player.select(versionOf(next, next.slot));
    if (playing) player.play(0);
  };
  const pickSlot = (slot: Slot) => {
    if (!test) return;
    setTest({ ...test, slot });
    player.select(versionOf(test, slot));
    if (!playing) player.play();
  };

  useKeys((key) => {
    if (running) {
      const slot = key.toLowerCase();
      if (slot === 'a' || slot === 'b' || (slot === 'x' && test.kind === 'abx')) pickSlot(slot);
    } else {
      const id = VERSION_IDS[Number(key) - 1];
      if (id && available.includes(id)) setSelected(id);
    }
  });

  const errorNotice = error && (
    <p className="notice error" role="alert">
      <TriangleAlert aria-hidden />
      {t.listen.errors[error]}
    </p>
  );

  if (!track) {
    return (
      <>
        <StageHeader title={t.listen.title} intro={t.listen.intro} />
        <div className="panel blank">
          {loading ? (
            <p role="status" className="busy">
              <LoaderCircle aria-hidden className="spin" />
              {t.listen.reading}
            </p>
          ) : (
            <>
              <FileButton primary>{t.listen.choose}</FileButton>
              <button type="button" className="text-btn" onClick={openDemo}>
                {t.listen.demo}
              </button>
            </>
          )}
          <p className="hint">{t.listen.local}</p>
          {errorNotice}
        </div>
      </>
    );
  }

  const { gains, levels } = matched ?? {};
  return (
    <>
      <StageHeader title={t.listen.title} intro={t.listen.intro} />
      <div className="panel">
        <div className="scope-top">
          <div className="track-name">
            <Music aria-hidden />
            <strong>{track.name ?? t.listen.demoName}</strong>
            {!running && (
              <span>
                <FileButton>{t.listen.replace}</FileButton>
                <button type="button" className="text-btn quiet" onClick={remove}>
                  {t.listen.remove}
                </button>
              </span>
            )}
          </div>
          <VolumeControl />
        </div>
        {errorNotice}

        <Waveform
          track={track}
          section={section}
          playingFrom={(matched ?? { section }).section.from}
          onSection={running ? undefined : setSection}
        />

        <div className="transport">
          <div className="transport-group">
            <button
              type="button"
              className={`button${playing ? ' sounding' : ''}`}
              disabled={!matched}
              onClick={() => (playing ? player.pause() : player.play())}
            >
              {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
              {playing ? t.listen.pause : t.play}
            </button>
            <button type="button" className="button" disabled={!matched} onClick={() => player.play(0)}>
              <SkipBack aria-hidden />
              {t.listen.restart}
            </button>
          </div>
          <p className="hint match" role="status">
            {unmatched ? (
              <>
                {t.listen.measureFailed}{' '}
                <button type="button" className="link" onClick={retry}>
                  {t.compress.retry}
                </button>
              </>
            ) : loading ? (
              t.listen.reading
            ) : measuring || !levels ? (
              t.listen.measuring
            ) : levels.target === null ? (
              t.listen.tooQuiet
            ) : (
              t.listen.matched(formatDb(levels.target), formatDb(levels.peak))
            )}
          </p>
        </div>
        <PlaybackNotice failed={failed} sounding={playing} />

        {running ? (
          <BlindTestRun test={test} onTest={changeTest} onSlot={pickSlot} />
        ) : (
          <>
            <fieldset className="versions">
              <legend className="sr-only">{t.listen.version}</legend>
              {VERSION_IDS.map((id, i) => {
                const usable = available.includes(id);
                return (
                  <label key={id} className={usable ? undefined : 'off'}>
                    <input
                      type="radio"
                      name="listen-version"
                      checked={shown === id}
                      disabled={!usable}
                      aria-keyshortcuts={String(i + 1)}
                      onChange={() => setSelected(id)}
                    />
                    <span>
                      <b>
                        {t.listen.versions[id]}
                        <kbd aria-hidden>{i + 1}</kbd>
                      </b>
                      <small>
                        {usable
                          ? `${id === 'original' ? '' : `${t.listen.bands(versions[id]!.length)} · `}${formatDb(gains![id]!)} dB`
                          : '–'}
                      </small>
                    </span>
                  </label>
                );
              })}
            </fieldset>
            <Missing app={app} versions={versions} onTool={onTool} />
            <details className="limits">
              <summary>{t.listen.how}</summary>
              <ul>
                {t.listen.limits.map((limit) => (
                  <li key={limit}>{limit}</li>
                ))}
              </ul>
            </details>
          </>
        )}
      </div>

      {!running && (
        <div className="test-panel">
          {test ? (
            <BlindTestResult
              test={test}
              ready={!measuring && test.pair.every((id) => available.includes(id))}
              onStart={begin}
              onClose={() => setTest(null)}
            />
          ) : (
            <BlindTestSetup available={existing} ready={!measuring && !unmatched} onStart={begin} />
          )}
        </div>
      )}
    </>
  );
}

/** Says why a version is missing and leads to where it is made. */
function Missing({ app, versions, onTool }: { app: AppState; versions: Versions } & Pick<Props, 'onTool'>) {
  const t = useDict();
  const { base, tuned, parsed, source, voiced, job, options } = app;
  const m = t.listen.missing;
  const running = job?.status === 'running' && job.key === bandsKey(voiced);
  const finished = job?.status === 'done' && job.key === bandsKey(voiced);
  const toPaste = () => {
    app.setSource('paste');
    onTool('compress');
  };
  return (
    <div className="missing">
      {(tuned || parsed.bands.length > 0) && (
        <Segmented
          label={t.listen.source}
          showLabel
          value={source}
          options={[
            { value: 'tuned', label: t.compress.fromTune },
            { value: 'paste', label: t.compress.fromText },
          ]}
          onChange={app.setSource}
        />
      )}
      <ul>
        {base === null ? (
          <li>
            {m.blocked}
            <Go onClick={toPaste}>{t.compress.editVoicing}</Go>
          </li>
        ) : (
          <>
            {!versions.corrected && (
              <li>
                {m.corrected}
                <Go onClick={() => onTool('sweep')}>{m.sweep}</Go>
                <Go onClick={toPaste}>{m.paste}</Go>
              </li>
            )}
            {!versions.voiced && (
              <li>
                {m.voiced}
                <Go onClick={() => onTool('voicing')}>{m.voicing}</Go>
              </li>
            )}
            {!versions.compressed &&
              voiced.length > 0 &&
              (running ? (
                <li>{t.compress.running}</li>
              ) : finished ? (
                <li>{job.result?.kind === 'flat' ? t.compress.flat : t.compress.unchanged}</li>
              ) : (
                <li>
                  {job?.status === 'error' ? t.compress.failed : m.compressed}
                  <Go onClick={() => app.run(voiced, options)}>
                    <Minimize2 aria-hidden />
                    {t.compress.run(options.count)}
                  </Go>
                </li>
              ))}
          </>
        )}
      </ul>
    </div>
  );
}

const Go = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => (
  <button type="button" className="link" onClick={onClick}>
    {children}
  </button>
);

/** Opens the system's file picker. The same file can be chosen twice in a row. */
function FileButton({ primary, children }: { primary?: boolean; children: ReactNode }) {
  const { open } = useMusic();
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        className={primary ? 'button primary' : 'text-btn'}
        onClick={() => input.current?.click()}
      >
        {primary && <FolderOpen aria-hidden />}
        {children}
      </button>
      <input
        ref={input}
        type="file"
        accept="audio/*,.mp3,.m4a,.aac,.wav,.flac,.ogg,.opus"
        hidden
        data-testid="music-file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) open(file);
        }}
      />
    </>
  );
}

const TYPING = 'textarea, select, input:not([type="radio"], [type="range"])';

/** Single-key shortcuts for the whole window, except while typing. */
function useKeys(onKey: (key: string) => void) {
  const latest = useRef(onKey);
  latest.current = onKey;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      if (event.target instanceof Element && event.target.closest(TYPING)) return;
      latest.current(event.key);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
