// @vitest-environment node
import { expect, it } from 'vitest';
import { syntheticClip } from './helpers/clip';
import { parseApo } from '../src/dsp/apo';
import type { Band } from '../src/dsp/bands';
import { measure } from '../src/dsp/loudness';
import { predict, spectrumOf } from '../src/dsp/spectrum';
import { voicingBands } from '../src/dsp/voicing';
import { EXAMPLE } from '../src/lib/example';

it.each([44100, 48000])('predicts the loudness of an EQ at %i Hz closely enough to follow a slider', (rate) => {
  const clip = syntheticClip(rate);
  const spectrum = spectrumOf(clip, rate);
  const cases: Band[][] = [
    parseApo(EXAMPLE).bands,
    voicingBands({ warmth: 6, bass: 6, treble: -6, stage: 3 }),
    voicingBands({ warmth: -6, bass: -6, treble: 6, stage: -6 }),
    [{ type: 'PK', freq: 60, gain: 9, q: 2 }],
  ];
  const [original, ...truth] = measure(clip, rate, [[], ...cases], false);
  expect(predict(spectrum, original!, [])).toEqual(original);
  cases.forEach((bands, i) => {
    const guess = predict(spectrum, original!, bands);
    expect(Math.abs(guess.loudness - truth[i]!.loudness), `loudness ${i}`).toBeLessThan(0.4);
    expect(Math.abs(guess.peak - truth[i]!.peak), `peak ${i}`).toBeLessThan(4);
  });
  // Without the prediction these would be off by more than that.
  expect(Math.max(...truth.map((m) => Math.abs(m.loudness - original!.loudness)))).toBeGreaterThan(1.5);
});

it('leaves silence alone', () => {
  const silent = [new Float32Array(9000)];
  const original = { loudness: -Infinity, peak: -Infinity };
  expect(predict(spectrumOf(silent, 48000), original, [{ type: 'PK', freq: 60, gain: 9, q: 2 }])).toBe(original);
});
