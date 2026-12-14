import { pinkNoise } from '../../src/audio/noise';

const CLIP_SECONDS = 16;
/** Chord roots in Hz, four seconds each. */
const ROOTS = [110, 87.31, 130.81, 98];
const CHORD = [1, 2, 2.5, 3, 5];

/** A synthetic stereo clip for checks: plucked chords over quiet noise, so there is something in every range. */
export function syntheticClip(sampleRate: number): Float32Array<ArrayBuffer>[] {
  const noise = pinkNoise(sampleRate);
  const length = CLIP_SECONDS * sampleRate;
  return [0, 1].map((side) => {
    const out = new Float32Array(length);
    for (let i = 0; i < length; i++) {
      const time = i / sampleRate;
      const beat = time % 0.5;
      const root = ROOTS[Math.floor(time / 4) % ROOTS.length]!;
      const note = CHORD[(Math.floor(time / 0.5) * 2 + side) % CHORD.length]!;
      let tone = 0;
      for (let k = 1; k <= 12; k++) tone += Math.sin(2 * Math.PI * root * note * k * beat) / k;
      const pluck = Math.min(1, beat * 200) * Math.exp(-beat * 6) * Math.min(1, (0.5 - beat) * 200);
      const hit = noise[(i + side * 997) % noise.length]!;
      out[i] = 0.16 * tone * pluck + hit * (0.12 + 0.5 * Math.exp(-((time % 1) * 30)));
    }
    return out;
  });
}
