import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { AudioEngine, DEFAULT_VOLUME } from './audio/engine';
import { MusicPlayer } from './audio/player';
import { Flow } from './components/Flow';
import { Home } from './components/Home';
import { Player } from './components/Player';
import { Tools } from './components/Tools';
import { AudioControlsContext, DictContext, PrefsContext, MusicContext } from './lib/context';
import { DICTS } from './lib/i18n';
import { initialLang, initialTheme, writePref, type Lang, type Theme } from './lib/prefs';
import { useAppState } from './lib/state';
import { useMusicState } from './lib/useMusic';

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
  const music = useMusicState(player, app);
  const t = DICTS[lang];

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#09090b' : '#ffffff');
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
        // Fades from one theme to the other where the browser can.
        if (document.startViewTransition) document.startViewTransition(() => flushSync(() => setTheme(next)));
        else setTheme(next);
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
          <MusicContext value={music}>
            <div className={music.shown ? `with-player${music.track ? '' : ' without-song'}` : undefined}>
              {route.view === 'home' && <Home app={app} />}
              {route.view === 'flow' && <Flow app={app} />}
              {route.view === 'tools' && <Tools app={app} tool={route.tool} />}
            </div>
            <Player />
          </MusicContext>
        </AudioControlsContext>
      </PrefsContext>
    </DictContext>
  );
}
