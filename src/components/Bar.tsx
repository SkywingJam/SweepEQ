import { AudioLines, Moon, Sun } from 'lucide-react';
import type { ReactNode } from 'react';
import { useDict, usePrefs } from '../lib/context';

export function Brand({ onHome }: { onHome: () => void }) {
  return (
    <button type="button" className="brand" onClick={onHome}>
      <AudioLines aria-hidden />
      SweepEQ
    </button>
  );
}

/** Language and theme, with room for one more button in front. */
export function Prefs({ children }: { children?: ReactNode }) {
  const t = useDict();
  const { theme, toggleTheme, toggleLang } = usePrefs();
  return (
    <div className="prefs">
      {children}
      <button type="button" className="icon-btn" aria-label={t.otherLang.aria} onClick={toggleLang}>
        {t.otherLang.label}
      </button>
      <button
        type="button"
        className="icon-btn"
        aria-label={theme === 'dark' ? t.theme.toLight : t.theme.toDark}
        onClick={toggleTheme}
      >
        {theme === 'dark' ? <Sun aria-hidden /> : <Moon aria-hidden />}
      </button>
    </div>
  );
}
