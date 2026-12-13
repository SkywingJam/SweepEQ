/** How long the end of a loop blends into its start. */
export const SEAM_SECONDS = 0.02;

/**
 * Cuts a section out of a track so that it repeats without a click. What follows
 * the section in the track is blended into the section's start, so the last
 * sample runs on naturally. Both ends of the track itself count as silence and
 * are tapered, which covers a section that reaches them.
 */
export function cutLoop(
  samples: Float32Array,
  sampleRate: number,
  from: number,
  to: number,
): Float32Array<ArrayBuffer> {
  const total = samples.length;
  const start = Math.max(0, Math.min(total, Math.round(from * sampleRate)));
  const end = Math.max(start, Math.min(total, Math.round(to * sampleRate)));
  const seam = Math.min(Math.round(SEAM_SECONDS * sampleRate), (end - start) >> 1);
  const at = (i: number): number => {
    if (i < 0 || i >= total) return 0;
    const edge = Math.min(i, total - 1 - i);
    return edge < seam ? (samples[i]! * edge) / seam : samples[i]!;
  };
  const loop = Float32Array.from(samples.subarray(start, end));
  for (let i = 0; i < seam; i++) {
    const angle = ((i / seam) * Math.PI) / 2;
    loop[loop.length - 1 - i] = at(end - 1 - i);
    loop[i] = at(start + i) * Math.sin(angle) + at(end + i) * Math.cos(angle);
  }
  return loop;
}
