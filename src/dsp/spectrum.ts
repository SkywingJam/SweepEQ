import type { Band } from './bands';
import { kWeighting, type Measurement } from './loudness';
import { logSpace, totalDb } from './response';

const SIZE = 4096;
/** Frames this far below the average are too quiet to count, as in the loudness measurement. */
const GATE = 0.1;
/** From here on up, neighbouring bins are taken together. */
const DETAIL_BELOW = 250;
const GROUPS = 90;

/** How the loudness of some audio is spread over the frequencies. */
export interface Spectrum {
  sampleRate: number;
  freqs: number[];
  /** Power at each frequency as it counts for the loudness, and as it is. */
  weighted: number[];
  plain: number[];
}

/** An in-place FFT of a power of two. */
function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    for (let k = 0; k < half; k++) {
      const c = Math.cos((-2 * Math.PI * k) / size);
      const s = Math.sin((-2 * Math.PI * k) / size);
      for (let i = k; i < n; i += size) {
        const j = i + half;
        const x = re[j]! * c - im[j]! * s;
        const y = re[j]! * s + im[j]! * c;
        re[j] = re[i]! - x;
        im[j] = im[i]! - y;
        re[i]! += x;
        im[i]! += y;
      }
    }
  }
}

/** Looks at every other 4096 samples, which is plenty for an average. */
export function spectrumOf(channels: readonly Float32Array[], sampleRate: number): Spectrum {
  const width = sampleRate / SIZE;
  const bins = SIZE / 2;
  const weights = Float64Array.from({ length: bins }, (_, i) => {
    const w = (2 * Math.PI * i) / SIZE;
    return kWeighting(sampleRate).reduce((product, { b, a }) => {
      const power = (p: readonly number[]) =>
        (p[0]! + p[1]! * Math.cos(w) + p[2]! * Math.cos(2 * w)) ** 2 + (p[1]! * Math.sin(w) + p[2]! * Math.sin(2 * w)) ** 2;
      return (product * power(b)) / power(a);
    }, 1);
  });
  const window = Float64Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE));
  const length = channels[0]?.length ?? 0;
  const frames: { power: Float64Array; sum: number }[] = [];
  const re = new Float64Array(SIZE);
  const im = new Float64Array(SIZE);
  // Long audio is looked at less often, so that the work and the memory stay the same.
  const step = Math.max(2 * SIZE, Math.floor(length / 1000));
  for (let at = 0; at === 0 || at + SIZE <= length; at += step) {
    const power = new Float64Array(bins);
    let sum = 0;
    for (const samples of channels) {
      for (let i = 0; i < SIZE; i++) re[i] = (samples[at + i] ?? 0) * window[i]!;
      im.fill(0);
      fft(re, im);
      for (let i = 0; i < bins; i++) power[i]! += re[i]! ** 2 + im[i]! ** 2;
    }
    for (let i = 0; i < bins; i++) sum += power[i]! * weights[i]!;
    frames.push({ power, sum });
  }
  const mean = frames.reduce((sum, frame) => sum + frame.sum, 0) / frames.length;
  const total = new Float64Array(bins);
  for (const { power, sum } of frames) {
    if (sum >= mean * GATE) for (let i = 0; i < bins; i++) total[i]! += power[i]!;
  }

  const edges = [
    ...Array.from({ length: Math.floor(DETAIL_BELOW / width) }, (_, i) => i + 1),
    ...logSpace(Math.ceil(DETAIL_BELOW / width), bins, GROUPS).map(Math.round),
  ];
  const freqs: number[] = [];
  const weighted: number[] = [];
  const plain: number[] = [];
  for (let k = 0; k + 1 < edges.length; k++) {
    let sum = 0;
    let loud = 0;
    let centre = 0;
    for (let i = edges[k]!; i < edges[k + 1]!; i++) {
      sum += total[i]!;
      loud += total[i]! * weights[i]!;
      centre += total[i]! * i * width;
    }
    if (sum === 0) continue;
    freqs.push(centre / sum);
    weighted.push(loud);
    plain.push(sum);
  }
  return { sampleRate, freqs, weighted, plain };
}

/**
 * What a list of bands will do to the loudness and peak, without touching the
 * audio. Good enough to follow a slider until the real measurement is in. The
 * peak is taken to rise with the power, which is bass more than the loudness is.
 */
export function predict(spectrum: Spectrum, original: Measurement, bands: readonly Band[]): Measurement {
  const { freqs, weighted, plain, sampleRate } = spectrum;
  if (!freqs.length || !Number.isFinite(original.loudness)) return original;
  const gains = freqs.map((freq) => 10 ** (totalDb(bands, freq, sampleRate) / 10));
  const change = (powers: number[]) =>
    10 * Math.log10(gains.reduce((sum, gain, i) => sum + gain * powers[i]!, 0) / powers.reduce((a, b) => a + b, 0));
  const louder = change(weighted);
  return { loudness: original.loudness + louder, peak: original.peak + Math.max(louder, change(plain)) };
}
