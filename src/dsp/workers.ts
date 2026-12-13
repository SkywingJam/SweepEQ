/** Starts the workers from their own files. The single-file build swaps in `workers.inline.ts`. */
export const compressWorker = () =>
  new Worker(new URL('./compress.worker.ts', import.meta.url), { type: 'module' });
export const loudnessWorker = () =>
  new Worker(new URL('./loudness.worker.ts', import.meta.url), { type: 'module' });
