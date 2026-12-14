// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { cutLoop } from '../src/audio/loop';
import type { Band } from '../src/dsp/bands';
import { bandSection, cascade, sections, type Section } from '../src/dsp/biquad';
import { CEILING_DB, kWeighting, matchLevels, measure } from '../src/dsp/loudness';
import { bandDb } from '../src/dsp/response';

const db = (value: number) => 10 ** (value / 20);
const sine = (freq: number, level: number, seconds: number, rate: number, phase = 0) =>
  Float32Array.from({ length: seconds * rate }, (_, i) => db(level) * Math.sin((2 * Math.PI * freq * i) / rate + phase));
const join = (...parts: Float32Array[]) => Float32Array.from(parts.flatMap((part) => [...part]));
const loudness = (channels: Float32Array[], rate: number) => measure(channels, rate, [[]], false)[0]!.loudness;
const truePeak = (channels: Float32Array[]) => measure(channels, 48000, [[]], false)[0]!.peak;
/** The audio after the bands, first settled on its own end when it loops. */
const filtered = (samples: Float32Array, chain: Section[], settle: number) => {
  const run = cascade(chain);
  if (settle) run(samples.slice(-settle));
  const out = samples.slice();
  run(out);
  return out;
};
const sectionDb = ({ b, a }: Section, freq: number, rate: number) => {
  const w = (2 * Math.PI * freq) / rate;
  const power = (p: number[]) =>
    (p[0]! + p[1]! * Math.cos(w) + p[2]! * Math.cos(2 * w)) ** 2 + (p[1]! * Math.sin(w) + p[2]! * Math.sin(2 * w)) ** 2;
  return 10 * Math.log10(power(b) / power(a));
};

describe('filters', () => {
  const bands: Band[] = [
    { type: 'PK', freq: 3000, gain: -7, q: 4 },
    { type: 'LSC', freq: 1000, gain: 3, q: 0.3 },
    { type: 'HSC', freq: 8000, gain: -5, q: 0.7 },
  ];
  it.each([44100, 48000, 96000])('match the drawn curve at %i Hz, shelves with their own Q included', (rate) => {
    for (const band of bands) {
      for (const freq of [20, 100, 900, 3000, 8000, 19000]) {
        expect(sectionDb(bandSection(band, rate), freq, rate)).toBeCloseTo(bandDb(band, freq, rate), 5);
      }
    }
    // The curve has to notice a wrong Q, or the comparison above means nothing.
    const wrong = bandSection({ ...bands[1]!, q: 0.7071 }, rate);
    expect(Math.abs(sectionDb(wrong, 300, rate) - bandDb(bands[1]!, 300, rate))).toBeGreaterThan(0.3);
  });

  it('stay stable for a band above half the sample rate', () => {
    const { a } = bandSection({ type: 'PK', freq: 23000, gain: 12, q: 1 }, 44100);
    expect(Math.abs(a[2])).toBeLessThan(1);
    expect(Math.abs(a[1])).toBeLessThan(1 + a[2]);
  });

  it('leave out bands that do nothing, and settle on the end of the loop', () => {
    expect(sections([{ type: 'PK', freq: 1000, gain: 0, q: 1 }], 48000)).toEqual([]);
    // A whole number of cycles: the loop already is the steady state, so both ends have to meet.
    const loop = sine(100, -6, 1, 8000);
    const chain = sections([{ type: 'LSC', freq: 200, gain: 9, q: 0.7 }], 8000);
    const settled = filtered(loop, chain, 4000);
    const twice = filtered(join(loop, loop), chain, 0).slice(8000);
    expect(Math.max(...settled.map((x, i) => Math.abs(x - twice[i]!)))).toBeLessThan(1e-4);
    const cold = filtered(loop, chain, 0);
    expect(Math.max(...cold.map((x, i) => Math.abs(x - twice[i]!)))).toBeGreaterThan(1e-2);
  });
});

