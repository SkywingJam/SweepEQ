import { describe, expect, it } from 'vitest';
import { pinkNoise } from '../src/audio/noise';
import { bandDb } from '../src/dsp/response';
import { addsSecondPeak, buildTargets, groupMarkers, looksNested, type Marker, type MarkerType } from '../src/lib/annotations';
import { averageBands, randomStart, shuffled } from '../src/lib/blind';
import { freqToPos, posToFreq, regionOf } from '../src/lib/freq';

const marks = (...list: [MarkerType, number][]): Marker[] => list.map(([type, freq], id) => ({ id, type, freq }));

describe('frequency axis', () => {
  it('is logarithmic, reversible and clamped', () => {
    expect(freqToPos(20)).toBe(0);
    expect(freqToPos(20000)).toBe(1);
    expect(posToFreq(0.5)).toBeCloseTo(Math.sqrt(20 * 20000), 6);
    for (const f of [20, 63, 1000, 17321]) expect(posToFreq(freqToPos(f))).toBeCloseTo(f, 6);
    expect([freqToPos(1), posToFreq(2)]).toEqual([0, 20000]);
    expect([regionOf(20), regionOf(999), regionOf(20000)]).toEqual(['sub', 'mid', 'air']);
  });
});

describe('marks', () => {
  it('groups markers by frequency, whatever the order they were placed in', () => {
    const groups = groupMarkers(marks(['end', 4000], ['peak', 8000], ['start', 2000], ['peak', 3000], ['peak', 9000]));
    expect(groups.map((g) => [g.start?.freq, g.peak?.freq, g.end?.freq])).toEqual([
      [2000, 3000, 4000],
      [undefined, 8000, undefined],
      [undefined, 9000, undefined],
    ]);
  });

  it('turns a region without a peak into a filter at its geometric centre', () => {
    const built = buildTargets(marks(['start', 1000], ['end', 4000]));
    expect(built).toEqual({ ok: true, targets: [{ freq: 2000, q: 0.67 }] });
  });

  it('follows the steeper side when the peak is off centre', () => {
    const built = buildTargets(marks(['start', 2000], ['peak', 3600], ['end', 4000]));
    const ratio = 4000 / 3600;
    expect(built).toEqual({ ok: true, targets: [{ freq: 3600, q: Number((1 / (ratio - 1 / ratio)).toFixed(2)) }] });
  });

  it('gives a lone peak a narrow filter and keeps Q within 0.1 to 10', () => {
    expect(buildTargets(marks(['peak', 5000]))).toEqual({ ok: true, targets: [{ freq: 5000, q: 6 }] });
    expect(buildTargets(marks(['start', 5000], ['end', 5001]))).toMatchObject({ targets: [{ q: 10 }] });
    const wide = buildTargets(marks(['start', 20], ['end', 20000]));
    expect(wide.ok && wide.targets[0]!.q).toBe(0.1);
    expect(buildTargets([])).toEqual({ ok: true, targets: [] });
  });

  it('points at the mark that needs attention', () => {
    const failure = (...list: [MarkerType, number][]) => buildTargets(marks(...list));
    expect(failure(['start', 100])).toEqual({ ok: false, error: 'incomplete', index: 0 });
    expect(failure(['peak', 50], ['start', 100], ['start', 200], ['end', 300])).toEqual({ ok: false, error: 'incomplete', index: 1 });
    expect(failure(['start', 100], ['end', 100])).toEqual({ ok: false, error: 'order', index: 0 });
    expect(failure(['start', 100], ['peak', 100], ['end', 200])).toEqual({ ok: false, error: 'bounds', index: 0 });
  });

  it('warns about unbalanced regions and a second peak', () => {
    expect(looksNested(marks(['start', 100], ['start', 200], ['end', 300]))).toBe(true);
    expect(looksNested(marks(['start', 100], ['end', 200], ['start', 300], ['end', 400]))).toBe(false);
    const region = marks(['start', 100], ['peak', 150], ['end', 200]);
    expect(addsSecondPeak(region, 'peak', 180)).toBe(true);
    expect(addsSecondPeak(region, 'peak', 300)).toBe(false);
    expect(addsSecondPeak(marks(['start', 100], ['peak', 150], ['peak', 180]), 'end', 200)).toBe(true);
  });
});

describe('blind tuning', () => {
  it('visits every peak once from a start between -3 and 3 dB', () => {
    for (let i = 0; i < 50; i++) {
      expect(shuffled(6).sort()).toEqual([0, 1, 2, 3, 4, 5]);
      expect(Math.abs(randomStart())).toBeLessThanOrEqual(3);
    }
    expect(shuffled(4, () => 0)).not.toEqual([0, 1, 2, 3]);
  });

  it('averages the passes', () => {
    const bands = averageBands([{ freq: 3000, q: 2 }], [[-4], [-5], [-4.5]]);
    expect(bands).toEqual([{ type: 'PK', freq: 3000, q: 2, gain: -4.5 }]);
    expect(bandDb(bands[0]!, 3000)).toBeCloseTo(-4.5, 9);
  });
});

it('generates pink noise that loops without a jump and stays below full scale', () => {
  let state = 3;
  const samples = pinkNoise(48000, () => (state = (state * 16807) % 2147483647) / 2147483647);
  const step = (a: number, b: number) => Math.abs(samples[a]! - samples[b]!);
  const largest = Math.max(...Array.from({ length: 48000 }, (_, i) => step(i + 5000, i + 5001)));
  expect(samples).toHaveLength(240000);
  expect(step(samples.length - 1, 0)).toBeLessThanOrEqual(largest);
  expect(samples.every((s) => Math.abs(s) < 1)).toBe(true);
  // Pink noise carries equal power per octave, so it falls about 3 dB each octave.
  const power = (from: number) => {
    let total = 0;
    for (let k = 0; k < 24; k++) {
      const w = (2 * Math.PI * from * 2 ** (k / 24)) / 48000;
      let re = 0;
      let im = 0;
      for (let n = 0; n < 48000; n++) {
        re += samples[n]! * Math.cos(w * n);
        im += samples[n]! * Math.sin(w * n);
      }
      total += re * re + im * im;
    }
    return 10 * Math.log10(total);
  };
  const slope = (power(400) - power(6400)) / 4;
  expect(slope).toBeGreaterThan(2);
  expect(slope).toBeLessThan(4);
});
