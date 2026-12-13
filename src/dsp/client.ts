import type { Band } from './bands';
import type { CompressOptions, CompressResult } from './compress';
import type { WorkerReply, WorkerRequest } from './compress.worker';

export type CompressFailure = 'failed' | 'timeout';

interface Handlers {
  onDone(result: CompressResult): void;
  onError(failure: CompressFailure): void;
}

const TIMEOUT_MS = 30000;

const spawn = () => new Worker(new URL('./compress.worker.ts', import.meta.url), { type: 'module' });

/** Runs one fit in its own worker. The returned function cancels it. */
export function runCompression(
  bands: readonly Band[],
  options: CompressOptions,
  { onDone, onError }: Handlers,
): () => void {
  let worker: Worker | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let settled = false;
  const finish = (report?: () => void) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    worker?.terminate();
    report?.();
  };
  const fail = (failure: CompressFailure) => finish(() => onError(failure));
  try {
    worker = spawn();
    worker.onmessage = ({ data }: MessageEvent<WorkerReply>) =>
      data.ok ? finish(() => onDone(data.result)) : fail('failed');
    worker.onerror = () => fail('failed');
    worker.onmessageerror = () => fail('failed');
    timer = setTimeout(() => fail('timeout'), TIMEOUT_MS);
    worker.postMessage({ bands: [...bands], options } satisfies WorkerRequest);
  } catch {
    // Report after returning, so the caller always has its cancel function first.
    queueMicrotask(() => fail('failed'));
  }
  return () => finish();
}
