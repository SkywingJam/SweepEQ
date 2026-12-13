import { describe, expect, it } from 'vitest';
import type { Band } from '../src/dsp/bands';
import { compress, DEFAULT_OPTIONS, type CompressOptions, type Mode } from '../src/dsp/compress';
import { fitError, logSpace, totalDb } from '../src/dsp/response';

const pk = (freq: number, gain: number, q: number): Band => ({ type: 'PK', freq, gain, q });
const lsc = (freq: number, gain: number, q: number): Band => ({ type: 'LSC', freq, gain, q });
const options = (o: Partial<CompressOptions> = {}): CompressOptions => ({ ...DEFAULT_OPTIONS, ...o });

// Invented curves from a seeded generator. Nothing here was measured.
function synthetic(seed: number, count: number): Band[] {
  let state = seed;
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
  return [
    lsc(100, 4, 0.7),
    ...Array.from({ length: count - 1 }, (_, i) =>
      pk(60 * 200 ** ((i + random()) / count), random() * 12 - 8, 0.6 + random() * 6),
    ),
  ];
}

const steps = (value: number, size: number) => Math.abs(value / size - Math.round(value / size));

describe('compress', () => {
  const hardwareCases = (['balanced', 'peaks', 'tone'] as const).flatMap((mode) =>
    [2, 5, 10].flatMap((count) => [3, 12, 24].map((size) => ({ mode, count, size }))),
  );
  it.each(hardwareCases)('respects hardware limits for $mode, $size into $count bands', ({ mode, count, size }) => {
    const { bands } = compress(synthetic(size * 7 + count, size), options({ mode, count }));
    expect(bands.length).toBeGreaterThan(0);
    expect(bands.length).toBeLessThanOrEqual(count);
    for (const b of bands) {
      expect(Math.abs(b.gain)).toBeLessThanOrEqual(6);
      expect(b.gain).not.toBe(0);
      expect(Number.isInteger(b.freq)).toBe(true);
      expect(steps(b.gain, 0.1)).toBeLessThan(1e-9);
      expect(steps(b.q, 0.01)).toBeLessThan(1e-9);
      expect(b.q).toBeGreaterThanOrEqual(0.25);
      expect(b.q).toBeLessThanOrEqual(b.type === 'PK' ? 8 : 0.71);
      expect(b.freq).toBeGreaterThanOrEqual(20);
      expect(b.freq).toBeLessThan(18000);
    }
  });

  it('recovers a curve that fewer bands can describe exactly', () => {
    // Approximate each pair with one band at the same center frequency.
    const input = [pk(300, 1.5, 1), pk(300, 1.5, 1), pk(6000, -2, 3), pk(6000, -2, 3)];
    const result = compress(input, options({ count: 2 }));
    expect(result.kind).toBe('fitted');
    expect(result.bands).toHaveLength(2);
    expect(fitError(input, result.bands).max).toBeLessThan(0.5);
  });

  it('gets closer with more bands', () => {
    const input = synthetic(5, 16);
    const rms = [3, 5, 10].map((count) => fitError(input, compress(input, options({ count })).bands).rms);
    expect(rms[1]).toBeLessThan(rms[0]!);
    expect(rms[2]).toBeLessThan(rms[1]!);
    expect(rms[2]).toBeLessThan(0.6);
  });

  it('leaves less of a narrow peak behind in peak control than in tone mode', () => {
    const input = [pk(150, 4, 0.6), pk(700, -3, 0.7), pk(1800, 3, 1), pk(5500, -6, 6), pk(7500, -6, 7), pk(10000, 3, 1)];
    const leftOver = (mode: Mode) => {
      const { bands } = compress(input, options({ count: 3, mode }));
      return Math.max(...logSpace(3000, 12000, 400).map((f) => totalDb(bands, f) - totalDb(input, f)));
    };
    expect(leftOver('peaks')).toBeLessThan(leftOver('tone'));
  });

  it('carries over a low shelf that fits the limits, rounded to device steps', () => {
    const input = [pk(3000, -3, 2), lsc(104.6, 4.27, 0.708), ...synthetic(9, 10).slice(1)];
    const limited = compress(input, options());
    expect(limited.keptShelf).toBe(0);
    expect(limited.bands[0]).toEqual(lsc(105, 4.3, 0.71));
    const free = compress(input, options({ limit: false }));
    expect(free.bands[0]).toEqual(lsc(104.6, 4.27, 0.71));
  });

  it('refits a low shelf that breaks the limits', () => {
    const input = [lsc(100, 9, 0.7), ...synthetic(3, 8).slice(1)];
    const limited = compress(input, options());
    expect(limited.keptShelf).toBe(-1);
    expect(limited.bands.every((b) => b.type === 'PK')).toBe(true);
    expect(compress(input, options({ limit: false })).bands[0]).toEqual(lsc(100, 9, 0.7));
  });

  it('leaves an EQ alone that already fits', () => {
    const input = [pk(4000, -3, 2), lsc(100, 4, 0.7), { type: 'HSC', freq: 9000, gain: -2, q: 0.7 } as Band];
    const result = compress(input, options());
    expect(result.kind).toBe('unchanged');
    expect(result.bands).toEqual([input[1], input[0], input[2]]);
  });

  it('fits again when a short EQ breaks the ±6 dB limit', () => {
    const input = [pk(3000, -9, 2)];
    const result = compress(input, options());
    expect(result.kind).toBe('fitted');
    expect(result.bands.every((b) => Math.abs(b.gain) <= 6)).toBe(true);
    expect(fitError(input, result.bands).max).toBeLessThan(1);
  });

  it('reports flat curves, including bands that cancel out', () => {
    for (const input of [[], [pk(1000, 0, 1)], [pk(1000, 3, 1), pk(1000, -3, 1)]]) {
      expect(compress(input, options())).toEqual({ bands: [], keptShelf: -1, kind: 'flat' });
    }
  });

  it('copes with the edges of the accepted input', () => {
    const extreme = [pk(5, 40, 0.05), pk(23000, -40, 100), pk(20, 10, 1), pk(20000, 10, 1), lsc(5, 3, 0.7), pk(1000, -20, 30)];
    for (const limit of [true, false]) {
      const { bands } = compress(extreme, options({ limit }));
      expect(bands.length).toBeGreaterThan(0);
      expect(bands.every((b) => Number.isFinite(b.freq + b.gain + b.q))).toBe(true);
    }
  });

  it('rejects band counts outside 2 to 10', () => {
    for (const count of [0, 1, 11, NaN]) {
      expect(() => compress([pk(1000, 3, 1)], options({ count }))).toThrow(RangeError);
    }
  });

  it('finishes the largest job well inside the timeout', () => {
    const start = performance.now();
    compress(synthetic(11, 64), options({ count: 10 }));
    expect(performance.now() - start).toBeLessThan(10000);
  });
});
