import { useCallback, useEffect, useMemo, useState } from 'react';
import { AudioEngine, DEFAULT_VOLUME } from './audio/engine';
import { MusicPlayer } from './audio/player';
import { Flow } from './components/Flow';
import { Home } from './components/Home';
import { Tools } from './components/Tools';
import { AudioControlsContext, DictContext, PrefsContext, TrackContext } from './lib/context';
import { DICTS } from './lib/i18n';
import { initialLang, initialTheme, writePref, type Lang, type Theme } from './lib/prefs';
import { useAppState } from './lib/state';
import { useTrack } from './lib/useTrack';

interface Props {
  createEngine?: () => AudioEngine;
  createPlayer?: () => MusicPlayer;
}

export function App({ createEngine = () => new AudioEngine(), createPlayer = () => new MusicPlayer() }: Props) {
  const [engine] = useState(createEngine);
  const [player] = useState(createPlayer);
  const [volume, setVolumeState] = useState(DEFAULT_VOLUME);
  const [lang, setLang] = useState<Lang>(initialLang);
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const app = useAppState(engine);
  const music = useTrack(player);
  const t = DICTS[lang];

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    document.title = t.title;
  }, [lang, t]);

  // Never keep sounding in the background.
  useEffect(() => {
    const stop = () => {
      engine.stop();
      player.pause();
    };
    const onVisibility = () => {
      if (document.hidden) stop();
    };
    window.addEventListener('blur', stop);
    window.addEventListener('pagehide', stop);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', stop);
      window.removeEventListener('pagehide', stop);
      document.removeEventListener('visibilitychange', onVisibility);
      stop();
    };
  }, [engine, player]);

  const setVolume = useCallback(
    (next: number) => {
      engine.setVolume(next);
      player.setVolume(next);
      setVolumeState(next);
    },
    [engine, player],
  );
  const audio = useMemo(() => ({ engine, volume, setVolume }), [engine, volume, setVolume]);

  const prefs = useMemo(
    () => ({
      theme,
      toggleTheme: () => {
        const next = theme === 'dark' ? 'light' : 'dark';
        writePref('theme', next);
        setTheme(next);
      },
      toggleLang: () => {
        const next = lang === 'en' ? 'zh' : 'en';
        engine.stop();
        writePref('lang', next);
        setLang(next);
      },
    }),
    [engine, lang, theme],
  );

  const { route } = app;
  return (
    <DictContext value={t}>
      <PrefsContext value={prefs}>
        <AudioControlsContext value={audio}>
          <TrackContext value={music}>
            {route.view === 'home' && <Home app={app} />}
            {route.view === 'flow' && <Flow app={app} />}
            {route.view === 'tools' && <Tools app={app} tool={route.tool} />}
          </TrackContext>
        </AudioControlsContext>
      </PrefsContext>
    </DictContext>
  );
}
