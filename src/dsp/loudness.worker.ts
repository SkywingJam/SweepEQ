import type { Band } from './bands';
import { measure, type Measurement } from './loudness';

export interface LoudnessRequest {
  channels: Float32Array[];
  sampleRate: number;
  versions: Band[][];
  /** Whether the audio repeats or plays once. */
  loops: boolean;
}
export type LoudnessReply = { ok: true; result: Measurement[] } | { ok: false };

const worker = self as unknown as {
  onmessage: ((event: MessageEvent<LoudnessRequest>) => void) | null;
  postMessage(reply: LoudnessReply): void;
};

worker.onmessage = ({ data }) => {
  try {
    worker.postMessage({ ok: true, result: measure(data.channels, data.sampleRate, data.versions, data.loops) });
  } catch {
    worker.postMessage({ ok: false });
  }
};
