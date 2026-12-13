// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  answer,
  canAnswer,
  chanceOf,
  formatSeed,
  hear,
  isOver,
  needed,
  parseSeed,
  resultOf,
  startTest,
  stopTest,
  trialOrder,
  TRIAL_COUNTS,
  versionOf,
  type BlindTest,
} from '../src/lib/blindtest';

const pair = ['original', 'voiced'] as const;
const all = (test: BlindTest) => (['a', 'b', 'x'] as const).reduce(hear, test);

describe('order', () => {
  it('repeats for the same code and differs for another', () => {
    expect(trialOrder(7, 20)).toEqual(trialOrder(7, 20));
    expect(trialOrder(7, 8)).toEqual(trialOrder(7, 20).slice(0, 8));
    expect(new Set(Array.from({ length: 200 }, (_, seed) => trialOrder(seed, 20).join(''))).size).toBeGreaterThan(195);
  });

  it('is a fair coin at every place, and independent from one trial to the next', () => {
    const runs = 20000;
    const ones = Array<number>(20).fill(0);
    let repeats = 0;
    for (let seed = 0; seed < runs; seed++) {
      const order = trialOrder(seed * 7919, 20);
      order.forEach((side, i) => {
        ones[i]! += side;
        if (i > 0 && side === order[i - 1]) repeats++;
      });
    }
    // Five standard errors around one half.
    for (const count of ones) expect(Math.abs(count / runs - 0.5)).toBeLessThan(0.018);
    expect(Math.abs(repeats / (runs * 19) - 0.5)).toBeLessThan(0.005);
  });

  it('writes and reads its code', () => {
    for (const seed of [0, 1, 0xabc, 0xffffffff]) expect(parseSeed(formatSeed(seed))).toBe(seed);
    expect(parseSeed(' b393-56d1 ')).toBe(0xb39356d1);
    for (const bad of ['', 'xyz', '123456789']) expect(parseSeed(bad)).toBeNull();
  });
});

describe('a run', () => {
  it('plays X as the drawn version and A and B as named', () => {
    let test = startTest('abx', pair, 8, 3);
    for (let i = 0; i < 8; i++) {
      expect([versionOf(test, 'a'), versionOf(test, 'b')]).toEqual([...pair]);
      expect(versionOf(test, 'x')).toBe(pair[test.order[i]!]);
      test = answer(all(test), versionOf(test, 'x') === pair[0] ? 'a' : 'b');
    }
    expect(isOver(test)).toBe(true);
    expect(resultOf(test)).toMatchObject({ right: 8, done: 8, clear: true, chance: 1 / 256 });
  });

  it('credits the version behind the button in A/B', () => {
    let test = startTest('ab', pair, 12, 5);
    expect(new Set(test.order).size).toBe(2);
    for (let i = 0; i < 12; i++) {
      expect(new Set([versionOf(test, 'a'), versionOf(test, 'b')]).size).toBe(2);
      test = answer(all(test), i < 2 ? null : versionOf(test, 'a') === 'voiced' ? 'a' : 'b');
    }
    const result = resultOf(test);
    expect(result).toMatchObject({ votes: [0, 10], ties: 2, clear: true });
    expect(result.chance).toBeCloseTo(2 / 1024);
  });

  it('takes no answer before the sound was heard, and starts each trial unheard', () => {
    const abx = startTest('abx', pair, 8, 1);
    expect(answer(hear(abx, 'a'), 'a').answers).toEqual([]);
    const next = answer(hear(abx, 'x'), 'a');
    expect(next).toMatchObject({ answers: [0], heard: [], slot: 'a' });
    expect(canAnswer(next)).toBe(false);
    expect(answer(all(abx), null).answers).toEqual([]);
    const ab = startTest('ab', pair, 8, 1);
    expect(canAnswer(hear(ab, 'a'))).toBe(false);
    expect(canAnswer(hear(hear(ab, 'a'), 'b'))).toBe(true);
  });

  it('draws no conclusion from a run that was stopped', () => {
    let test = startTest('abx', pair, 8, 9);
    for (let i = 0; i < 6; i++) test = answer(all(test), versionOf(test, 'x') === pair[0] ? 'a' : 'b');
    const result = resultOf(stopTest(test));
    expect(result).toMatchObject({ right: 6, done: 6, planned: 8, chance: null, clear: false });
    expect(canAnswer(all(stopTest(test)))).toBe(false);
  });
});

describe('statistics', () => {
  it('matches binomial tables', () => {
    expect(chanceOf(0, 0)).toBe(1);
    expect(chanceOf(12, 16)).toBeCloseTo(0.0384, 4);
    expect(chanceOf(11, 16)).toBeCloseTo(0.1051, 4);
    expect(TRIAL_COUNTS.map(needed)).toEqual([7, 10, 12, 15]);
  });

  it('calls a guesser clear no more often than it promises, and a listener nearly always', () => {
    const clear = (kind: 'ab' | 'abx', skill: number) => {
      let count = 0;
      const runs = 4000;
      let state = 99;
      const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
      for (let seed = 0; seed < runs; seed++) {
        let test = startTest(kind, pair, 16, seed * 104729);
        for (let i = 0; i < 16; i++) {
          const truth = kind === 'abx' ? versionOf(test, 'x') === pair[0] : versionOf(test, 'a') === pair[0];
          test = answer(all(test), (random() < skill ? truth : !truth) ? 'a' : 'b');
        }
        if (resultOf(test).clear) count++;
      }
      return count / runs;
    };
    expect(clear('abx', 0.5)).toBeGreaterThan(0.02);
    expect(clear('abx', 0.5)).toBeLessThan(0.05);
    expect(clear('ab', 0.5)).toBeLessThan(0.05);
    expect(clear('abx', 0.95)).toBeGreaterThan(0.95);
  });
});
