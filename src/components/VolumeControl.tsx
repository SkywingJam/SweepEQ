import { TriangleAlert, Volume2 } from 'lucide-react';
import { useAudio, useDict } from '../lib/context';
import { fill } from './range';

/** The tools show a label and a hint. `compact` is the single row of the guided volume step. */
export function VolumeControl({ compact }: { compact?: boolean }) {
  const t = useDict();
  const { volume, setVolume } = useAudio();
  const percent = Math.round(volume * 100);
  const slider = (
    <input
      type="range"
      min={0}
      max={1}
      step={0.01}
      value={volume}
      aria-label={compact ? t.volume : undefined}
      aria-valuetext={`${percent}%`}
      style={fill(volume)}
      onChange={(e) => setVolume(e.target.valueAsNumber)}
    />
  );
  if (compact) {
    return (
      <div className="vol">
        <Volume2 aria-hidden />
        {slider}
        <output>{percent}%</output>
      </div>
    );
  }
  return (
    <div className="volume">
      <label>
        <Volume2 aria-hidden />
        <span className="volume-label">{t.volume}</span>
        {slider}
        <output>{percent}%</output>
      </label>
      <p className="hint">{t.volumeHint}</p>
    </div>
  );
}

export function AudioNotice() {
  const { failed, mode } = useAudio();
  return <PlaybackNotice failed={failed} sounding={mode !== 'idle'} />;
}

export function PlaybackNotice({ failed, sounding }: { failed: boolean; sounding: boolean }) {
  const t = useDict();
  if (failed) {
    return (
      <p className="notice error" role="alert">
        <TriangleAlert aria-hidden />
        {t.audioFailed}
      </p>
    );
  }
  const isApplePhone = /iPhone|iPad/.test(navigator.userAgent);
  return isApplePhone && sounding ? <p className="hint">{t.silentHint}</p> : null;
}
