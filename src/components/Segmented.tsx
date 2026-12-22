import { useId, type ReactNode } from 'react';
import { Thumb } from './Thumb';

interface Props<T extends string> {
  label: string;
  showLabel?: boolean;
  value: T;
  options: { value: T; label: string; icon?: ReactNode }[];
  onChange: (value: T) => void;
}

/** A row of choices built on radio buttons, so arrow keys and screen readers just work. */
export function Segmented<T extends string>({ label, showLabel, value, options, onChange }: Props<T>) {
  const name = useId();
  return (
    <fieldset className="segmented">
      <legend className={showLabel ? undefined : 'sr-only'}>{label}</legend>
      <div className="segmented-row">
        <Thumb />
        {options.map((option) => (
          <label key={option.value}>
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            <span>
              {option.icon}
              {option.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
