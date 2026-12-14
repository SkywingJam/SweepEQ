export type BandType = 'PK' | 'LSC' | 'HSC';

export interface Band {
  type: BandType;
  freq: number;
  gain: number;
  q: number;
}

/** An EQ as it is played: filters that stay, and a fixed set whose gains follow the sliders. */
export interface Filters {
  bands: readonly Band[];
  live: readonly Band[];
}
export const allOf = ({ bands, live }: Filters): Band[] => [...bands, ...live].filter((band) => band.gain !== 0);

export const SAMPLE_RATE = 48000;

/** A stable key, used to tell whether a result still belongs to its input. */
export const bandsKey = (bands: readonly Band[]): string =>
  bands.map((b) => `${b.type},${b.freq},${b.gain},${b.q}`).join(';');

export const roundTo = (value: number, digits: number): number => {
  const rounded = Number(value.toFixed(digits));
  return rounded === 0 ? 0 : rounded;
};
