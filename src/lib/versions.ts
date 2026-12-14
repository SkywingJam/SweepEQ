import { bandsKey, type Band, type Filters } from '../dsp/bands';
import type { Job } from './useCompression';

export const VERSION_IDS = ['original', 'corrected', 'voiced', 'compressed'] as const;
export type VersionId = (typeof VERSION_IDS)[number];

/** The bands behind each version. Null where there is nothing that would sound different. */
export type Versions = Record<VersionId, readonly Band[] | null>;

interface Stages {
  /** The listening result or the imported EQ. Null while the pasted text has errors. */
  base: readonly Band[] | null;
  extra: readonly Band[];
  voiced: readonly Band[];
  job: Job | null;
}

export function versionsOf({ base, extra, voiced, job }: Stages): Versions {
  // A fit belongs to one exact input. Any other fit would be a different EQ.
  const fitted = voiced.length > 0 && job?.status === 'done' && job.key === bandsKey(voiced);
  return {
    original: [],
    corrected: base?.some((band) => band.gain !== 0) ? base : null,
    voiced: base && extra.length ? voiced : null,
    compressed: base && fitted && job.result?.kind === 'fitted' ? job.result.bands : null,
  };
}

/** Anything that can be compared: a version from this app, or another EQ pasted for a blind test. */
export type EqId = VersionId | 'paste';
export interface Eq extends Filters {
  id: EqId;
}

/** The version that is furthest along. Null while there is no EQ. */
export function latestOf(versions: Versions, withCompressed: boolean): VersionId | null {
  const order: VersionId[] = withCompressed ? ['compressed', 'voiced', 'corrected'] : ['voiced', 'corrected'];
  return order.find((id) => versions[id]) ?? null;
}
