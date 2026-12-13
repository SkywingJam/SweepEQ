import type { Band } from './bands';
import { filterLoop, sections, type Section } from './biquad';

/** What the loudest version may reach, measured between the samples too. */
export const CEILING_DB = -1;

const BLOCK_SECONDS = 0.4;
const ABSOLUTE_GATE = -70;
const RELATIVE_GATE = -10;
const SETTLE_SECONDS = 0.5;

const toDb = (value: number): number => 20 * Math.log10(value);

/**
 * The K weighting of ITU-R BS.1770: a high shelf and a high pass. The standard
 * lists coefficients for 48 kHz only, so they are worked out from the analogue
 * filters here, which gives the same numbers there and fits any other rate.
 */
export function kWeighting(sampleRate: number): Section[] {
  const prewarp = (freq: number) => Math.tan((Math.PI * freq) / sampleRate);
  const k = prewarp(1681.974450955533);
  const q = 0.7071752369554196;
  const high = 10 ** (3.999843853973347 / 20);
  const mid = high ** 0.4996667741545416;
  const a0 = 1 + k / q + k * k;
  const p = prewarp(38.13547087602444);
  const r = 0.5003270373238773;
  const c0 = 1 + p / r + p * p;
  return [
    {
      b: [(high + (mid * k) / q + k * k) / a0, (2 * (k * k - high)) / a0, (high - (mid * k) / q + k * k) / a0],
      a: [1, (2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0],
    },
    { b: [1, -2, 1], a: [1, (2 * (p * p - 1)) / c0, (1 - p / r + p * p) / c0] },
  ];
}

/** Integrated loudness of mono or stereo audio in LUFS, with both gates. -Infinity for silence. */
export function loudness(channels: readonly Float32Array[], sampleRate: number): number {
  const weighting = kWeighting(sampleRate);
  const settle = Math.round(SETTLE_SECONDS * sampleRate);
  const step = Math.round((BLOCK_SECONDS * sampleRate) / 4);
  const length = channels[0]?.length ?? 0;
  const count = Math.floor(length / step);
  const quarters = new Float64Array(count);
  for (const channel of channels) {
    const weighted = filterLoop(channel, weighting, settle);
    for (let k = 0; k < count; k++) {
      let sum = 0;
      for (let i = k * step; i < (k + 1) * step; i++) sum += weighted[i]! ** 2;
      quarters[k]! += sum / step;
    }
  }
  const blocks: number[] = [];
  for (let k = 0; k + 4 <= count; k++) {
    blocks.push((quarters[k]! + quarters[k + 1]! + quarters[k + 2]! + quarters[k + 3]!) / 4);
  }
  const level = (power: number) => -0.691 + 10 * Math.log10(power);
  const mean = (list: number[]) => list.reduce((sum, power) => sum + power, 0) / list.length;
  const audible = blocks.filter((power) => level(power) > ABSOLUTE_GATE);
  if (!audible.length) return -Infinity;
  const gate = level(mean(audible)) + RELATIVE_GATE;
  return level(mean(audible.filter((power) => level(power) > gate)));
}

const PHASES = 4;
const HALF_TAPS = 16;
/** Windowed sinc filters for the three points between two samples. */
const BETWEEN = Array.from({ length: PHASES - 1 }, (_, p) => {
  const shift = (p + 1) / PHASES;
  const taps = Array.from({ length: 2 * HALF_TAPS }, (_, i) => {
    const t = i - (HALF_TAPS - 1) - shift;
    return (Math.sin(Math.PI * t) / (Math.PI * t)) * Math.cos((Math.PI * t) / (2 * HALF_TAPS)) ** 2;
  });
  const sum = taps.reduce((a, b) => a + b, 0);
  return Float64Array.from(taps, (tap) => tap / sum);
});
/** Peaks between samples this far below the loudest sample nearby are not looked for. */
const WORTH_CHECKING = 0.5;

/**
 * Highest level in dBFS, including the peaks between samples at four times the
 * rate. Only places with a sample near the top so far are filtered, which is
 * most of the work saved: a hidden peak of twice its neighbours is not music.
 */
export function truePeak(channels: readonly Float32Array[]): number {
  let peak = 0;
  for (const samples of channels) {
    for (let i = 0; i < samples.length; i++) {
      const level = Math.abs(samples[i]!);
      if (level > peak) peak = level;
    }
  }
  for (const samples of channels) {
    const padded = new Float32Array(samples.length + 2 * HALF_TAPS);
    padded.set(samples, HALF_TAPS);
    for (let i = 0; i < samples.length; i++) {
      const at = i + HALF_TAPS;
      const floor = peak * WORTH_CHECKING;
      if (
        Math.abs(padded[at]!) < floor &&
        Math.abs(padded[at + 1]!) < floor &&
        Math.abs(padded[at - 1]!) < floor &&
        Math.abs(padded[at + 2]!) < floor
      ) {
        continue;
      }
      const first = at - HALF_TAPS + 1;
      for (let p = 0; p < BETWEEN.length; p++) {
        const taps = BETWEEN[p]!;
        let sum = 0;
        for (let j = 0; j < 2 * HALF_TAPS; j++) sum += taps[j]! * padded[first + j]!;
        const level = Math.abs(sum);
        if (level > peak) peak = level;
      }
    }
  }
  return toDb(peak);
}

export interface Measurement {
  loudness: number;
  peak: number;
}

/** Loudness and peak of the looped audio after each list of bands. */
export function measure(
  channels: readonly Float32Array[],
  sampleRate: number,
  versions: readonly (readonly Band[])[],
): Measurement[] {
  const settle = Math.round(SETTLE_SECONDS * sampleRate);
  return versions.map((bands) => {
    const chain = sections(bands, sampleRate);
    const filtered = channels.map((channel) => filterLoop(channel, chain, settle));
    return { loudness: loudness(filtered, sampleRate), peak: truePeak(filtered) };
  });
}

export interface Levels {
  /** Gain in dB for each version, in the order they were measured. */
  gains: number[];
  /** What every version reaches, in LUFS. Null when the audio is too quiet to measure. */
  target: number | null;
  /** Highest peak of any version after its gain, in dBFS. */
  peak: number;
}

/**
 * Brings every version to one loudness. The first version is the untouched
 * original and is never raised. All of them go down together as far as the one
 * that needs the most room requires, so nothing clips and nothing is limited.
 */
export function matchLevels(measured: readonly Measurement[]): Levels {
  const loudest = Math.max(...measured.map((m) => m.peak));
  if (!measured.every((m) => Number.isFinite(m.loudness))) {
    const gain = Math.min(0, CEILING_DB - loudest);
    return { gains: measured.map(() => gain), target: null, peak: loudest + gain };
  }
  const target = Math.min(measured[0]!.loudness, ...measured.map((m) => CEILING_DB - m.peak + m.loudness));
  const gains = measured.map((m) => target - m.loudness);
  return { gains, target, peak: Math.max(...measured.map((m, i) => m.peak + gains[i]!)) };
}
