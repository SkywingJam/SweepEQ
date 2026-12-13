export const MIN_FREQ = 20;
export const MAX_FREQ = 20000;
export const FREQ_TICKS = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];

export const clampFreq = (freq: number): number => Math.min(MAX_FREQ, Math.max(MIN_FREQ, freq));

/** Position of a frequency on the logarithmic axis, from 0 to 1. */
export const freqToPos = (freq: number): number =>
  Math.log(clampFreq(freq) / MIN_FREQ) / Math.log(MAX_FREQ / MIN_FREQ);

export const posToFreq = (pos: number): number =>
  MIN_FREQ * (MAX_FREQ / MIN_FREQ) ** Math.min(1, Math.max(0, pos));

export const formatTick = (freq: number): string => (freq >= 1000 ? `${freq / 1000}k` : `${freq}`);

const REGIONS = [
  [60, 'sub'],
  [250, 'bass'],
  [500, 'lowMid'],
  [2000, 'mid'],
  [4000, 'upperMid'],
  [10000, 'treble'],
  [Infinity, 'air'],
] as const;
export type Region = (typeof REGIONS)[number][1];
export const regionOf = (freq: number): Region => REGIONS.find(([top]) => freq < top)![1];
