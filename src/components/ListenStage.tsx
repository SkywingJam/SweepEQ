import { FolderOpen, LoaderCircle, Music, Pause, Play, SkipBack, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { hear, isOver, versionOf, type BlindTest, type Slot } from '../lib/blindtest';
import { useDict, useMusic } from '../lib/context';
import type { AppState } from '../lib/state';
import { useProgram } from '../lib/useProgram';
import { VERSION_IDS, versionsOf, type VersionId, type Versions } from '../lib/versions';
import { BlindTestResult, BlindTestRun, BlindTestSetup } from './BlindTestPanel';
import { formatDb } from './EqChart';
import { Segmented } from './Segmented';
import { StageHeader } from './StageHeader';
import { PlaybackNotice, VolumeControl } from './VolumeControl';
import { Waveform } from './Waveform';

export function ListenStage({ app }: { app: AppState }) {
  const t = useDict();
  const music = useMusic();
  const { player, track, range, setSection, setWhole, loading, error, remove, playing, failed } = music;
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
  // The player has what was matched last, which can still be the song instead of the section.
  const ready = matched?.range.whole === range.whole;
  // Where the trials of a test start over, in seconds from the start of what is played.
  const cue = useRef(0);
  const heard = running ? versionOf(test, test.slot) : shown;

  useEffect(() => player.select(heard), [heard, player]);
  // The music never goes on in another tool.
  useEffect(() => () => player.pause(), [player]);
  // A sound counts as heard once its button is on while the music plays.
  useEffect(() => {
    if (playing && running) setTest(hear(test, test.slot));
  }, [playing, running, test]);

  const begin = (next: BlindTest, again: boolean) => {
    setFrozen(versions);
    if (!range.whole) cue.current = 0;
    // Another run in the same song starts where the last one did.
    else if (again) player.seek(cue.current);
    else cue.current = player.position() ?? 0;
    changeTest(next);
  };
  const changeTest = (next: BlindTest) => {
    setTest(next);
    if (isOver(next)) return player.pause();
    // Every trial starts over, so the change into it says nothing about the one before.
    player.select(versionOf(next, next.slot));
    if (playing) player.play(cue.current);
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
            <FileButton primary>{t.listen.choose}</FileButton>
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
            <strong>{track.name}</strong>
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

        {!running && (
          <div className="play-range">
            <Segmented
              label={t.listen.range}
              value={range.whole ? 'whole' : 'section'}
              options={[
                { value: 'whole', label: t.listen.whole },
                { value: 'section', label: t.listen.loop },
              ]}
              onChange={(value) => setWhole(value === 'whole')}
            />
          </div>
        )}
        <Waveform
          track={track}
          range={range}
          playingRange={matched?.range ?? range}
          ready={ready}
          onSection={running ? undefined : setSection}
          onSeek={(to) => {
            cue.current = to;
            player.seek(to);
          }}
        />

        <div className="transport">
          <div className="transport-group">
            <button
              type="button"
              className={`button${playing ? ' sounding' : ''}`}
              disabled={!ready && !playing}
              onClick={() => (playing ? player.pause() : player.play())}
            >
              {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
              {playing ? t.listen.pause : t.play}
            </button>
            <button
              type="button"
              className="button"
              disabled={!ready}
              onClick={() => {
                cue.current = 0;
                player.play(0);
              }}
            >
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
            {(app.tuned || app.parsed.bands.length > 0) && (
              <div className="version-source">
                <Segmented
                  label={t.listen.source}
                  showLabel
                  value={app.source}
                  options={[
                    { value: 'tuned', label: t.compress.fromTune },
                    { value: 'paste', label: t.compress.fromText },
                  ]}
                  onChange={app.setSource}
                />
              </div>
            )}
          </>
        )}
      </div>

      {!running && (
        <div className="test-panel">
          {test ? (
            <BlindTestResult
              test={test}
              ready={!measuring && test.pair.every((id) => available.includes(id))}
              onStart={(next) => begin(next, true)}
              onClose={() => setTest(null)}
            />
          ) : (
            <BlindTestSetup available={existing} ready={!measuring && !unmatched} onStart={(next) => begin(next, false)} />
          )}
        </div>
      )}
    </>
  );
}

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
