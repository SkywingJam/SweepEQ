import { Ear, FolderOpen, LoaderCircle, Pause, RotateCcw, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { parseApo } from '../dsp/apo';
import { allOf, bandsKey } from '../dsp/bands';
import {
  answer,
  canAnswer,
  hear,
  isOver,
  memberOf,
  resultOf,
  ROUNDS,
  startTest,
  stopTest,
  type BlindTest,
  type Slot,
} from '../lib/blindtest';
import { useDict, useMusic } from '../lib/context';
import type { Choice } from '../lib/useMusic';
import type { LoadedTrack } from '../lib/useTrack';
import type { EqId } from '../lib/versions';
import { EqSelect } from './EqSelect';
import { FileButton } from './FileButton';
import { StageHeader } from './StageHeader';
import { PlaybackNotice } from './VolumeControl';
import { Waveform } from './Waveform';

const LETTER: Record<Slot, string> = { a: 'A', b: 'B' };
const SLOTS: readonly Slot[] = ['a', 'b'];

/** Which of two EQs you prefer, without their names. */
export function BlindStage() {
  const t = useDict();
  const { track, loading, error, shown, player, range, eqs, testing, setTesting, playing } = useMusic();
  const [test, setTest] = useState<BlindTest | null>(null);
  const [names, setNames] = useState<[EqId, EqId]>(['original', 'original']);
  // Where every round starts over, in seconds from the start of what is played, and in which song.
  const cue = useRef<{ track: LoadedTrack | null; at: number }>({ track: null, at: 0 });
  const running = test !== null && !isOver(test);
  const runningNow = useRef(running);
  runningNow.current = running;

  // A sound counts as heard once its button is on while the music plays.
  useEffect(() => {
    if (playing && running) setTest(hear(test, test.slot));
  }, [playing, running, test]);
  // Leaving the page drops the test, and its music with it.
  useEffect(
    () => () => {
      if (runningNow.current) player.pause();
      setTesting(null);
    },
    [player, setTesting],
  );

  const play = (next: BlindTest, slot: Slot) => player.select(memberOf(next, slot) === 0 ? 'a' : 'b');
  const change = (next: BlindTest) => {
    // Stopped before the first answer: there is nothing to report.
    setTest(isOver(next) && !next.answers.length ? null : next);
    if (isOver(next)) {
      player.pause();
      return setTesting(null);
    }
    // Every round starts over, so the change into it says nothing about the one before.
    // Also after a pause: the music would go on from there.
    play(next, next.slot);
    player.seek(cue.current.at);
  };
  const begin = () => {
    const [first, second] = eqs;
    if (!first || !second) return;
    setTesting([first, second]);
    setNames([first.id, second.id]);
    if (!range.whole) cue.current = { track, at: 0 };
    // Another run in the same song starts where the last one did, a run in another song where that one is.
    else if (!test || cue.current.track !== track) cue.current = { track, at: player.position() ?? 0 };
    change(startTest());
  };
  const pick = (slot: Slot) => {
    if (!test) return;
    setTest({ ...test, slot });
    play(test, slot);
    if (!playing) player.play();
  };

  useKeys((key) => {
    const slot = key.toLowerCase();
    if (running && (slot === 'a' || slot === 'b')) pick(slot);
  });

  return (
    <>
      <StageHeader title={t.blind.title} intro={t.blind.intro} />
      {!track ? (
        <div className="panel blank">
          {loading ? (
            <p role="status" className="busy">
              <LoaderCircle aria-hidden className="spin" />
              {t.music.reading}
            </p>
          ) : (
            <FileButton className="button primary">
              <FolderOpen aria-hidden />
              {t.music.choose}
            </FileButton>
          )}
          <p className="hint">{t.music.local}</p>
          {error && !shown && (
            <p className="notice error" role="alert">
              <TriangleAlert aria-hidden />
              {t.music.errors[error]}
            </p>
          )}
        </div>
      ) : running && testing ? (
        <Run test={test} onTest={change} onSlot={pick} onCue={(to) => (cue.current = { track, at: to })} />
      ) : test ? (
        <Result test={test} names={names} onAgain={begin} onClose={() => setTest(null)} />
      ) : (
        <Setup onStart={begin} />
      )}
    </>
  );
}

function Setup({ onStart }: { onStart: () => void }) {
  const t = useDict();
  const { blind, setBlind, eqs, measuring, ready, failed } = useMusic();
  const [first, second] = eqs;
  const same = first && second && bandsKey(allOf(first)) === bandsKey(allOf(second));

  const about = (i: number, choice: Choice) => {
    const eq = eqs[i];
    if (!eq) return t.blind.missing;
    if (eq.id === 'original') return '';
    const bands = t.blind.found(allOf(eq).length);
    return choice === 'latest' ? `${t.music.eqs[eq.id]} · ${bands}` : bands;
  };
  const put = <T,>(pair: [T, T], i: number, value: T): [T, T] => (i === 0 ? [value, pair[1]] : [pair[0], value]);
  return (
    <div className="panel blind-setup">
      <div className="blind-pair">
        {[0, 1].map((i) => {
          const choice: Choice = blind.ids[i]!;
          const text = blind.texts[i]!;
          const label = i === 0 ? t.blind.first : t.blind.second;
          const { bands, issues } = parseApo(text);
          return (
            <div key={i}>
              <p className="label" aria-hidden>
                {label}
              </p>
              <EqSelect label={label} paste value={choice} onChange={(id) => setBlind({ ...blind, ids: put(blind.ids, i, id) })} />
              {choice === 'paste' ? (
                <>
                  <textarea
                    aria-label={`${label}: ${t.blind.text}`}
                    aria-invalid={issues.length > 0}
                    value={text}
                    rows={6}
                    spellCheck={false}
                    autoCapitalize="off"
                    autoCorrect="off"
                    autoComplete="off"
                    placeholder={'Preamp: -3.0 dB\nFilter 1: ON PK Fc 1000 Hz Gain -3.0 dB Q 1.00'}
                    onChange={(e) => setBlind({ ...blind, texts: put(blind.texts, i, e.target.value) })}
                  />
                  <p className={`hint${issues.length ? ' bad' : ''}`}>
                    {issues.length ? t.blind.issues(issues.length) : t.blind.found(bands.length)}
                  </p>
                </>
              ) : (
                <p className="hint">{about(i, choice)}</p>
              )}
            </div>
          );
        })}
      </div>
      <div className="actions">
        <button
          type="button"
          className="button primary"
          disabled={!first || !second || same || measuring || !ready || failed}
          onClick={onStart}
        >
          <Ear aria-hidden />
          {t.blind.start(ROUNDS)}
        </button>
        {same && <p className="hint">{t.blind.same}</p>}
      </div>
    </div>
  );
}

interface RunProps {
  test: BlindTest;
  onTest: (test: BlindTest) => void;
  onSlot: (slot: Slot) => void;
  /** Moves the place where the rounds start over. */
  onCue: (to: number) => void;
}

/** One round. Nothing in here may depend on what the buttons really play. */
function Run({ test, onTest, onSlot, onCue }: RunProps) {
  const t = useDict();
  const { player, track, range, playingRange, ready, playing, silent } = useMusic();
  const { answers, order } = test;
  const answerable = canAnswer(test);
  return (
    <div className="panel test-run">
      <div className="progress">
        <p>
          <strong aria-live="polite">{t.blind.round(answers.length + 1, order.length)}</strong>
        </p>
        <div className="progress-bar" aria-hidden>
          <i style={{ width: `${(answers.length / order.length) * 100}%` }} />
        </div>
      </div>
      <div className="slots">
        {SLOTS.map((slot) => (
          <button
            key={slot}
            type="button"
            className="slot"
            aria-label={t.blind.play(LETTER[slot])}
            aria-pressed={test.slot === slot}
            aria-keyshortcuts={LETTER[slot]}
            onClick={() => onSlot(slot)}
          >
            <b>{LETTER[slot]}</b>
          </button>
        ))}
      </div>
      <p className="test-ask">{t.blind.ask}</p>
      <div className="transport even">
        {SLOTS.map((slot) => (
          <button
            key={slot}
            type="button"
            className="button big"
            disabled={!answerable}
            onClick={() => onTest(answer(test, slot))}
          >
            {t.blind.prefer(LETTER[slot])}
          </button>
        ))}
      </div>
      <div className="test-foot">
        <button type="button" className="button quiet" disabled={!answerable} onClick={() => onTest(answer(test, null))}>
          {t.blind.none}
        </button>
        <button type="button" className="button quiet" disabled={!playing} onClick={() => player.pause()}>
          <Pause aria-hidden />
          {t.music.pause}
        </button>
        <button type="button" className="button quiet" onClick={() => onTest(stopTest(test))}>
          {t.blind.stop}
        </button>
      </div>
      <p className={`hint${answerable ? ' invisible' : ''}`}>{t.blind.both}</p>
      <Waveform
        track={track!}
        range={range}
        playingRange={playingRange}
        ready={ready}
        onSeek={(to) => {
          onCue(to);
          player.seek(to);
        }}
      />
      <PlaybackNotice failed={silent} sounding={playing} />
    </div>
  );
}

interface ResultProps {
  test: BlindTest;
  names: [EqId, EqId];
  onAgain: () => void;
  onClose: () => void;
}

function Result({ test, names, onAgain, onClose }: ResultProps) {
  const t = useDict();
  const { ready, measuring, eqs } = useMusic();
  const { done, votes, ties, winner } = resultOf(test);
  // Two pasted EQs have the same name, so they are told apart by their side in the setup.
  const name = (i: 0 | 1) => (names[0] === names[1] ? t.blind.which(t.music.eqs[names[i]], i) : t.music.eqs[names[i]]);
  return (
    <div className="panel test-result">
      <p className="test-score" role="status">
        {winner !== null
          ? t.blind.clear(name(winner), votes[winner], done)
          : done < test.order.length
            ? t.blind.stopped(done)
            : t.blind.unclear}
      </p>
      <dl className="stats">
        {([0, 1] as const).map((i) => (
          <div key={i}>
            <dt>{name(i)}</dt>
            <dd>{votes[i]}</dd>
          </div>
        ))}
        <div>
          <dt>{t.blind.ties}</dt>
          <dd>{ties}</dd>
        </div>
      </dl>
      <div className="actions">
        <button type="button" className="button primary" disabled={!ready || measuring || !eqs[0] || !eqs[1]} onClick={onAgain}>
          <RotateCcw aria-hidden />
          {t.blind.again}
        </button>
        <button type="button" className="button" onClick={onClose}>
          {t.blind.change}
        </button>
      </div>
    </div>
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
