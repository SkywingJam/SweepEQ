import { useCallback, useEffect, useRef, useState } from 'react';
import { bandsKey, type Band } from '../dsp/bands';
import { runCompression, type CompressFailure } from '../dsp/client';
import type { CompressOptions, CompressResult } from '../dsp/compress';

export interface Job {
  /** Identifies the input, so a result is never shown next to a different curve. */
  key: string;
  options: CompressOptions;
  status: 'running' | 'done' | 'error';
  failure?: CompressFailure;
  /** While running, this is the previous result for the same input, if any. */
  result?: CompressResult;
}

/** Fits run one at a time in a worker. `initial` is a finished fit kept from an earlier visit. */
export function useCompression(initial: Job | null = null) {
  const [job, setJob] = useState<Job | null>(initial);
  const cancel = useRef<(() => void) | null>(null);

  useEffect(() => () => cancel.current?.(), []);

  const run = useCallback((bands: readonly Band[], options: CompressOptions) => {
    cancel.current?.();
    const key = bandsKey(bands);
    setJob((previous) => ({
      key,
      options,
      status: 'running',
      result: previous?.key === key ? previous.result : undefined,
    }));
    cancel.current = runCompression(bands, options, {
      onDone: (result) => setJob({ key, options, status: 'done', result }),
      onError: (failure) => setJob({ key, options, status: 'error', failure }),
    });
  }, []);

  const reset = useCallback(() => {
    cancel.current?.();
    cancel.current = null;
    setJob(null);
  }, []);

  return { job, run, reset };
}
