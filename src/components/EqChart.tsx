import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { Band } from '../dsp/bands';
import { logSpace, totalDb } from '../dsp/response';
import { useDict } from '../lib/context';
import { formatTick, FREQ_TICKS, freqToPos, MAX_FREQ, MIN_FREQ } from '../lib/freq';

export interface Series {
  id: 'base' | 'original' | 'compressed';
  label: string;
  bands: readonly Band[];
  visible: boolean;
}

const MARGIN = { top: 12, right: 14, bottom: 26, left: 38 };
const HEIGHT = 300;
const NARROW_HEIGHT = 230;
const NARROW = 520;
const SAMPLES = 480;
const MIN_SPAN = 6;

/** Round dB steps that give a readable number of lines for any range. */
function dbAxis(min: number, max: number) {
  const lo = Math.min(min, -MIN_SPAN);
  const hi = Math.max(max, MIN_SPAN);
  const step = [2, 3, 5, 10, 20, 50].find((s) => (hi - lo) / s <= 8) ?? 100;
  const from = Math.floor(lo / step);
  const to = Math.ceil(hi / step);
  return Array.from({ length: to - from + 1 }, (_, i) => (from + i) * step);
}

export const formatDb = (db: number): string => {
  const text = Math.abs(db).toFixed(1);
  if (text === '0.0') return text;
  return `${db < 0 ? '−' : '+'}${text}`;
};
export const formatHz = (freq: number): string =>
  freq >= 1000 ? `${(freq / 1000).toFixed(2).replace(/\.?0+$/, '')} kHz` : `${Math.round(freq)} Hz`;

/** `compact` keeps the chart short enough to share a screen with its controls. */
export function EqChart({ series, compact }: { series: Series[]; compact?: boolean }) {
  const t = useDict();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const element = box.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      // A hidden step measures zero. Keep the last real width instead.
      const next = Math.round(entry!.contentRect.width);
      if (next > 0) setWidth(next);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Both curves share one grid, with band centres added so narrow peaks keep their height.
  const { freqs, curves } = useMemo(() => {
    const centres = series
      .flatMap((s) => s.bands.map((b) => b.freq))
      .filter((f) => f > MIN_FREQ && f < MAX_FREQ);
    const freqs = [...new Set([...logSpace(MIN_FREQ, MAX_FREQ, SAMPLES), ...centres])].sort((a, b) => a - b);
    return { freqs, curves: series.map((s) => freqs.map((f) => totalDb(s.bands, f))) };
  }, [series]);

  // The axis covers hidden curves too, so it does not jump when you switch.
  const ticks = useMemo(() => {
    const all = curves.flat();
    return dbAxis(Math.min(0, ...all), Math.max(0, ...all));
  }, [curves]);

  const narrow = width < NARROW;
  const height = compact
    ? Math.round(Math.min(250, Math.max(170, width * 0.42)))
    : narrow
      ? NARROW_HEIGHT
      : HEIGHT;
  const innerWidth = Math.max(1, width - MARGIN.left - MARGIN.right);
  const innerHeight = height - MARGIN.top - MARGIN.bottom;
  const bottom = ticks[0]!;
  const top = ticks.at(-1)!;
  const x = (freq: number) => MARGIN.left + freqToPos(freq) * innerWidth;
  const y = (db: number) => MARGIN.top + ((top - db) / (top - bottom)) * innerHeight;

  const nearest = (event: PointerEvent) => {
    const { left } = event.currentTarget.getBoundingClientRect();
    const pos = (event.clientX - left - MARGIN.left) / innerWidth;
    let best = 0;
    freqs.forEach((f, i) => {
      if (Math.abs(freqToPos(f) - pos) < Math.abs(freqToPos(freqs[best]!) - pos)) best = i;
    });
    return best;
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const direction = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!direction) return;
    event.preventDefault();
    const step = direction * (event.shiftKey ? 20 : 4);
    setHover((i) => Math.min(freqs.length - 1, Math.max(0, (i ?? freqs.length >> 1) + step)));
  };

  const at = hover === null ? null : Math.min(hover, freqs.length - 1);
  const shown = series.map((s, i) => ({ ...s, values: curves[i]! })).filter((s) => s.visible);

  return (
    <div
      ref={box}
      className="chart"
      role="group"
      tabIndex={0}
      aria-label={t.chart.label}
      onPointerDown={(e) => setHover(nearest(e))}
      onPointerMove={(e) => setHover(nearest(e))}
      onPointerLeave={() => setHover(null)}
      onBlur={() => setHover(null)}
      onKeyDown={onKeyDown}
    >
      <svg width={width} height={height} aria-hidden>
        {ticks.map((db) => (
          <g key={db}>
            <line className={db === 0 ? 'axis' : 'grid'} x1={MARGIN.left} x2={width - MARGIN.right} y1={y(db)} y2={y(db)} />
            <text x={MARGIN.left - 8} y={y(db)} dy="0.35em" textAnchor="end">
              {db > 0 ? `+${db}` : String(db).replace('-', '−')}
            </text>
          </g>
        ))}
        {FREQ_TICKS.map((f) => (
          <g key={f}>
            <line className="grid" x1={x(f)} x2={x(f)} y1={MARGIN.top} y2={height - MARGIN.bottom} />
            {(!narrow || [20, 100, 1000, 10000].includes(f)) && (
              <text x={x(f)} y={height - 8} textAnchor={f === MAX_FREQ ? 'end' : 'middle'} dx={f === MAX_FREQ ? 10 : 0}>
                {formatTick(f)}
              </text>
            )}
          </g>
        ))}
        {shown.map((s) => (
          <path
            key={s.id}
            className={`curve ${s.id}`}
            d={freqs.map((f, i) => `${i ? 'L' : 'M'}${x(f).toFixed(1)} ${y(s.values[i]!).toFixed(1)}`).join('')}
          />
        ))}
        {at !== null && (
          <>
            <line className="crosshair" x1={x(freqs[at]!)} x2={x(freqs[at]!)} y1={MARGIN.top} y2={height - MARGIN.bottom} />
            {shown.map((s) => (
              <circle key={s.id} className={`dot ${s.id}`} cx={x(freqs[at]!)} cy={y(s.values[at]!)} r={4.5} />
            ))}
          </>
        )}
      </svg>
      {at !== null && (
        <div
          className={`tooltip ${freqToPos(freqs[at]!) > 0.5 ? 'left' : ''}`}
          style={{ left: x(freqs[at]!) }}
          role="status"
        >
          <span className="tooltip-freq">{formatHz(freqs[at]!)}</span>
          {shown.map((s) => (
            <span key={s.id} className="tooltip-row">
              <i className={`key ${s.id}`} />
              <b>{formatDb(s.values[at]!)} dB</b>
              {s.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
