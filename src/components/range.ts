import type { CSSProperties } from 'react';

/** How much of a range input's track is filled, from 0 to 1. */
export const fill = (ratio: number): CSSProperties =>
  ({ '--fill': `${ratio * 100}%` }) as CSSProperties;
