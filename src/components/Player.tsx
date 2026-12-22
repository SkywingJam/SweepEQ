import { ChevronDown, ChevronUp, LoaderCircle, Music, Pause, Play, SkipBack, TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useRef } from 'react';
import { useDict, useMusic } from '../lib/context';
import { useFrames } from '../lib/useFrames';
import type { Side } from '../lib/useProgram';
import { EqSelect } from './EqSelect';
import { FileButton } from './FileButton';
import { Segmented } from './Segmented';
import { PlaybackNotice, VolumeControl } from './VolumeControl';
import { Waveform } from './Waveform';

/** The music player in the corner. It stays the same from page to page, and opens for everything but play and A/B. */
export function Player() {
  const t = useDict();
  const { track, shown, open, setOpen, loading, error } = useMusic();
  const opener = useRef<HTMLButtonElement>(null);
  const closer = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(open);

  useEffect(() => {
    if (wasOpen.current !== open) (open ? closer : opener).current?.focus();
    wasOpen.current = open;
  }, [open]);

  if (!shown) return null;
  return (
    <section
      className={`player${open ? ' open' : ''}${track ? '' : ' empty'}`}
      aria-label={t.music.player}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) setOpen(false);
      }}
    >
      {error && (
        <p className="notice error" role="alert">
          <TriangleAlert aria-hidden />
          {t.music.errors[error]}
        </p>
      )}
      {!track ? (
        <FileButton className="player-add">
          {loading ? <LoaderCircle aria-hidden className="spin" /> : <Music aria-hidden />}
          {loading ? t.music.reading : t.music.add}
        </FileButton>
      ) : open ? (
        <Full closer={closer} />
      ) : (
        <Mini opener={opener} />
      )}
    </section>
  );
}

function PlayPause({ className }: { className: string }) {
  const t = useDict();
  const { player, playing, ready, failed } = useMusic();
  const label = playing ? t.music.pause : t.play;
  return (
    <button
      type="button"
      className={`${className}${playing ? ' on' : ''}`}
      aria-label={label}
      disabled={!ready && !playing}
      onClick={() => (playing ? player.pause() : player.play())}
    >
      {playing ? <Pause aria-hidden /> : ready || failed ? <Play aria-hidden /> : <LoaderCircle aria-hidden className="spin" />}
    </button>
  );
}

function Mini({ opener }: { opener: React.RefObject<HTMLButtonElement | null> }) {
  const t = useDict();
  const music = useMusic();
  const { player, track, playing, playingRange, loading, ready, failed, eqs, heard, setSide, setOpen } = music;
  const line = useRef<HTMLElement>(null);
  const { seconds } = track!;
  const place = useCallback(() => {
    const at = playingRange.from + (player.position() ?? 0);
    if (line.current) line.current.style.width = `${(at / seconds) * 100}%`;
  }, [player, playingRange, seconds]);
  useFrames(place, playing);

  const name = t.music.eqs[eqs[heard === 'a' ? 0 : 1]?.id ?? 'original'];
  return (
    <>
      <span className="mini-track" aria-hidden>
        <i className="mini-line" ref={line} />
      </span>
      <PlayPause className="play mini-play" />
      <button type="button" className="mini-info" ref={opener} aria-label={t.music.open} onClick={() => setOpen(true)}>
        <span>
          <b>{track!.name}</b>
          <small>{loading ? t.music.reading : failed ? t.music.measureFailed : ready ? name : t.music.measuring}</small>
        </span>
        <ChevronUp aria-hidden />
      </button>
      <button
        type="button"
        className={`ab${heard === 'b' ? ' b' : ''}`}
        aria-label={t.music.toggle(name)}
        disabled={!eqs[1]}
        onClick={() => setSide(heard === 'a' ? 'b' : 'a')}
      >
        {(['a', 'b'] as const).map((side) => (
          <span key={side} className={side === heard ? 'on' : undefined}>
            {side.toUpperCase()}
          </span>
        ))}
      </button>
    </>
  );
}

function Full({ closer }: { closer: React.RefObject<HTMLButtonElement | null> }) {
  const t = useDict();
  const music = useMusic();
  const { player, track, range, playingRange, ready, setSection, setWhole, remove, setOpen } = music;
  const { loading, measuring, tooQuiet, failed, retry, playing, silent } = music;
  const { eqs, heard, setSide, choice, setChoice, onBlind } = music;
  const m = t.music;

  const note = loading ? m.reading : measuring ? m.measuring : !failed && !tooQuiet && eqs[1] ? m.matched : '';
  return (
    <>
      <div className="player-head">
        <strong>{track!.name}</strong>
        <FileButton className="text-btn">{m.replace}</FileButton>
        <button type="button" className="text-btn quiet" onClick={remove}>
          {m.remove}
        </button>
        <button type="button" className="icon-btn" ref={closer} aria-label={m.close} onClick={() => setOpen(false)}>
          <ChevronDown aria-hidden />
        </button>
      </div>

      <fieldset className="versions">
        <legend className="sr-only">{m.compare}</legend>
        {(['a', 'b'] as const).map((side: Side, i) => {
          const eq = eqs[i];
          return (
            <div key={side}>
              <label className={eq ? undefined : 'off'}>
                <input
                  type="radio"
                  name="player-side"
                  checked={heard === side}
                  disabled={!eq}
                  onChange={() => setSide(side)}
                />
                <span>
                  <b>{side.toUpperCase()}</b>
                  <small>{eq ? m.eqs[eq.id] : '–'}</small>
                </span>
              </label>
              {!onBlind && (
                <EqSelect
                  label={side.toUpperCase()}
                  value={choice[i]!}
                  onChange={(value) => setChoice(i === 0 ? [value, choice[1]] : [choice[0], value])}
                />
              )}
            </div>
          );
        })}
      </fieldset>

      <Segmented
        label={m.range}
        value={range.whole ? 'whole' : 'section'}
        options={[
          { value: 'whole', label: m.whole },
          { value: 'section', label: m.loop },
        ]}
        onChange={(value) => setWhole(value === 'whole')}
      />
      <Waveform
        track={track!}
        range={range}
        playingRange={playingRange}
        ready={ready}
        onSection={setSection}
        onSeek={(to) => player.seek(to)}
      />
      <div className="player-foot">
        <PlayPause className="play mini-play" />
        <button type="button" className="icon-btn" aria-label={m.restart} disabled={!ready} onClick={() => player.play(0)}>
          <SkipBack aria-hidden />
        </button>
        <VolumeControl note={note} />
      </div>
      {failed ? (
        <p className="hint" role="status">
          {m.measureFailed}{' '}
          <button type="button" className="link" onClick={retry}>
            {t.compress.retry}
          </button>
        </p>
      ) : (
        !measuring && tooQuiet && <p className="hint">{m.tooQuiet}</p>
      )}
      <PlaybackNotice failed={silent} sounding={playing} />
    </>
  );
}
