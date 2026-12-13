import { describe, expect, it } from 'vitest';
import { EMPTY, readSaved, type Saved } from '../src/lib/store';

const full: Saved = {
  markers: [
    { id: 1, type: 'start', freq: 2000 },
    { id: 2, type: 'peak', freq: 3000 },
    { id: 3, type: 'end', freq: 4000 },
  ],
  targets: [{ freq: 3000, q: 1.2 }],
  passes: [[-4], [-5]],
  voicing: { warmth: 1, bass: -2.5, treble: 0, stage: 6 },
  text: 'Filter 1: ON PK Fc 1000 Hz Gain -3 dB Q 1',
  source: 'paste',
  options: { count: 7, mode: 'tone', limit: false },
  limited: false,
  job: {
    key: 'PK,1000,-3,1',
    options: { count: 5, mode: 'balanced', limit: true },
    result: { bands: [{ type: 'PK', freq: 1000, gain: -3, q: 1 }], keptShelf: -1, kind: 'unchanged' },
  },
  step: 'slots',
};
const raw = (data: object) => JSON.stringify({ v: 1, ...data });

describe('stored progress', () => {
  it('reads back what was written', () => {
    expect(readSaved(raw(full))).toEqual(full);
  });

  it('starts empty from nothing, broken JSON or another version', () => {
    for (const text of [null, '', '{', 'null', '"text"', '[]', '42', raw({}).replace('"v":1', '"v":2')]) {
      expect(readSaved(text)).toEqual(EMPTY);
    }
  });

  it('drops each field that does not fit and keeps the rest', () => {
    const cases: [Partial<Record<keyof Saved, unknown>>, keyof Saved][] = [
      [{ markers: [{ id: 1, type: 'peak', freq: 30000 }] }, 'markers'],
      [{ markers: [{ id: 1, type: 'peak', freq: 300 }, { id: 1, type: 'end', freq: 400 }] }, 'markers'],
      [{ markers: [{ id: 0.5, type: 'peak', freq: 300 }] }, 'markers'],
      [{ markers: [{ id: 1, type: 'dip', freq: 300 }] }, 'markers'],
      [{ markers: Array.from({ length: 301 }, (_, i) => ({ id: i + 1, type: 'peak', freq: 300 })) }, 'markers'],
      [{ targets: [{ freq: 3000, q: 50 }] }, 'targets'],
      [{ passes: [[-4, -4]] }, 'passes'],
      [{ passes: [[-40]] }, 'passes'],
      [{ passes: [['-4']] }, 'passes'],
      [{ voicing: { warmth: 1, bass: 0, treble: 0 } }, 'voicing'],
      [{ voicing: { warmth: Infinity, bass: 0, treble: 0, stage: 0 } }, 'voicing'],
      [{ text: 7 }, 'text'],
      [{ text: 'x'.repeat(200_001) }, 'text'],
      [{ source: 'microphone' }, 'source'],
      [{ options: { count: 11, mode: 'tone', limit: false } }, 'options'],
      [{ options: { count: 4.5, mode: 'tone', limit: false } }, 'options'],
      [{ options: { count: 4, mode: 'loud', limit: false } }, 'options'],
      [{ limited: 'yes' }, 'limited'],
      [{ job: { ...full.job, result: { ...full.job!.result, keptShelf: 3 } } }, 'job'],
      [{ job: { ...full.job, result: { ...full.job!.result, kind: 'magic' } } }, 'job'],
      [{ job: { ...full.job, result: { ...full.job!.result, bands: [{ type: 'BP', freq: 1000, gain: 1, q: 1 }] } } }, 'job'],
      [{ job: { ...full.job, options: null } }, 'job'],
      [{ step: '__proto__' }, 'step'],
    ];
    for (const [change, field] of cases) {
      const read = readSaved(raw({ ...full, ...change }));
      expect(read[field], JSON.stringify(change).slice(0, 80)).toEqual(EMPTY[field]);
      const others = Object.keys(full).filter((key) => key !== field && !(field === 'targets' && key === 'passes'));
      for (const key of others) expect(read[key as keyof Saved], `${field} → ${key}`).toEqual(full[key as keyof Saved]);
    }
  });

  it('drops passes that no longer match the targets', () => {
    const read = readSaved(raw({ ...full, targets: [{ freq: 3000, q: 1 }, { freq: 5000, q: 6 }] }));
    expect(read.passes).toEqual([]);
  });
});
