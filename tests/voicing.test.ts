import { describe, expect, it } from 'vitest';
import { compress, DEFAULT_OPTIONS } from '../src/dsp/compress';
import { fitError, logSpace, totalDb } from '../src/dsp/response';
import { NEUTRAL, voicingBands, VOICING_IDS, VOICING_RANGE, VOICING_STEP, type Voicing } from '../src/dsp/voicing';

const curve = (voicing: Partial<Voicing>) => {
  const bands = voicingBands({ ...NEUTRAL, ...voicing });
  return (freq: number) => totalDb(bands, freq);
};

describe('voicing', () => {
  it('adds nothing while every slider is centred', () => {
    expect(voicingBands(NEUTRAL)).toEqual([]);
  });

  it('tilts around 1 kHz without changing it', () => {
    const warm = curve({ warmth: 4 });
    expect(warm(1000)).toBeCloseTo(0, 9);
    expect(warm(40)).toBeGreaterThan(1.5);
    expect(warm(15000)).toBeLessThan(-1.5);
    const values = logSpace(20, 20000, 200).map(warm);
    expect(values.every((v, i) => i === 0 || v < values[i - 1]!)).toBe(true);
  });

  it('moves the region each slider is named after, in the direction it says', () => {
    expect(curve({ bass: 3 })(30)).toBeGreaterThan(2.5);
    expect(Math.abs(curve({ bass: 3 })(1000))).toBeLessThan(0.1);
    expect(curve({ treble: 3 })(16000)).toBeGreaterThan(2.5);
    expect(Math.abs(curve({ treble: 3 })(1000))).toBeLessThan(0.1);
    // Wider pulls 1 to 2 kHz down, closer pushes it up.
    expect(curve({ stage: 3 })(1500)).toBeCloseTo(-3, 9);
    expect(curve({ stage: -3 })(1500)).toBeCloseTo(3, 9);
  });

  it('cancels out when a slider moves to the opposite side', () => {
    for (const id of VOICING_IDS) {
      const up = curve({ [id]: 5 });
      const down = curve({ [id]: -5 });
      for (const f of logSpace(20, 20000, 50)) expect(up(f) + down(f)).toBeCloseTo(0, 9);
    }
  });

  it('keeps every single band inside the hardware limits over the whole range', () => {
    for (const id of VOICING_IDS)
      for (let v = -VOICING_RANGE; v <= VOICING_RANGE; v += VOICING_STEP) {
        if (v === 0) continue;
        const bands = voicingBands({ ...NEUTRAL, [id]: v });
        const result = compress(bands, DEFAULT_OPTIONS);
        expect(result.kind).toBe('unchanged');
        expect(fitError(bands, result.bands).max).toBeLessThan(0.06);
      }
  });

  it('survives compression together with corrections', () => {
    const bands = [
      { type: 'PK' as const, freq: 2900, gain: -4, q: 3 },
      { type: 'PK' as const, freq: 5500, gain: -5, q: 5 },
      { type: 'PK' as const, freq: 8200, gain: -4, q: 4 },
      ...voicingBands({ warmth: 3, bass: 4, treble: -2, stage: 2 }),
    ];
    const result = compress(bands, { ...DEFAULT_OPTIONS, count: 7 });
    expect(result.kind).toBe('fitted');
    expect(result.bands[result.keptShelf]).toMatchObject({ type: 'LSC', freq: 100, gain: 4 });
    expect(fitError(bands, result.bands, 30, 16000).max).toBeLessThan(0.5);
  });
});
