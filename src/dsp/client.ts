import type { Band } from './bands';
import type { CompressOptions, CompressResult } from './compress';
import type { WorkerReply, WorkerRequest } from './compress.worker';
import type { Measurement } from './loudness';
import type { LoudnessReply, LoudnessRequest } from './loudness.worker';
import { compressWorker, loudnessWorker } from './workers';

export type WorkerFailure = 'failed' | 'timeout';

interface Handlers<Result> {
  onDone(result: Result): void;
  onError(failure: WorkerFailure): void;
}

const FIT_TIMEOUT_MS = 30000;
/** A whole song on a slow phone takes a while. */
const MEASURE_TIMEOUT_MS = 120000;
const MEASURE_TIMEOUT_MS_PER_SECOND = 600;

/** Runs one job in its own worker. The returned function cancels it. */
function runJob<Result>(
  spawn: () => Worker,
  request: unknown,
  limit: number,
  { onDone, onError }: Handlers<Result>,
  transfer: Transferable[] = [],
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
  const fail = (failure: WorkerFailure) => finish(() => onError(failure));
  try {
    worker = spawn();
    worker.onmessage = ({ data }: MessageEvent<{ ok: true; result: Result } | { ok: false }>) =>
      data.ok ? finish(() => onDone(data.result)) : fail('failed');
    worker.onerror = () => fail('failed');
    worker.onmessageerror = () => fail('failed');
    timer = setTimeout(() => fail('timeout'), limit);
    worker.postMessage(request, transfer);
  } catch {
    // Report after returning, so the caller always has its cancel function first.
    queueMicrotask(() => fail('failed'));
  }
  return () => finish();
}

type ResultOf<Reply> = Reply extends { ok: true; result: infer Result } ? Result : never;

export const runCompression = (
  bands: readonly Band[],
  options: CompressOptions,
  handlers: Handlers<CompressResult>,
): (() => void) =>
  runJob<ResultOf<WorkerReply>>(
    compressWorker,
    { bands: [...bands], options } satisfies WorkerRequest,
    FIT_TIMEOUT_MS,
    handlers,
  );

export const runMeasurement = (request: LoudnessRequest, handlers: Handlers<Measurement[]>): (() => void) => {
  const seconds = request.channels[0]!.length / request.sampleRate;
  const limit = Math.max(MEASURE_TIMEOUT_MS, seconds * MEASURE_TIMEOUT_MS_PER_SECOND);
  // Handing over one copy takes half the memory of letting the browser make its own.
  const channels = request.channels.map((samples) => samples.slice());
  const transfer = channels.map((samples) => samples.buffer);
  return runJob<ResultOf<LoudnessReply>>(loudnessWorker, { ...request, channels }, limit, handlers, transfer);
};
