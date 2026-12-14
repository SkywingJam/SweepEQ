import type { Band } from './bands';
import { measure, type Measurement } from './loudness';
import { spectrumOf, type Spectrum } from './spectrum';

export interface AnalysisRequest {
  channels: Float32Array[];
  sampleRate: number;
  versions: Band[][];
  /** Whether the audio repeats or plays once. */
  loops: boolean;
  /** Whether the spectrum of the audio is wanted too. */
  spectrum: boolean;
}
export interface Analysis {
  versions: Measurement[];
  spectrum: Spectrum | null;
}

export const analyse = ({ channels, sampleRate, versions, loops, spectrum }: AnalysisRequest): Analysis => ({
  versions: measure(channels, sampleRate, versions, loops),
  spectrum: spectrum ? spectrumOf(channels, sampleRate) : null,
});