describe('loudness', () => {
  it('has the weighting that BS.1770 lists for 48 kHz', () => {
    const [shelf, pass] = kWeighting(48000);
    const listed = [
      [shelf!.b, [1.53512485958697, -2.69169618940638, 1.19839281085285]],
      [shelf!.a, [1, -1.69065929318241, 0.73248077421585]],
      [pass!.a, [1, -1.99004745483398, 0.99007225036621]],
    ] as const;
    for (const [ours, theirs] of listed) ours.forEach((x, i) => expect(x).toBeCloseTo(theirs[i]!, 6));
  });

  // EBU Tech 3341: a stereo 1 kHz tone at -23 dBFS reads -23 LUFS.
  it.each([44100, 48000, 96000])('reads a reference tone at %i Hz', (rate) => {
    const tone = sine(1000, -23, 5, rate);
    expect(loudness([tone, tone], rate)).toBeCloseTo(-23, 1);
    expect(loudness([tone], rate)).toBeCloseTo(-26.01, 1);
  });

  it('keeps quiet passages out with the relative gate', () => {
    // EBU Tech 3341 case 3, shortened: without the gate this would read about 1.2 LU lower.
    const rate = 48000;
    const tone = join(sine(1000, -36, 3, rate), sine(1000, -23, 18, rate), sine(1000, -36, 3, rate));
    expect(Math.abs(loudness([tone, tone], rate) + 23)).toBeLessThan(0.1);
    expect(loudness([new Float32Array(rate * 2)], rate)).toBe(-Infinity);
  });

  it('finds the peak between two samples', () => {
    // A quarter of the sample rate at 45 degrees: every sample sits 3 dB below the real top.
    const tone = sine(12000, 0, 1, 48000, Math.PI / 4);
    expect(20 * Math.log10(Math.max(...tone))).toBeCloseTo(-3.01, 1);
    expect(truePeak([tone.subarray(100, 40000)])).toBeCloseTo(0, 0);
    expect(truePeak([sine(997, -6, 1, 48000)])).toBeCloseTo(-6, 1);
  });

  it('gives the same answer however the audio falls into blocks', () => {
    const rate = 8000;
    const burst = sine(2000, -1, 1, rate, Math.PI / 4).subarray(0, 40);
    // Around the 800 sample blocks, and at the very end of the audio.
    for (const at of [780, 800, 1580, 3961]) {
      const audio = new Float32Array(4001);
      audio.set(burst, at);
      const shifted = new Float32Array(4001);
      shifted.set(burst, 300);
      const [here, there] = [audio, shifted].map((x) => measure([x], rate, [[]], false)[0]!.peak);
      expect(Math.abs(here! - there!)).toBeLessThan(0.05);
    }
  });

  it('settles a loop on its end, and starts a song from silence', () => {
    // This filter needs more than a second to swell, so only the loop gets near the full 12 dB.
    const rate = 8000;
    const audio = sine(20, -12, 1, rate);
    const slow: Band[] = [{ type: 'PK', freq: 20, gain: 12, q: 20 }];
    const [loop, song] = [true, false].map((loops) => measure([audio], rate, [slow], loops)[0]!.peak);
    expect(loop).toBeCloseTo(0, 0);
    expect(loop! - song!).toBeGreaterThan(0.5);
  });

  it('skips only what cannot be the peak', () => {
    const quiet = sine(12000, -20, 1, 48000, Math.PI / 4);
    quiet.set(sine(12000, -2, 1, 48000, Math.PI / 4).subarray(0, 400), 30000);
    expect(truePeak([quiet])).toBeGreaterThan(-2.4);
  });
});

describe('matching', () => {
  const rate = 48000;
  const bands: Band[] = [{ type: 'LSC', freq: 150, gain: 9, q: 0.7 }];
  const song = (level: number) => {
    const low = sine(70, level - 8, 4, rate);
    return Float32Array.from(sine(1500, level - 8, 4, rate), (x, i) => x + low[i]!);
  };

  it('brings versions to one loudness without raising the original', () => {
    for (const level of [0, -30]) {
      const audio = song(level);
      const versions: Band[][] = [[], bands, [{ type: 'PK', freq: 1500, gain: -10, q: 1 }]];
      const levels = matchLevels(measure([audio], rate, versions, true));
      expect(levels.gains[0]).toBeLessThanOrEqual(0);
      const after = versions.map((list, i) =>
        filtered(audio, sections(list, rate), rate).map((x) => x * db(levels.gains[i]!)),
      );
      for (const x of after) {
        expect(loudness([x], rate)).toBeCloseTo(levels.target!, 1);
        expect(truePeak([x])).toBeLessThanOrEqual(CEILING_DB + 0.05);
      }
    }
  });

  it('makes everything quieter when one version needs room', () => {
    const before = { loudness: -10, peak: -0.1 };
    const levels = matchLevels([before, { loudness: -6, peak: 7 }]);
    expect(levels.gains).toEqual([-4, -8]);
    expect(levels.target).toBe(-14);
    expect(levels.peak).toBe(-1);
  });

  it('gives up on silence but still keeps the room', () => {
    const levels = matchLevels([{ loudness: -Infinity, peak: 0 }, { loudness: -Infinity, peak: 3 }]);
    expect(levels).toEqual({ gains: [-4, -4], target: null, peak: -1 });
    expect(matchLevels([{ loudness: -Infinity, peak: -Infinity }]).gains).toEqual([0]);
  });
});

describe('cutLoop', () => {
  const rate = 8000;
  const jump = (x: Float32Array) => Math.abs(x[0]! - x.at(-1)!);
  const track = sine(91.7, -6, 4, rate, 1);
  it.each([[0.5, 1.77], [0, 4], [2.3, 4], [0, 1.03]])('joins %d s to %d s without a step', (from, to) => {
    const loop = cutLoop(track, rate, from, to);
    expect(loop).toHaveLength(Math.round(to * rate) - Math.round(from * rate));
    const steepest = db(-6) * 2 * Math.PI * (91.7 / rate) * 1.05;
    expect(jump(loop)).toBeLessThan(steepest);
  });
  it('would notice a plain cut, and leaves the track alone', () => {
    const copy = track.slice();
    expect(jump(track.slice(0.5 * rate, 1.77 * rate))).toBeGreaterThan(0.1);
    cutLoop(track, rate, 0, 4);
    expect(track).toEqual(copy);
  });
});
