export type Lang = 'en' | 'zh';
export type Theme = 'light' | 'dark';

/** Only display choices are stored. Markers and EQ settings never are. */
type Key = 'lang' | 'theme' | 'guide-sweep' | 'guide-tune';

const PREFIX = 'sweepeq:';

export function readPref(key: Key): string | null {
  try {
    return localStorage.getItem(PREFIX + key);
  } catch {
    return null;
  }
}

export function writePref(key: Key, value: string): void {
  try {
    localStorage.setItem(PREFIX + key, value);
  } catch {
    // Private browsing can block storage. The choice then lasts for this visit.
  }
}

export function initialLang(): Lang {
  const saved = readPref('lang');
  if (saved === 'en' || saved === 'zh') return saved;
  return navigator.language?.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

export function initialTheme(): Theme {
  const saved = readPref('theme');
  if (saved === 'light' || saved === 'dark') return saved;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
