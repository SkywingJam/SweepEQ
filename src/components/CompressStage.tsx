import { LoaderCircle, Minimize2, Minus, Plus, TriangleAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatApo, formatGain, type ApoIssue, type ParsedApo } from '../dsp/apo';
import { bandsKey, type Band } from '../dsp/bands';
import {
  MAX_COUNT,
  MIN_COUNT,
  type CompressOptions,
  type CompressResult,
  type Mode,
} from '../dsp/compress';
import { fitError, suggestedPreamp } from '../dsp/response';
import { VOICING_IDS, type Voicing } from '../dsp/voicing';
import { useDict } from '../lib/context';
import type { Job } from '../lib/useCompression';
import { EqChart, formatDb, formatHz, type Series } from './EqChart';
import { ExportPanel } from './ExportPanel';
import { Segmented } from './Segmented';
import { StageHeader } from './StageHeader';

export type Source = 'tuned' | 'paste';

interface Props {
  tuned: Band[] | null;
  source: Source;
  onSource: (source: Source) => void;
  text: string;
  onText: (text: string) => void;
  parsed: ParsedApo;
  voicing: Voicing;
  onEditVoicing: () => void;
  /** The chosen corrections with the voicing on top. Empty when there is nothing to fit. */
  bands: readonly Band[];
  options: CompressOptions;
  onOptions: (options: CompressOptions) => void;
  job: Job | null;
  onRun: (bands: readonly Band[], options: CompressOptions) => void;
}

const MODES: Mode[] = ['balanced', 'peaks', 'tone'];
const SHOWN_ISSUES = 3;

// Round, invented numbers. They do not describe any real headphone.
const EXAMPLE = `Preamp: -5 dB
Filter 1: ON LSC Fc 100 Hz Gain 4.0 dB Q 0.70
Filter 2: ON PK Fc 200 Hz Gain -2.0 dB Q 1.00
Filter 3: ON PK Fc 500 Hz Gain 1.0 dB Q 1.00
Filter 4: ON PK Fc 1000 Hz Gain -1.5 dB Q 1.50
Filter 5: ON PK Fc 2000 Hz Gain 2.0 dB Q 2.00
Filter 6: ON PK Fc 3000 Hz Gain -3.0 dB Q 3.00
Filter 7: ON PK Fc 4000 Hz Gain 1.5 dB Q 3.00
Filter 8: ON PK Fc 6000 Hz Gain -5.0 dB Q 5.00
Filter 9: ON PK Fc 8000 Hz Gain -4.0 dB Q 4.00
Filter 10: ON PK Fc 10000 Hz Gain 2.0 dB Q 2.00
`;

/** The same digits as the exported text, with a typographic sign. */
const signed = (gain: number): string =>
  `${gain < 0 ? '−' : '+'}${formatGain(Math.abs(gain))}`;

