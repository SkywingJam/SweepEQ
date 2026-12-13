import { SAMPLE_RATE, type Band } from './bands';

/**
 * Magnitude in dB of one Audio EQ Cookbook section, the same digital filters
 * Equalizer APO uses for PK, LSC and HSC with a Q value.
 */
export function bandDb(band: Band, freq: number, sampleRate = SAMPLE_RATE): number {
  if (band.gain === 0) return 0;
  const A = 10 ** (band.gain / 40);
  const w0 = (2 * Math.PI * band.freq) / sampleRate;
  const w = (2 * Math.PI * freq) / sampleRate;
  const c0 = Math.cos(w0);
  const c = Math.cos(w);
  const alpha = Math.sin(w0) / (2 * band.q);
  const v = (Math.sin(w) * alpha) ** 2;
  if (band.type === 'PK') {
    const u = (c - c0) ** 2;
    return 10 * Math.log10((u + v * A * A) / (u + v / (A * A)));
  }
  const low = 1 - c * c0 + c - c0;
  const high = 1 - c * c0 - c + c0;
  const [l, r] = band.type === 'HSC' ? [low, high] : [high, low];
  return (
    band.gain / 2 +
    10 * Math.log10(((l - A * r) ** 2 + 4 * A * v) / ((A * l - r) ** 2 + 4 * A * v))
  );
}

export const totalDb = (bands: readonly Band[], freq: number, sampleRate = SAMPLE_RATE): number =>
  bands.reduce((sum, band) => sum + bandDb(band, freq, sampleRate), 0);

export const logSpace = (from: number, to: number, count: number): number[] =>
  Array.from({ length: count }, (_, i) => from * (to / from) ** (i / (count - 1)));

/** Highest gain anywhere below Nyquist, never less than 0 dB. */
export function peakBoost(bands: readonly Band[], sampleRate = SAMPLE_RATE): number {
  if (!bands.length) return 0;
  const top = sampleRate * 0.4999;
  const grid = [...logSpace(1, top, 1200), ...bands.map((b) => Math.min(b.freq, top))].sort(
    (a, b) => a - b,
  );
  const values = grid.map((f) => totalDb(bands, f, sampleRate));
  let best = 0;
  values.forEach((v, i) => {
    if (values[best]! < v) best = i;
  });
  let lo = grid[Math.max(0, best - 1)]!;
  let hi = grid[Math.min(grid.length - 1, best + 1)]!;
  let peak = values[best]!;
  for (let i = 0; i < 40; i++) {
    const a = lo + (hi - lo) / 3;
    const b = hi - (hi - lo) / 3;
    const va = totalDb(bands, a, sampleRate);
    const vb = totalDb(bands, b, sampleRate);
    peak = Math.max(peak, va, vb);
    if (va < vb) lo = a;
    else hi = b;
  }
  return Math.max(0, peak);
}

/** Preamp in dB that keeps the loudest point of the curve at least 0.1 dB below full scale. */
export function suggestedPreamp(bands: readonly Band[]): number {
  const peak = peakBoost(bands);
  if (peak < 0.005) return 0;
  return -Math.ceil((peak + 0.1) * 10 - 1e-9) / 10;
}

export interface FitError {
  rms: number;
  max: number;
  maxFreq: number;
}

/** Difference between two curves across the range the fit cares about most. */
export function fitError(a: readonly Band[], b: readonly Band[], from = 100, to = 10000): FitError {
  let sum = 0;
  let max = 0;
  let maxFreq = from;
  const grid = logSpace(from, to, 600);
  for (const f of grid) {
    const d = Math.abs(totalDb(a, f) - totalDb(b, f));
    sum += d * d;
    if (d > max) {
      max = d;
      maxFreq = f;
    }
  }
  return { rms: Math.sqrt(sum / grid.length), max, maxFreq };
}
