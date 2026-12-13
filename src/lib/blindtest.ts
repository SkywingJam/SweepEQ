import type { VersionId } from './versions';

/** `ab` asks which of two hidden versions you prefer, `abx` whether you can tell them apart. */
export type TestKind = 'ab' | 'abx';
export type Slot = 'a' | 'b' | 'x';
/** A member of the tested pair. */
export type Side = 0 | 1;

export const TRIAL_COUNTS = [8, 12, 16, 20] as const;
/** Chance results below this count as a difference that was heard. */
export const ALPHA = 0.05;

export interface BlindTest {
  kind: TestKind;
  pair: readonly [VersionId, VersionId];
  /** Decides the whole order, so a run can be repeated exactly. */
  seed: number;
  /** For `abx` the member that X is, for `ab` the member that plays as A. One per trial. */
  order: Side[];
  /** The member that was named in each finished trial, or null for no preference. */
  answers: (Side | null)[];
  /** Which buttons have been heard in the current trial. */
  heard: Slot[];
  slot: Slot;
  stopped: boolean;
}

/** Mulberry32. Small, and the same on every machine for the same seed. */
function randomFrom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/**
 * One independent coin toss per trial. The order is not balanced on purpose: with
 * equal halves, the last answers could be worked out by counting.
 */
export function trialOrder(seed: number, trials: number): Side[] {
  const random = randomFrom(seed);
  return Array.from({ length: trials }, () => (random() < 0.5 ? 0 : 1));
}

export const newSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!;

export const formatSeed = (seed: number): string => seed.toString(16).toUpperCase().padStart(8, '0');

/** Reads an order code. Null when it is not one. */
export function parseSeed(text: string): number | null {
  const code = text.replace(/[\s-]/g, '');
  return /^[0-9a-f]{1,8}$/i.test(code) ? parseInt(code, 16) : null;
}

export const startTest = (
  kind: TestKind,
  pair: readonly [VersionId, VersionId],
  trials: number,
  seed: number,
): BlindTest => ({
  kind,
  pair,
  seed,
  order: trialOrder(seed, trials),
  answers: [],
  heard: [],
  slot: 'a',
  stopped: false,
});

export const isOver = (test: BlindTest): boolean =>
  test.stopped || test.answers.length === test.order.length;

/** What a button plays in the current trial. Never shown while the test runs. */
export function versionOf(test: BlindTest, slot: Slot): VersionId {
  const drawn = test.order[Math.min(test.answers.length, test.order.length - 1)]!;
  if (test.kind === 'abx') return test.pair[slot === 'x' ? drawn : slot === 'a' ? 0 : 1];
  return test.pair[slot === 'a' ? drawn : drawn === 0 ? 1 : 0];
}

export const hear = (test: BlindTest, slot: Slot): BlindTest =>
  test.slot === slot && test.heard.includes(slot)
    ? test
    : { ...test, slot, heard: test.heard.includes(slot) ? test.heard : [...test.heard, slot] };

/** An answer counts only after the sound it is about has been played. */
export const canAnswer = (test: BlindTest): boolean =>
  !isOver(test) &&
  (test.kind === 'abx' ? test.heard.includes('x') : test.heard.includes('a') && test.heard.includes('b'));

/** Records the button that was named, or null for no preference, and moves on to the next trial. */
export function answer(test: BlindTest, choice: 'a' | 'b' | null): BlindTest {
  if (!canAnswer(test) || (choice === null && test.kind === 'abx')) return test;
  const drawn = test.order[test.answers.length]!;
  const named: Side | null =
    choice === null ? null : test.kind === 'abx' || drawn === 0 ? (choice === 'a' ? 0 : 1) : choice === 'a' ? 1 : 0;
  return { ...test, answers: [...test.answers, named], heard: [], slot: 'a' };
}

export const stopTest = (test: BlindTest): BlindTest => ({ ...test, stopped: true });

/** Chance of `least` or more heads in `tosses` fair coin tosses. */
export function chanceOf(least: number, tosses: number): number {
  let ways = 1;
  let sum = 0;
  for (let k = 0; k <= tosses; k++) {
    if (k >= least) sum += ways;
    ways = (ways * (tosses - k)) / (k + 1);
  }
  return sum / 2 ** tosses;
}

/** The fewest right answers that would be unlikely to come from guessing. */
export function needed(trials: number): number {
  let right = trials;
  while (right > 0 && chanceOf(right - 1, trials) < ALPHA) right--;
  return right;
}

export interface TestResult {
  done: number;
  planned: number;
  /** Right answers for `abx`. */
  right: number;
  /** Votes for each member of the pair for `ab`, and trials without a preference. */
  votes: [number, number];
  ties: number;
  /** How likely guessing would do this well. Null after an early stop, when it would mislead. */
  chance: number | null;
  clear: boolean;
}

export function resultOf({ kind, order, answers }: BlindTest): TestResult {
  const votes: [number, number] = [answers.filter((a) => a === 0).length, answers.filter((a) => a === 1).length];
  const right = answers.filter((a, i) => a === order[i]).length;
  const decided = votes[0] + votes[1];
  const complete = answers.length === order.length;
  const chance = !complete
    ? null
    : kind === 'abx'
      ? chanceOf(right, order.length)
      : // Either version could have won, so both directions count.
        Math.min(1, 2 * chanceOf(Math.max(...votes), decided));
  return {
    done: answers.length,
    planned: order.length,
    right,
    votes,
    ties: answers.length - decided,
    chance,
    clear: chance !== null && chance < ALPHA,
  };
}
