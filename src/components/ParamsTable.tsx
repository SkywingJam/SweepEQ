import { formatGain } from '../dsp/apo';
import type { Band } from '../dsp/bands';
import { useDict } from '../lib/context';

/** The same digits as the exported text, with a typographic sign. */
export const signed = (gain: number): string =>
  `${gain < 0 ? '−' : gain > 0 ? '+' : ''}${formatGain(Math.abs(gain))}`;

/** Bands as a table to copy by hand, with the preamp underneath. */
export function ParamsTable({ bands, preamp }: { bands: readonly Band[]; preamp: number }) {
  const t = useDict();
  const { columns } = t.compress;
  return (
    <div className="card flush">
      <table className="params">
        <thead>
          <tr>
            <th scope="col">{columns.type}</th>
            <th scope="col">{columns.freq}</th>
            <th scope="col">{columns.gain}</th>
            <th scope="col">{columns.q}</th>
          </tr>
        </thead>
        <tbody>
          {bands.map((band, i) => (
            <tr key={i}>
              <td>{band.type}</td>
              <td>{Number(band.freq.toFixed(1))} Hz</td>
              <td>{signed(band.gain)} dB</td>
              <td>{band.q.toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="preamp">
        <span>{t.flow.done.preamp}</span>
        <span>{signed(preamp)} dB</span>
      </div>
    </div>
  );
}
