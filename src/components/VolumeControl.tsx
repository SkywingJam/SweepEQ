import { TriangleAlert, Volume2 } from 'lucide-react';
import { useAudio, useDict } from '../lib/context';
import { fill } from './range';

export function VolumeControl() {
  const t = useDict();
  const { volume, setVolume } = useAudio();
  const percent = Math.round(volume * 100);
  return (
    <div className="volume">
      <label>
        <Volume2 aria-hidden />
        <span className="volume-label">{t.volume}</span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={volume}
          aria-valuetext={`${percent}%`}
          style={fill(volume)}
          onChange={(e) => setVolume(e.target.valueAsNumber)}
        />
        <output>{percent}%</output>
      </label>
      <p className="hint">{t.volumeHint}</p>
    </div>
  );
}

export function AudioNotice() {
  const t = useDict();
  const { failed, mode } = useAudio();
  if (failed) {
    return (
      <p className="notice error" role="alert">
        <TriangleAlert aria-hidden />
        {t.audioFailed}
      </p>
    );
  }
  const isApplePhone = /iPhone|iPad/.test(navigator.userAgent);
  return isApplePhone && mode !== 'idle' ? <p className="hint">{t.silentHint}</p> : null;
}
