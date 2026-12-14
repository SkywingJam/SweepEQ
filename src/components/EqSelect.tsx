import { useDict, useMusic } from '../lib/context';
import type { Choice } from '../lib/useMusic';
import { VERSION_IDS } from '../lib/versions';

interface Props {
  label: string;
  value: Choice;
  onChange: (value: Choice) => void;
  /** Offers to paste an EQ from elsewhere. */
  paste?: boolean;
}

/** One side of a comparison. An EQ that does not exist yet cannot be chosen. */
export function EqSelect({ label, value, onChange, paste }: Props) {
  const t = useDict();
  const { versions, latest } = useMusic();
  return (
    <select aria-label={label} className="eq-select" value={value} onChange={(e) => onChange(e.target.value as Choice)}>
      <option value="latest" disabled={!latest}>
        {t.music.latest}
      </option>
      {VERSION_IDS.map((id) => (
        <option key={id} value={id} disabled={!versions[id]}>
          {t.music.eqs[id]}
        </option>
      ))}
      {paste && <option value="paste">{t.blind.paste}</option>}
    </select>
  );
}
