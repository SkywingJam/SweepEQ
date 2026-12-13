export type SolverBand = [type: 'PK' | 'LSC' | 'HSC', freq: number, gain: number, q: number];

export interface SolveInput {
  fs: SolverBand[];
  sr: number;
  power: number;
  skip: boolean;
  count: number;
  penalty: number;
  bass: number | null;
  device?: boolean;
  lock?: SolverBand | null;
  kept?: SolverBand | null;
}

export function validBand(band: SolverBand): boolean;
export function solve(input: SolveInput): SolverBand[];
