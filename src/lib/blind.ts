import { roundTo, type Band } from '../dsp/bands';
import type { Target } from './annotations';

export const GAIN_RANGE = 20;

export function shuffled(length: number, random: () => number = Math.random): number[] {
  const order = Array.from({ length }, (_, i) => i);
  for (let i = length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order;
}

/** A starting gain between -3 and +3 dB, so the slider position gives nothing away. */
export const randomStart = (random: () => number = Math.random): number =>
  roundTo(random() * 6 - 3, 1);

export const averageBands = (targets: readonly Target[], passes: readonly number[][]): Band[] =>
  targets.map((target, i) => ({
    type: 'PK',
    ...target,
    gain: roundTo(passes.reduce((sum, gains) => sum + gains[i]!, 0) / passes.length, 1),
  }));
