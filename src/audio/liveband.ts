import type { Band } from '../dsp/bands';

/** A band whose gain can move while the music runs, without any change to the audio graph. */
export interface LiveBand {
  input: AudioNode;
  output: AudioNode;
  /** Moves to a gain in dB, smoothly when a time constant is given. */
  set(gain: number, glide?: number): void;
}

/**
 * The same digital filter as `bandSection`, from nodes whose parameters can be
 * automated. A BiquadFilterNode has peaks with a Q but shelves without one. So a
 * shelf is put together from what is left of the sound (the input), and the band
 * and edge filters that share its poles:
 *
 *   low shelf  = input + (A - 1) bandpass + (A^2 - 1) lowpass,  poles at f / sqrt(A)
 *   high shelf = input + (A - 1) bandpass + (A^2 - 1) highpass, poles at f * sqrt(A)
 *
 * At 0 dB only the input is left.
 *
 * Moving parameters matters in Safari: there, every node that is connected or
 * disconnected while music runs costs a few milliseconds of it.
 */
export function buildLiveBand(ctx: BaseAudioContext, band: Band): LiveBand {
  const put = (param: AudioParam, value: number, glide?: number) => {
    if (glide === undefined) param.value = value;
    else {
      param.cancelScheduledValues(ctx.currentTime);
      param.setTargetAtTime(value, ctx.currentTime, glide);
    }
  };
  const filter = (type: BiquadFilterType, q: number) => {
    const node = ctx.createBiquadFilter();
    node.type = type;
    node.Q.value = q;
    return node;
  };

  if (band.type === 'PK') {
    const peak = filter('peaking', band.q);
    peak.frequency.value = band.freq;
    const set = (gain: number, glide?: number) => put(peak.gain, gain, glide);
    set(band.gain);
    return { input: peak, output: peak, set };
  }

  const low = band.type === 'LSC';
  const input = ctx.createGain();
  const output = ctx.createGain();
  input.connect(output);
  const middle = filter('bandpass', band.q);
  // Edge filters take their Q in dB.
  const edge = filter(low ? 'lowpass' : 'highpass', 20 * Math.log10(band.q));
  const [middleGain, edgeGain] = [ctx.createGain(), ctx.createGain()];
  input.connect(middle).connect(middleGain).connect(output);
  input.connect(edge).connect(edgeGain).connect(output);

  const corner = Math.tan((Math.PI * Math.min(band.freq, ctx.sampleRate * 0.499)) / ctx.sampleRate);
  const set = (gain: number, glide?: number) => {
    const A = 10 ** (gain / 40);
    const poles = low ? corner / Math.sqrt(A) : corner * Math.sqrt(A);
    const freq = (Math.atan(poles) * ctx.sampleRate) / Math.PI;
    put(middle.frequency, freq, glide);
    put(edge.frequency, freq, glide);
    put(middleGain.gain, A - 1, glide);
    put(edgeGain.gain, A * A - 1, glide);
  };
  set(band.gain);
  return { input, output, set };
}
