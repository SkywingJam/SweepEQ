import { Check, Ear, RotateCcw, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import {
  answer,
  canAnswer,
  formatSeed,
  needed,
  newSeed,
  parseSeed,
  resultOf,
  startTest,
  stopTest,
  TRIAL_COUNTS,
  type BlindTest,
  type Slot,
  type TestKind,
} from '../lib/blindtest';
import { useDict } from '../lib/context';
import type { VersionId } from '../lib/versions';
import { Segmented } from './Segmented';

const LETTER: Record<Slot, string> = { a: 'A', b: 'B', x: 'X' };
const percent = (chance: number): string =>
  chance < 0.001 ? '< 0.1%' : `${(chance * 100).toFixed(chance < 0.1 ? 1 : 0)}%`;

interface SetupProps {
  available: VersionId[];
  ready: boolean;
  onStart: (test: BlindTest) => void;
}

export function BlindTestSetup({ available, ready, onStart }: SetupProps) {
  const t = useDict();
  const [kind, setKind] = useState<TestKind>('abx');
  const [wanted, setWanted] = useState<[VersionId | null, VersionId | null]>([null, null]);
  const [trials, setTrials] = useState<number>(16);
  const [code, setCode] = useState('');
  const s = t.listen.test;

  // Choices that are gone fall back to the original against the latest version.
  const usable = (id: VersionId | null): id is VersionId => id !== null && available.includes(id);
  const first = usable(wanted[0]) ? wanted[0] : available.find((id) => id !== wanted[1])!;
  const second = usable(wanted[1]) && wanted[1] !== first ? wanted[1] : available.findLast((id) => id !== first);
  const seed = code.trim() ? parseSeed(code) : undefined;

  if (!second) {
    return (
      <Frame>
        <p className="hint">{s.wait}</p>
      </Frame>
    );
  }
  const pair = [first, second] as const;

  return (
    <Frame>
      <div className="test-setup">
        <div>
          <Segmented
            label={s.kind}
            showLabel
            value={kind}
            options={(['abx', 'ab'] as const).map((value) => ({ value, label: s.kinds[value].name }))}
            onChange={setKind}
          />
          <p className="hint">{s.kinds[kind].hint}</p>
        </div>
        <div className="test-pair">
          {([0, 1] as const).map((side) => (
            <label key={side}>
              {side === 0 ? s.first : s.second}
              <select
                value={pair[side]}
                onChange={(e) => {
                  const next: [VersionId, VersionId] = [...pair];
                  next[side] = e.target.value as VersionId;
                  setWanted(next);
                }}
              >
                {available.map((id) => (
                  <option key={id} value={id} disabled={id === pair[side === 0 ? 1 : 0]}>
                    {t.listen.versions[id]}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <div>
          <Segmented
            label={s.trials}
            showLabel
            value={String(trials)}
            options={TRIAL_COUNTS.map((n) => ({ value: String(n), label: String(n) }))}
            onChange={(value) => setTrials(Number(value))}
          />
          {kind === 'abx' && <p className="hint">{s.needed(needed(trials), trials)}</p>}
        </div>
        <label className="test-code">
          {s.code}
          <input
            type="text"
            value={code}
            maxLength={12}
            spellCheck={false}
            autoCapitalize="characters"
            autoComplete="off"
            aria-invalid={seed === null}
            onChange={(e) => setCode(e.target.value)}
          />
          <small className={seed === null ? 'bad' : undefined}>{seed === null ? s.codeBad : s.codeHint}</small>
        </label>
      </div>
      <div className="actions">
        <button
          type="button"
          className="button primary"
          disabled={!ready || seed === null}
          onClick={() => onStart(startTest(kind, pair, trials, seed ?? newSeed()))}
        >
          <Ear aria-hidden />
          {s.start}
        </button>
      </div>
    </Frame>
  );
}

function Frame({ children }: { children: ReactNode }) {
  const t = useDict();
  return (
    <section className="panel" aria-labelledby="test-title">
      <h2 id="test-title">{t.listen.test.title}</h2>
      {children}
    </section>
  );
}

interface RunProps {
  test: BlindTest;
  onTest: (test: BlindTest) => void;
  onSlot: (slot: Slot) => void;
}

/** One trial. Nothing in here may depend on what the buttons really play. */
export function BlindTestRun({ test, onTest, onSlot }: RunProps) {
  const t = useDict();
  const s = t.listen.test;
  const { kind, pair, answers, order } = test;
  const slots: Slot[] = kind === 'abx' ? ['a', 'b', 'x'] : ['a', 'b'];
  const ready = canAnswer(test);
  return (
    <div className="test-run">
      <div className="progress">
        <p>
          <strong aria-live="polite">{s.trial(answers.length + 1, order.length)}</strong>
        </p>
        <div className="progress-bar" aria-hidden>
          <i style={{ width: `${(answers.length / order.length) * 100}%` }} />
        </div>
      </div>
      <div className="slots" role="group" aria-label={t.listen.version}>
        {slots.map((slot) => (
          <button
            key={slot}
            type="button"
            className="slot"
            aria-label={`${s.play} ${LETTER[slot]}`}
            aria-pressed={test.slot === slot}
            aria-keyshortcuts={LETTER[slot]}
            onClick={() => onSlot(slot)}
          >
            <b>{LETTER[slot]}</b>
            {kind === 'abx' && slot !== 'x' && <small>{t.listen.versions[pair[slot === 'a' ? 0 : 1]]}</small>}
          </button>
        ))}
      </div>
      <p className="test-ask">{s.ask[kind]}</p>
      <div className="transport even">
        {(['a', 'b'] as const).map((slot) => (
          <button
            key={slot}
            type="button"
            className="button big"
            disabled={!ready}
            onClick={() => onTest(answer(test, slot))}
          >
            {(kind === 'abx' ? s.same : s.prefer)(LETTER[slot])}
          </button>
        ))}
      </div>
      <div className="test-foot">
        {kind === 'ab' && (
          <button type="button" className="button quiet" disabled={!ready} onClick={() => onTest(answer(test, null))}>
            {s.none}
          </button>
        )}
        <button type="button" className="button quiet" onClick={() => onTest(stopTest(test))}>
          {s.stop}
        </button>
      </div>
      <p className={`hint${ready ? ' invisible' : ''}`}>{s.listenFirst[kind]}</p>
    </div>
  );
}

interface ResultProps {
  test: BlindTest;
  ready: boolean;
  onStart: (test: BlindTest) => void;
  onClose: () => void;
}

export function BlindTestResult({ test, ready, onStart, onClose }: ResultProps) {
  const t = useDict();
  const s = t.listen.test;
  const { kind, pair, order, answers, seed } = test;
  const result = resultOf(test);
  const name = (side: 0 | 1) => t.listen.versions[pair[side]];
  const run = (next: number) => onStart(startTest(kind, pair, order.length, next));
  return (
    <Frame>
      <div className="test-result" role="status">
        {kind === 'abx' ? (
          <p className="test-score">{s.right(result.right, result.done)}</p>
        ) : (
          <dl className="stats">
            {([0, 1] as const).map((side) => (
              <div key={side}>
                <dt>{name(side)}</dt>
                <dd>{result.votes[side]}</dd>
              </div>
            ))}
            <div>
              <dt>{s.votes}</dt>
              <dd>{result.ties}</dd>
            </div>
          </dl>
        )}
        {result.chance === null ? (
          <p>{s.stopped(result.done, result.planned)}</p>
        ) : (
          <>
            <p>{s.verdict[kind][result.clear ? 'clear' : 'unclear']}</p>
            <p className="hint">{(kind === 'abx' ? s.chance : s.chanceAb)(percent(result.chance))}</p>
          </>
        )}
      </div>
      {answers.length > 0 && (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">{s.columns.was(kind === 'abx' ? 'X' : 'A')}</th>
                <th scope="col">{kind === 'abx' ? s.columns.said : s.columns.preferred}</th>
                {kind === 'abx' && <th scope="col" aria-label={s.correct} />}
              </tr>
            </thead>
            <tbody>
              {answers.map((side, i) => (
                <tr key={i}>
                  <td>{i + 1}</td>
                  <td>{name(order[i]!)}</td>
                  <td>{side === null ? '–' : name(side)}</td>
                  {kind === 'abx' && (
                    <td>
                      {side === order[i] ? <Check role="img" aria-label={s.correct} /> : <X role="img" aria-label={s.wrong} className="wrong" />}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="hint">
        {s.code}: <code>{formatSeed(seed)}</code>
      </p>
      <div className="actions">
        <button type="button" className="button primary" disabled={!ready} onClick={() => run(newSeed())}>
          <RotateCcw aria-hidden />
          {s.again}
        </button>
        <button type="button" className="button" disabled={!ready} onClick={() => run(seed)}>
          {s.repeat}
        </button>
        <button type="button" className="button quiet" onClick={onClose}>
          {s.close}
        </button>
      </div>
    </Frame>
  );
}
