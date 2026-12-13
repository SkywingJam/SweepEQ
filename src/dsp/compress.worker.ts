import type { Band } from './bands';
import { compress, type CompressOptions, type CompressResult } from './compress';

export interface WorkerRequest {
  bands: Band[];
  options: CompressOptions;
}
export type WorkerReply = { ok: true; result: CompressResult } | { ok: false };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(reply: WorkerReply): void;
};

scope.onmessage = ({ data }) => {
  try {
    scope.postMessage({ ok: true, result: compress(data.bands, data.options) });
  } catch {
    scope.postMessage({ ok: false });
  }
};
