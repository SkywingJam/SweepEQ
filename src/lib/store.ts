import type { Band, BandType } from '../dsp/bands';
import { DEFAULT_OPTIONS, MAX_COUNT, MIN_COUNT, type CompressOptions, type CompressResult, type Mode } from '../dsp/compress';
import { NEUTRAL, VOICING_IDS, VOICING_RANGE, type Voicing } from '../dsp/voicing';
import type { Marker, MarkerType, Target } from './annotations';
import { GAIN_RANGE } from './blind';
import { MAX_FREQ, MIN_FREQ } from './freq';
import { isStep, type FlowStep } from './route';

export type Source = 'tuned' | 'paste';

/** A finished fit, kept together with the input it belongs to. */
export interface SavedJob {
  key: string;
  options: CompressOptions;
  result: CompressResult;
}

/**
 * Progress and results kept in this browser between visits. The volume and a
 * half-finished blind pass are left out on purpose: every visit starts quiet.
 */
export interface Saved {
  markers: Marker[];
  targets: Target[];
  passes: number[][];
  voicing: Voicing;
  text: string;
  source: Source;
  options: CompressOptions;
  /** The answer on the band-count step of the guided flow. */
  limited: boolean;
  job: SavedJob | null;
  /** The last guided step, or null before the guided flow was started. */
  step: FlowStep | null;
}

export const STORE_KEY = 'sweepeq:progress';
const VERSION = 1;
const MAX_MARKERS = 300;
const MAX_TARGETS = 100;
const MAX_PASSES = 50;
const MAX_TEXT = 200_000;
const MAX_RESULT_BANDS = 64;
// Older versions stored whether the pop-up guides had been seen.
const LEGACY_KEYS = ['sweepeq:guide-sweep', 'sweepeq:guide-tune'];

export const EMPTY: Saved = {
  markers: [],
  targets: [],
  passes: [],
  voicing: NEUTRAL,
  text: '',
  source: 'tuned',
  options: DEFAULT_OPTIONS,
  limited: true,
  job: null,
  step: null,
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const inRange = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
const MARKER_TYPES: readonly MarkerType[] = ['start', 'peak', 'end'];
const BAND_TYPES: readonly BandType[] = ['PK', 'LSC', 'HSC'];
const MODES: readonly Mode[] = ['balanced', 'peaks', 'tone'];

function readMarkers(value: unknown): Marker[] | null {
  if (!Array.isArray(value) || value.length > MAX_MARKERS) return null;
  const ids = new Set<number>();
  const markers: Marker[] = [];
  for (const item of value) {
    if (!isRecord(item)) return null;
    const { id, type, freq } = item;
    if (!Number.isSafeInteger(id) || (id as number) < 1 || ids.has(id as number)) return null;
    if (!MARKER_TYPES.includes(type as MarkerType) || !inRange(freq, MIN_FREQ, MAX_FREQ)) return null;
    ids.add(id as number);
    markers.push({ id: id as number, type: type as MarkerType, freq });
  }
  return markers;
}

function readTargets(value: unknown): Target[] | null {
  if (!Array.isArray(value) || value.length > MAX_TARGETS) return null;
  const targets: Target[] = [];
  for (const item of value) {
    if (!isRecord(item) || !inRange(item.freq, MIN_FREQ, MAX_FREQ) || !inRange(item.q, 0.1, 10)) return null;
    targets.push({ freq: item.freq, q: item.q });
  }
  return targets;
}

function readPasses(value: unknown, length: number): number[][] | null {
  if (!Array.isArray(value) || value.length > MAX_PASSES) return null;
  const passes: number[][] = [];
  for (const pass of value) {
    if (!Array.isArray(pass) || pass.length !== length) return null;
    if (!pass.every((gain) => inRange(gain, -GAIN_RANGE, GAIN_RANGE))) return null;
    passes.push([...(pass as number[])]);
  }
  return passes;
}

function readVoicing(value: unknown): Voicing | null {
  if (!isRecord(value)) return null;
  const voicing = { ...NEUTRAL };
  for (const id of VOICING_IDS) {
    if (!inRange(value[id], -VOICING_RANGE, VOICING_RANGE)) return null;
    voicing[id] = value[id];
  }
  return voicing;
}

function readOptions(value: unknown): CompressOptions | null {
  if (!isRecord(value)) return null;
  const { count, mode, limit } = value;
  if (!Number.isInteger(count) || !inRange(count, MIN_COUNT, MAX_COUNT)) return null;
  if (!MODES.includes(mode as Mode) || typeof limit !== 'boolean') return null;
  return { count, mode: mode as Mode, limit };
}

function readBand(value: unknown): Band | null {
  if (!isRecord(value)) return null;
  const { type, freq, gain, q } = value;
  if (!BAND_TYPES.includes(type as BandType)) return null;
  if (!inRange(freq, 5, 23000) || !inRange(gain, -40, 40) || !inRange(q, 0.05, 100)) return null;
  return { type: type as BandType, freq, gain, q };
}

function readJob(value: unknown): SavedJob | null {
  if (!isRecord(value) || typeof value.key !== 'string' || value.key.length > MAX_TEXT) return null;
  const options = readOptions(value.options);
  const result = value.result;
  if (!options || !isRecord(result) || !Array.isArray(result.bands)) return null;
  if (result.bands.length > MAX_RESULT_BANDS) return null;
  const bands = result.bands.map(readBand);
  if (bands.some((b) => b === null)) return null;
  const { keptShelf, kind } = result;
  if (!Number.isInteger(keptShelf) || !inRange(keptShelf, -1, bands.length - 1)) return null;
  if (kind !== 'fitted' && kind !== 'unchanged' && kind !== 'flat') return null;
  return { key: value.key, options, result: { bands: bands as Band[], keptShelf, kind } };
}

/**
 * Checks every field of what was stored. Stored data may come from an older
 * version or have been edited by hand, so a field that does not fit falls back
 * to its empty value instead of reaching the app.
 */
export function readSaved(raw: string | null): Saved {
  if (raw === null) return EMPTY;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return EMPTY;
  }
  if (!isRecord(data) || data.v !== VERSION) return EMPTY;
  const targets = readTargets(data.targets) ?? EMPTY.targets;
  return {
    markers: readMarkers(data.markers) ?? EMPTY.markers,
    targets,
    passes: readPasses(data.passes, targets.length) ?? EMPTY.passes,
    voicing: readVoicing(data.voicing) ?? EMPTY.voicing,
    text: typeof data.text === 'string' && data.text.length <= MAX_TEXT ? data.text : EMPTY.text,
    source: data.source === 'tuned' || data.source === 'paste' ? data.source : EMPTY.source,
    options: readOptions(data.options) ?? EMPTY.options,
    limited: typeof data.limited === 'boolean' ? data.limited : EMPTY.limited,
    job: readJob(data.job),
    step: isStep(data.step) ? data.step : EMPTY.step,
  };
}

export function loadSaved(): Saved {
  try {
    return readSaved(localStorage.getItem(STORE_KEY));
  } catch {
    // Storage can be blocked. The visit then starts empty.
    return EMPTY;
  }
}

export function storeSaved(saved: Saved): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ v: VERSION, ...saved }));
  } catch {
    // Storage can be blocked or full. The visit then simply is not kept.
  }
}

export function clearSaved(): void {
  try {
    localStorage.removeItem(STORE_KEY);
    for (const key of LEGACY_KEYS) localStorage.removeItem(key);
  } catch {
    // Nothing could be stored in the first place.
  }
}