export function CompressStage(props: Props) {
  const { tuned, source, onSource, text, onText, parsed, voicing } = props;
  const { onEditVoicing, bands, options, onOptions, job, onRun } = props;
  const t = useDict();
  const usable = bands.length > 0;
  const key = useMemo(() => bandsKey(bands), [bands]);
  const current = usable && job?.key === key ? job : null;

  const changeOptions = (next: CompressOptions) => {
    onOptions(next);
    // Once there is a result, the options act on it directly.
    if (current) onRun(bands, next);
  };

  const voicingText = VOICING_IDS.filter((id) => voicing[id] !== 0)
    .map((id) => `${t.voicing.controls[id].name} ${formatDb(voicing[id])}`)
    .join(' · ');
  const running = current?.status === 'running';

  return (
    <>
      <StageHeader title={t.compress.title} intro={t.compress.intro} />
      <div className="compress">
        <div className="panel settings">
          <Segmented
            label={t.compress.source}
            value={source}
            options={[
              { value: 'tuned', label: t.compress.fromTune },
              { value: 'paste', label: t.compress.fromText },
            ]}
            onChange={onSource}
          />
          {source === 'tuned' ? (
            <p className="source-note">
              {tuned ? t.compress.found(tuned.length, 0) : t.compress.noTune}
            </p>
          ) : (
            <div className="paste">
              <textarea
                aria-label={t.compress.textLabel}
                aria-invalid={parsed.issues.length > 0}
                value={text}
                rows={9}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                autoComplete="off"
                placeholder={'Preamp: -3.0 dB\nFilter 1: ON PK Fc 1000 Hz Gain -3.0 dB Q 1.00'}
                onChange={(e) => onText(e.target.value)}
              />
              <div className="paste-foot">
                <span>{text.trim() && t.compress.found(parsed.bands.length, parsed.disabled)}</span>
                {text ? (
                  <button type="button" className="link" onClick={() => onText('')}>
                    {t.compress.clear}
                  </button>
                ) : (
                  <button type="button" className="link" onClick={() => onText(EXAMPLE)}>
                    {t.compress.example}
                  </button>
                )}
              </div>
              {parsed.preamp !== null && (
                <p className="hint">{t.compress.preampNote(formatDb(parsed.preamp))}</p>
              )}
              <Issues issues={parsed.issues} />
            </div>
          )}

          <div className="voicing-note">
            <span>
              {t.compress.voicing}
              <small>{voicingText || t.compress.noVoicing}</small>
            </span>
            <button type="button" className="link" onClick={onEditVoicing}>
              {t.compress.editVoicing}
            </button>
          </div>

          <div className="field">
            <span id="bands-label">{t.compress.bands}</span>
            <div className="stepper" role="group" aria-labelledby="bands-label">
              <button
                type="button"
                aria-label={t.compress.fewer}
                disabled={options.count <= MIN_COUNT}
                onClick={() => changeOptions({ ...options, count: options.count - 1 })}
              >
                <Minus aria-hidden />
              </button>
              <output aria-live="polite">{options.count}</output>
              <button
                type="button"
                aria-label={t.compress.more}
                disabled={options.count >= MAX_COUNT}
                onClick={() => changeOptions({ ...options, count: options.count + 1 })}
              >
                <Plus aria-hidden />
              </button>
            </div>
          </div>

          <div>
            <Segmented
              label={t.compress.mode}
              showLabel
              value={options.mode}
              options={MODES.map((mode) => ({ value: mode, label: t.compress.modes[mode].name }))}
              onChange={(mode) => changeOptions({ ...options, mode })}
            />
            <p className="hint">{t.compress.modes[options.mode].hint}</p>
          </div>

          <label className="check">
            <input
              type="checkbox"
              checked={options.limit}
              onChange={(e) => changeOptions({ ...options, limit: e.target.checked })}
            />
            <span>
              {t.compress.limit}
              <small>{t.compress.limitHint}</small>
            </span>
          </label>

          <button
            type="button"
            className="button primary wide"
            disabled={!usable || running}
            onClick={() => onRun(bands, options)}
          >
            {running ? <LoaderCircle aria-hidden className="spin" /> : <Minimize2 aria-hidden />}
            {running ? t.compress.running : t.compress.run(options.count)}
          </button>
        </div>

        <div className="results" aria-busy={running}>
          {current?.status === 'error' ? (
            <div className="panel blank" role="alert">
              <TriangleAlert aria-hidden />
              <p>{current.failure === 'timeout' ? t.compress.timeout : t.compress.failed}</p>
              <button type="button" className="button primary" onClick={() => onRun(bands, options)}>
                {t.compress.retry}
              </button>
            </div>
          ) : current?.result ? (
            <div className={running ? 'stale' : undefined} inert={running}>
              <Results input={bands} result={current.result} />
            </div>
          ) : usable ? (
            <InputPreview bands={bands} />
          ) : (
            <div className="panel blank">
              <p>{t.compress.waiting}</p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function Issues({ issues }: { issues: ApoIssue[] }) {
  const t = useDict();
  if (!issues.length) return null;
  const hidden = issues.length - SHOWN_ISSUES;
  return (
    <div className="notice error" role="status">
      <TriangleAlert aria-hidden />
      <ul>
        {issues.slice(0, SHOWN_ISSUES).map((issue) => (
          <li key={issue.line}>{t.compress.issue(issue.line, issue.code)}</li>
        ))}
        {hidden > 0 && <li>{t.compress.moreIssues(hidden)}</li>}
      </ul>
    </div>
  );
}

function InputPreview({ bands }: { bands: readonly Band[] }) {
  const t = useDict();
  const series = useMemo<Series[]>(
    () => [{ id: 'original', label: t.chart.original, bands, visible: true }],
    [bands, t],
  );
  return (
    <div className="panel">
      <p className="legend">
        <i className="key original" />
        {t.chart.original}
      </p>
      <EqChart series={series} />
    </div>
  );
}

type View = 'both' | 'original' | 'compressed';

function Results({ input, result }: { input: readonly Band[]; result: CompressResult }) {
  const t = useDict();
  const [view, setView] = useState<View>('both');
  const { bands } = result;

  const series = useMemo<Series[]>(
    () => [
      { id: 'original', label: t.chart.original, bands: input, visible: view !== 'compressed' },
      { id: 'compressed', label: t.chart.compressed, bands, visible: view !== 'original' },
    ],
    [bands, input, t, view],
  );
  const stats = useMemo(
    () => ({
      error: fitError(input, bands),
      preamp: suggestedPreamp(bands),
      inputPreamp: suggestedPreamp(input),
    }),
    [bands, input],
  );

  if (result.kind === 'flat') {
    return (
      <div className="panel blank">
        <p>{t.compress.flat}</p>
      </div>
    );
  }

  const otherShelf =
    result.kind === 'fitted' &&
    input.filter((b) => b.type !== 'PK' && b.gain !== 0).length > (result.keptShelf < 0 ? 0 : 1);

  return (
    <div className="panel">
      <div className="result-head">
        <h2>{t.compress.result}</h2>
        <Segmented
          label={t.chart.show}
          value={view}
          options={[
            { value: 'both', label: t.chart.both },
            { value: 'original', label: t.chart.original, icon: <i className="key original" /> },
            { value: 'compressed', label: t.chart.compressed, icon: <i className="key compressed" /> },
          ]}
          onChange={setView}
        />
      </div>
      <EqChart series={series} />

      <dl className="stats">
        <div>
          <dt>{t.compress.bandChange}</dt>
          <dd>
            {input.length} → {bands.length}
          </dd>
        </div>
        <div>
          <dt>{t.compress.rms}</dt>
          <dd>{stats.error.rms.toFixed(1)} dB</dd>
        </div>
        <div>
          <dt>{t.compress.worst}</dt>
          <dd>
            {stats.error.max.toFixed(1)} dB
            {stats.error.max >= 0.05 && <small>{t.compress.at(formatHz(stats.error.maxFreq))}</small>}
          </dd>
        </div>
        <div>
          <dt>{t.compress.preamp}</dt>
          <dd>
            {formatDb(stats.preamp)} dB
            <small>{t.compress.wasPreamp(formatDb(stats.inputPreamp))}</small>
          </dd>
        </div>
      </dl>

      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">{t.compress.columns.type}</th>
              <th scope="col">{t.compress.columns.freq}</th>
              <th scope="col">{t.compress.columns.gain}</th>
              <th scope="col">{t.compress.columns.q}</th>
            </tr>
          </thead>
          <tbody>
            {bands.map((band, i) => (
              <tr key={i}>
                <td>{i + 1}</td>
                <td>
                  {band.type}
                  {i === result.keptShelf && <span className="badge">{t.compress.kept}</span>}
                </td>
                <td>{Number(band.freq.toFixed(1))} Hz</td>
                <td>{signed(band.gain)} dB</td>
                <td>{band.q.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">
        {[
          result.kind === 'unchanged' && t.compress.unchanged,
          result.keptShelf >= 0 && t.compress.shelfKept,
          otherShelf && t.compress.otherShelf,
          t.compress.range,
        ]
          .filter(Boolean)
          .join(' ')}
      </p>

      <ExportPanel text={formatApo(bands, stats.preamp)} fileName={`sweepeq-${bands.length}-bands.txt`} />
    </div>
  );
}
