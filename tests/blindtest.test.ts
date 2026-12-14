// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  answer,
  canAnswer,
  chanceOf,
  drawOrder,
  hear,
  isOver,
  memberOf,
  resultOf,
  ROUNDS,
  startTest,
  stopTest,
  type BlindTest,
  type Member,
} from '../src/lib/blindtest';

const both = (test: BlindTest) => hear(hear(test, 'a'), 'b');
/** Runs a test with a wish for each round: a member, or null for no preference. */
const run = (wishes: (Member | null)[], order = drawOrder()) =>
  wishes.reduce<BlindTest>((test, wish) => {
    const heard = both(test);
    return answer(heard, wish === null ? null : memberOf(heard, 'a') === wish ? 'a' : 'b');
  }, startTest(order));
const votes = (first: number, second: number): (Member | null)[] => [
  ...Array<Member>(first).fill(0),
  ...Array<Member>(second).fill(1),
  ...Array<null>(ROUNDS - first - second).fill(null),
];

describe('a blind test', () => {
  it('tosses a fair coin for every round', () => {
    const runs = 5000;
    const ones = Array<number>(ROUNDS).fill(0);
    for (let i = 0; i < runs; i++) drawOrder().forEach((member, round) => (ones[round]! += member));
    // Five standard errors around one half.
    for (const count of ones) expect(Math.abs(count / runs - 0.5)).toBeLessThan(0.036);
  });

  it('plays one member on each button, and credits the one behind the button', () => {
    const test = startTest([1, 0, 0, 1, 0, 1, 1, 0]);
    expect([memberOf(test, 'a'), memberOf(test, 'b')]).toEqual([1, 0]);
    const next = answer(both(test), 'a');
    expect(next).toMatchObject({ answers: [1], heard: [], slot: 'a' });
    expect([memberOf(next, 'a'), memberOf(next, 'b')]).toEqual([0, 1]);
    expect(resultOf(run(votes(1, 6))).votes).toEqual([1, 6]);
    expect(resultOf(run(votes(1, 6))).ties).toBe(1);
  });

  it('takes no answer before both were heard', () => {
    const test = startTest();
    expect(canAnswer(hear(test, 'b'))).toBe(false);
    expect(answer(hear(test, 'a'), 'a').answers).toEqual([]);
    expect(canAnswer(both(test))).toBe(true);
    expect(isOver(run(votes(4, 4)))).toBe(true);
  });

  it('calls seven of eight a preference, six of eight not', () => {
    const winner = (a: number, b: number) => resultOf(run(votes(a, b))).winner;
    expect([winner(8, 0), winner(7, 1), winner(1, 7), winner(5, 0)]).toEqual([0, 0, 1, 0]);
    expect([winner(6, 2), winner(6, 1), winner(4, 4), winner(4, 0), winner(0, 0)]).toEqual([null, null, null, null, null]);
    expect(chanceOf(12, 16)).toBeCloseTo(0.0384, 4);
  });

  it('finds no preference for someone who guesses, nearly always', () => {
    let found = 0;
    for (let i = 0; i < 4000; i++) {
      found += resultOf(run(Array.from({ length: ROUNDS }, () => (Math.random() < 0.5 ? 0 : 1)))).winner === null ? 0 : 1;
    }
    // 7 %, give or take five standard errors. Never more than one run in ten.
    expect(found / 4000).toBeGreaterThan(0.05);
    expect(found / 4000).toBeLessThan(0.1);
  });

  it('draws no conclusion from a run that was stopped', () => {
    const test = stopTest(run(Array<Member>(7).fill(1)));
    expect(resultOf(test)).toMatchObject({ done: 7, votes: [0, 7], winner: null });
    expect(canAnswer(both(test))).toBe(false);
  });
});
