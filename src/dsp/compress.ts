import { roundTo, SAMPLE_RATE, type Band } from './bands';
import { logSpace, totalDb } from './response';
import { solve, validBand, type SolverBand } from './solver.js';

export type Mode = 'balanced' | 'peaks' | 'tone';

export interface CompressOptions {
  count: number;
  mode: Mode;
  /** Keep every band inside ±6 dB and round to common hardware steps. */
  limit: boolean;
}

export interface CompressResult {
  bands: Band[];
  /** Index in `bands` of the low shelf carried over from the input, or -1. */
  keptShelf: number;
  kind: 'fitted' | 'unchanged' | 'flat';
}

export const MIN_COUNT = 2;
export const MAX_COUNT = 10;
export const DEFAULT_OPTIONS: CompressOptions = { count: 5, mode: 'balanced', limit: true };

const MODES: Record<Mode, { power: number; penalty: number }> = {
  balanced: { power: 0.5, penalty: 1 },
  peaks: { power: 1, penalty: 6 },
  tone: { power: 0, penalty: 0 },
};
const BASS_WEIGHT = 0.5;

const toTuple = (b: Band): SolverBand => [b.type, b.freq, b.gain, b.q];
const toBand = ([type, freq, gain, q]: SolverBand): Band => ({ type, freq, gain, q });

const quantize = (band: Band, limit: boolean): Band => ({
  type: band.type,
  freq: roundTo(band.freq, limit ? 0 : 2),
  gain: roundTo(band.gain, limit ? 1 : 2),
  q: roundTo(band.q, 2),
});

const fits = (band: Band, limit: boolean): boolean => !limit || validBand(toTuple(band));

export function compress(input: readonly Band[], options: CompressOptions): CompressResult {
  const { limit } = options;
  const count = Math.round(options.count);
  if (!(count >= MIN_COUNT && count <= MAX_COUNT)) throw new RangeError('count');

  const active = input.filter((b) => b.gain !== 0);
  const loudest = Math.max(0, ...logSpace(20, 20000, 480).map((f) => Math.abs(totalDb(active, f))));
  if (loudest < 0.05) return { bands: [], keptShelf: -1, kind: 'flat' };

  // Nothing to compress: the bands already fit, so only tidy the numbers.
  const rounded = active.map((b) => quantize(b, limit));
  if (active.length <= count && rounded.every((b) => fits(b, limit))) {
    const bands = rounded.filter((b) => b.gain !== 0).sort((a, b) => a.freq - b.freq);
    return { bands, keptShelf: -1, kind: 'unchanged' };
  }

  const shelfIndex = rounded.findIndex((b) => b.type === 'LSC' && b.gain !== 0 && fits(b, limit));
  const fs = active.map(toTuple);
  const solved = solve({
    fs,
    sr: SAMPLE_RATE,
    ...MODES[options.mode],
    bass: BASS_WEIGHT,
    skip: false,
    count,
    device: limit,
    lock: shelfIndex < 0 ? null : fs[shelfIndex]!,
    kept: shelfIndex < 0 ? null : toTuple(rounded[shelfIndex]!),
  }).map(toBand);

  if (solved.some((b) => ![b.freq, b.gain, b.q].every(Number.isFinite))) {
    throw new Error('The fit did not converge');
  }
  // The solver writes the kept shelf first. Bands that round to 0 dB do nothing.
  const bands = solved
    .map((b) => ({ ...b, gain: roundTo(b.gain, 2) }))
    .filter((b) => b.gain !== 0);
  return { bands, keptShelf: shelfIndex < 0 ? -1 : 0, kind: bands.length ? 'fitted' : 'flat' };
}
