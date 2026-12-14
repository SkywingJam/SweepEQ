export type Slot = 'a' | 'b';
/** A member of the tested pair. */
export type Member = 0 | 1;

export const ROUNDS = 8;
/**
 * How one-sided the votes have to be before they count as a preference. Someone
 * without any gets there by chance in about one run out of fourteen.
 */
export const ALPHA = 0.08;

export interface BlindTest {
  /** The member that plays as A in each round. */
  order: Member[];
  /** The member that was preferred in each finished round, or null for no preference. */
  answers: (Member | null)[];
  /** Which buttons have been heard in the current round. */
  heard: Slot[];
  slot: Slot;
  stopped: boolean;
}

/** One coin toss per round. Balanced halves would give the last rounds away. */
export const drawOrder = (): Member[] =>
  Array.from(crypto.getRandomValues(new Uint8Array(ROUNDS)), (value) => (value & 1) as Member);

export const startTest = (order = drawOrder()): BlindTest => ({
  order,
  answers: [],
  heard: [],
  slot: 'a',
  stopped: false,
});

export const isOver = (test: BlindTest): boolean => test.stopped || test.answers.length === test.order.length;

/** What a button plays in the current round. Never shown while the test runs. */
export function memberOf(test: BlindTest, slot: Slot): Member {
  const first = test.order[Math.min(test.answers.length, test.order.length - 1)]!;
  return slot === 'a' ? first : first === 0 ? 1 : 0;
}

export const hear = (test: BlindTest, slot: Slot): BlindTest =>
  test.slot === slot && test.heard.includes(slot)
    ? test
    : { ...test, slot, heard: test.heard.includes(slot) ? test.heard : [...test.heard, slot] };

/** An answer counts only after both have been heard. */
export const canAnswer = (test: BlindTest): boolean => !isOver(test) && test.heard.length === 2;

/** Records the button that was preferred, or null, and moves on to the next round. */
export function answer(test: BlindTest, choice: Slot | null): BlindTest {
  if (!canAnswer(test)) return test;
  const preferred = choice === null ? null : memberOf(test, choice);
  return { ...test, answers: [...test.answers, preferred], heard: [], slot: 'a' };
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

export interface TestResult {
  done: number;
  votes: [number, number];
  /** Rounds without a preference. */
  ties: number;
  /** The member that clearly won, or null. Always null after an early stop. */
  winner: Member | null;
}

export function resultOf({ order, answers }: BlindTest): TestResult {
  const votes: [number, number] = [answers.filter((a) => a === 0).length, answers.filter((a) => a === 1).length];
  const decided = votes[0] + votes[1];
  // Either one could have won, so both directions count.
  const clear = answers.length === order.length && 2 * chanceOf(Math.max(...votes), decided) < ALPHA;
  return {
    done: answers.length,
    votes,
    ties: answers.length - decided,
    winner: clear ? (votes[0] > votes[1] ? 0 : 1) : null,
  };
}
