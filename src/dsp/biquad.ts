import type { Band } from './bands';

/** One second-order section, divided by a0, so a = [1, a1, a2]. */
export interface Section {
  b: [number, number, number];
  a: [number, number, number];
}

/**
 * The Audio EQ Cookbook section of a band at a sample rate. `bandDb` is the
 * magnitude of exactly this filter. A BiquadFilterNode is not enough for
 * playback: its shelves ignore Q and always use a slope of 1.
 */
export function bandSection(band: Band, sampleRate: number): Section {
  const A = 10 ** (band.gain / 40);
  // A centre above Nyquist would make the section unstable.
  const w0 = (2 * Math.PI * Math.min(band.freq, sampleRate * 0.499)) / sampleRate;
  const c = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * band.q);
  if (band.type === 'PK') {
    return normalized([1 + alpha * A, -2 * c, 1 - alpha * A], [1 + alpha / A, -2 * c, 1 - alpha / A]);
  }
  // The high shelf is the low shelf mirrored around a quarter of the sample rate.
  const m = band.type === 'LSC' ? 1 : -1;
  const s = 2 * Math.sqrt(A) * alpha;
  return normalized(
    [
      A * (A + 1 - m * (A - 1) * c + s),
      m * 2 * A * (A - 1 - m * (A + 1) * c),
      A * (A + 1 - m * (A - 1) * c - s),
    ],
    [
      A + 1 + m * (A - 1) * c + s,
      m * -2 * (A - 1 + m * (A + 1) * c),
      A + 1 + m * (A - 1) * c - s,
    ],
  );
}

const normalized = (b: Section['b'], a: Section['a']): Section => ({
  b: [b[0] / a[0], b[1] / a[0], b[2] / a[0]],
  a: [1, a[1] / a[0], a[2] / a[0]],
});

/** Bands that change the sound. A band at 0 dB is left out. */
export const sections = (bands: readonly Band[], sampleRate: number): Section[] =>
  bands.filter((band) => band.gain !== 0).map((band) => bandSection(band, sampleRate));

/**
 * Runs a looped signal through the sections, as it sounds from the second round
 * on: the filters are first settled on the end of the loop.
 */
export function filterLoop(samples: Float32Array, chain: readonly Section[], settle: number): Float32Array {
  const output = Float32Array.from(samples);
  const lead = samples.slice(Math.max(0, samples.length - settle));
  for (const { b, a } of chain) {
    const [b0, b1, b2] = b;
    const [, a1, a2] = a;
    let z1 = 0;
    let z2 = 0;
    for (const block of [lead, output]) {
      for (let i = 0; i < block.length; i++) {
        const x = block[i]!;
        const y = b0 * x + z1;
        z1 = b1 * x - a1 * y + z2;
        z2 = b2 * x - a2 * y;
        block[i] = y;
      }
    }
  }
  return output;
}
