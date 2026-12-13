import { roundTo, type Band } from '../dsp/bands';

export type MarkerType = 'start' | 'peak' | 'end';

export interface Marker {
  id: number;
  type: MarkerType;
  freq: number;
}

export interface Annotation {
  start: Marker | null;
  peak: Marker | null;
  end: Marker | null;
}

export type AnnotationError = 'incomplete' | 'order' | 'bounds';

/** A filter found by ear, before its gain is known. */
export type Target = Pick<Band, 'freq' | 'q'>;

const PEAK_ONLY_Q = 6;
const MIN_Q = 0.1;
const MAX_Q = 10;
const ORDER: Record<MarkerType, number> = { start: 0, peak: 1, end: 2 };

const sorted = (markers: readonly Marker[]): Marker[] =>
  [...markers].sort((a, b) => a.freq - b.freq || ORDER[a.type] - ORDER[b.type]);

/** Reads the markers from low to high and groups them into regions and single peaks. */
export function groupMarkers(markers: readonly Marker[]): Annotation[] {
  const groups: Annotation[] = [];
  let current: Annotation | null = null;
  for (const marker of sorted(markers)) {
    const opensNew: boolean =
      !current || marker.type === 'start' || (marker.type === 'peak' && current.peak !== null);
    if (opensNew) {
      current = { start: null, peak: null, end: null };
      groups.push(current);
    }
    current![marker.type] = marker;
    if (marker.type === 'end') current = null;
  }
  return groups;
}

export const annotationMarkers = (a: Annotation): Marker[] =>
  [a.start, a.peak, a.end].filter((m) => m !== null);

export function annotationError({ start, peak, end }: Annotation): AnnotationError | null {
  if (!start && !end) return null;
  if (!start || !end) return 'incomplete';
  if (start.freq >= end.freq) return 'order';
  if (peak && (peak.freq <= start.freq || peak.freq >= end.freq)) return 'bounds';
  return null;
}

/** Two starts or two ends in a row usually mean a forgotten marker. */
export function looksNested(markers: readonly Marker[]): boolean {
  const edges = sorted(markers).filter((m) => m.type !== 'peak');
  return edges.some((m, i) => i > 0 && edges[i - 1]!.type === m.type);
}

/** True when adding this marker would put a second peak inside a closed region. */
export function addsSecondPeak(markers: readonly Marker[], type: MarkerType, freq: number): boolean {
  let peaks = 0;
  let open = false;
  for (const marker of sorted([...markers, { id: -1, type, freq }])) {
    if (marker.type === 'peak') peaks++;
    else {
      if (marker.type === 'end' && open && peaks > 1) return true;
      open = marker.type === 'start';
      peaks = 0;
    }
  }
  return false;
}

export function annotationTarget({ start, peak, end }: Annotation): Target | null {
  if (start && end) {
    const freq = peak ? peak.freq : Math.sqrt(start.freq * end.freq);
    // A peaking filter is symmetric, so follow the steeper side of the region.
    const ratio = Math.min(freq / start.freq, end.freq / freq);
    const q = 1 / (ratio - 1 / ratio);
    return { freq: roundTo(freq, 2), q: roundTo(Math.min(MAX_Q, Math.max(MIN_Q, q)), 2) };
  }
  return peak ? { freq: roundTo(peak.freq, 2), q: PEAK_ONLY_Q } : null;
}

export type TargetsResult =
  | { ok: true; targets: Target[] }
  | { ok: false; error: AnnotationError; index: number };

export function buildTargets(markers: readonly Marker[]): TargetsResult {
  const groups = groupMarkers(markers);
  for (const [index, group] of groups.entries()) {
    const error = annotationError(group);
    if (error) return { ok: false, error, index };
  }
  return { ok: true, targets: groups.map((g) => annotationTarget(g)!) };
}
