import { describe, expect, it } from 'vitest';
import type { Band } from '../src/dsp/bands';
import { bandDb, fitError, logSpace, peakBoost, suggestedPreamp, totalDb } from '../src/dsp/response';

/** Audio EQ Cookbook coefficients evaluated at z = e^jw, written independently of the app. */
function cookbookDb({ type, freq, gain, q }: Band, f: number, sr = 48000): number {
  const A = 10 ** (gain / 40);
  const w0 = (2 * Math.PI * freq) / sr;
  const c = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * q);
  const s = 2 * Math.sqrt(A) * alpha;
  let b: number[];
  let a: number[];
  if (type === 'PK') {
    b = [1 + alpha * A, -2 * c, 1 - alpha * A];
    a = [1 + alpha / A, -2 * c, 1 - alpha / A];
  } else {
    const k = type === 'LSC' ? 1 : -1;
    b = [A * (A + 1 - k * (A - 1) * c + s), k * 2 * A * (A - 1 - k * (A + 1) * c), A * (A + 1 - k * (A - 1) * c - s)];
    a = [A + 1 + k * (A - 1) * c + s, k * -2 * (A - 1 + k * (A + 1) * c), A + 1 + k * (A - 1) * c - s];
  }
  const w = (2 * Math.PI * f) / sr;
  const power = (p: number[]) => {
    const re = p[0]! + p[1]! * Math.cos(w) + p[2]! * Math.cos(2 * w);
    const im = p[1]! * Math.sin(w) + p[2]! * Math.sin(2 * w);
    return re * re + im * im;
  };
  return 10 * Math.log10(power(b) / power(a));
}

describe('band response', () => {
  it('matches the cookbook filters', () => {
    for (const type of ['PK', 'LSC', 'HSC'] as const)
      for (const freq of [30, 105, 1000, 8000, 16000])
        for (const gain of [-12, -0.5, 6])
          for (const q of [0.25, 0.71, 8]) {
            const band = { type, freq, gain, q };
            for (const f of logSpace(20, 20000, 60)) {
              expect(Math.abs(bandDb(band, f) - cookbookDb(band, f)), JSON.stringify({ band, f })).toBeLessThan(1e-5);
            }
          }
  });

  it('reaches the stated gain at a peak, half of it at a shelf corner, and all of it on the shelf', () => {
    expect(bandDb({ type: 'PK', freq: 3000, gain: -4, q: 2 }, 3000)).toBeCloseTo(-4, 9);
    expect(bandDb({ type: 'LSC', freq: 100, gain: 6, q: 0.7 }, 100)).toBeCloseTo(3, 9);
    expect(bandDb({ type: 'LSC', freq: 100, gain: 6, q: 0.7 }, 1)).toBeCloseTo(6, 3);
    expect(bandDb({ type: 'HSC', freq: 4000, gain: 6, q: 0.7 }, 23000)).toBeCloseTo(6, 1);
  });
});

describe('headroom', () => {
  it('leaves at least 0.1 dB above the loudest point', () => {
    const sets: Band[][] = [
      [{ type: 'PK', freq: 3137, gain: 5, q: 40 }],
      [
        { type: 'PK', freq: 1000, gain: 4, q: 1 },
        { type: 'PK', freq: 1200, gain: 4, q: 1 },
      ],
      [{ type: 'LSC', freq: 60, gain: 5.95, q: 0.71 }],
      [{ type: 'HSC', freq: 12000, gain: 3, q: 1.5 }],
    ];
    for (const bands of sets) {
      const truth = Math.max(...logSpace(1, 23990, 60000).map((f) => totalDb(bands, f)));
      expect(peakBoost(bands)).toBeGreaterThan(truth - 1e-3);
      const headroom = -suggestedPreamp(bands) - truth;
      expect(headroom).toBeGreaterThanOrEqual(0.099);
      expect(headroom).toBeLessThan(0.21);
    }
  });

  it('needs no preamp when nothing is boosted', () => {
    expect(suggestedPreamp([])).toBe(0);
    expect(suggestedPreamp([{ type: 'PK', freq: 1000, gain: -5, q: 1 }])).toBe(0);
  });
});

it('measures how far two curves are apart', () => {
  const a: Band[] = [{ type: 'PK', freq: 1000, gain: 3, q: 2 }];
  expect(fitError(a, a)).toMatchObject({ rms: 0, max: 0 });
  const error = fitError(a, []);
  expect(error.max).toBeCloseTo(3, 2);
  expect(Math.abs(error.maxFreq - 1000)).toBeLessThan(10);
});
