import { createContext, use, useSyncExternalStore } from 'react';
import type { AudioEngine, EngineState } from '../audio/engine';
import { DICTS, type Dict } from './i18n';

export const DictContext = createContext<Dict>(DICTS.en);
export const useDict = (): Dict => use(DictContext);

export interface AudioControls {
  engine: AudioEngine;
  volume: number;
  setVolume: (volume: number) => void;
}
export interface Prefs {
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  toggleLang: () => void;
}
export const PrefsContext = createContext<Prefs | null>(null);
export const usePrefs = (): Prefs => use(PrefsContext)!;

export const AudioControlsContext = createContext<AudioControls | null>(null);

export function useAudio(): AudioControls & EngineState {
  const controls = use(AudioControlsContext)!;
  const state = useSyncExternalStore(controls.engine.subscribe, controls.engine.getState);
  return { ...controls, ...state };
}
