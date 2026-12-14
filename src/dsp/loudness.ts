import type { Band } from './bands';
import { cascade, sections, type Section } from './biquad';

/** What the loudest version may reach, measured between the samples too. */
export const CEILING_DB = -1;

const BLOCK_SECONDS = 0.4;
const ABSOLUTE_GATE = -70;
const RELATIVE_GATE = -10;
const SETTLE_SECONDS = 1;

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

/** Integrated loudness in LUFS from the weighted power of each 100 ms, with both gates. -Infinity for silence. */
function integrated(quarters: Float64Array): number {
  const blocks: number[] = [];
  for (let k = 0; k + 4 <= quarters.length; k++) {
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
 * Finds the highest level, including the peaks between samples at four times
 * the rate. Only places with a sample near the top so far are filtered, which is
 * most of the work saved: a hidden peak of twice its neighbours is not music.
 */
function peakMeter(longest: number) {
  let peak = 0;
  // The end of the last block, followed by the new one.
  const work = new Float32Array(longest + 2 * HALF_TAPS);
  const add = (block: Float32Array) => {
    for (let i = 0; i < block.length; i++) {
      const level = Math.abs(block[i]!);
      if (level > peak) peak = level;
    }
    work.set(block, 2 * HALF_TAPS);
    for (let i = 0; i < block.length; i++) {
      const at = i + HALF_TAPS;
      const floor = peak * WORTH_CHECKING;
      if (
        Math.abs(work[at]!) < floor &&
        Math.abs(work[at + 1]!) < floor &&
        Math.abs(work[at - 1]!) < floor &&
        Math.abs(work[at + 2]!) < floor
      ) {
        continue;
      }
      const first = at - HALF_TAPS + 1;
      for (let p = 0; p < BETWEEN.length; p++) {
        const taps = BETWEEN[p]!;
        let sum = 0;
        for (let j = 0; j < 2 * HALF_TAPS; j++) sum += taps[j]! * work[first + j]!;
        const level = Math.abs(sum);
        if (level > peak) peak = level;
      }
    }
    work.copyWithin(0, block.length, block.length + 2 * HALF_TAPS);
  };
  return {
    add,
    /** Finishes a channel. The next one starts from silence but keeps the peak. */
    end: () => {
      add(new Float32Array(HALF_TAPS));
      work.fill(0);
    },
    dbfs: () => toDb(peak),
  };
}

export interface Measurement {
  /** In LUFS. */
  loudness: number;
  /** In dBFS. */
  peak: number;
}

/**
 * Loudness and peak of mono or stereo audio after each list of bands. It works
 * through 100 ms at a time, so a whole song needs no second copy in memory.
 * A loop is measured as it sounds from the second round on: the filters are
 * first settled on its end.
 */
export function measure(
  channels: readonly Float32Array[],
  sampleRate: number,
  versions: readonly (readonly Band[])[],
  loops: boolean,
): Measurement[] {
  const step = Math.round((BLOCK_SECONDS * sampleRate) / 4);
  const length = channels[0]?.length ?? 0;
  return versions.map((bands) => {
    const peak = peakMeter(step);
    const quarters = new Float64Array(Math.floor(length / step));
    for (const channel of channels) {
      const equalize = cascade(sections(bands, sampleRate));
      const weigh = cascade(kWeighting(sampleRate));
      if (loops) {
        const lead = channel.slice(-Math.round(SETTLE_SECONDS * sampleRate));
        equalize(lead);
        weigh(lead);
      }
      for (let k = 0; k * step < length; k++) {
        const block = channel.slice(k * step, (k + 1) * step);
        equalize(block);
        peak.add(block);
        if (k === quarters.length) break;
        weigh(block);
        let sum = 0;
        for (let i = 0; i < step; i++) sum += block[i]! ** 2;
        quarters[k]! += sum / step;
      }
      peak.end();
    }
    return { loudness: integrated(quarters), peak: peak.dbfs() };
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
