import CompressWorker from './compress.worker.ts?worker&inline';
import LoudnessWorker from './loudness.worker.ts?worker&inline';

/** The same workers carried inside the page, for a file opened from disk. */
export const compressWorker = () => new CompressWorker();
export const loudnessWorker = () => new LoudnessWorker();
