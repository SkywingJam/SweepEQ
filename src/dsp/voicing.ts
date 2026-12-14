import type { Band } from './bands';

/**
 * Taste controls, each a slider in dB that stands for a few ordinary bands.
 * The frequencies and Q values are first guesses and meant to be tuned here.
 */
const CONTROLS = {
  // Two opposite shelves with one corner tilt the curve around it and leave 1 kHz alone.
  warmth: (v: number): Band[] => [
    { type: 'LSC', freq: 1000, gain: v / 2, q: 0.3 },
    { type: 'HSC', freq: 1000, gain: -v / 2, q: 0.3 },
  ],
  bass: (v: number): Band[] => [{ type: 'LSC', freq: 100, gain: v, q: 0.7 }],
  treble: (v: number): Band[] => [{ type: 'HSC', freq: 8000, gain: v, q: 0.7 }],
  // Less energy between 1 and 2 kHz moves voices back, which reads as a larger stage.
  stage: (v: number): Band[] => [{ type: 'PK', freq: 1500, gain: -v, q: 1 }],
};

export type VoicingId = keyof typeof CONTROLS;
export type Voicing = Record<VoicingId, number>;

export const VOICING_IDS = Object.keys(CONTROLS) as VoicingId[];
export const VOICING_RANGE = 6;
export const VOICING_STEP = 0.5;
export const NEUTRAL: Voicing = { warmth: 0, bass: 0, treble: 0, stage: 0 };

/**
 * Low to high, so the bass shelf comes before the tilt. Compression carries over
 * the first low shelf it can, and the bass shelf is the harder one to imitate.
 */
export const voicingBands = (voicing: Voicing): Band[] => voicingSlots(voicing).filter((band) => band.gain !== 0);

/** The same with a band for every slider, also for the ones that are centred. */
export const voicingSlots = (voicing: Voicing): Band[] =>
  VOICING_IDS.flatMap((id) => CONTROLS[id](voicing[id])).sort((a, b) => a.freq - b.freq);
