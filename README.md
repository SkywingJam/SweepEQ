# SweepEQ

SweepEQ helps you tune headphones by ear and fit a parametric EQ curve into fewer filter slots. It runs in your browser, with English and Chinese controls.

## Start from a listening test

Turn your playback volume down before you start. Stop if a tone becomes uncomfortable. Leave inaudible frequencies alone.

1. Sweep through the frequency range or move to a single tone. Mark a peak where the tone suddenly stands out. To describe a wider region, mark its start and end, with an optional peak between them.
2. Adjust the gain by ear against filtered pink noise. The order of the bands and their starting gains are randomized.
3. Shape the result to your taste, or leave the voicing sliders centred to skip this step.
4. Keep the full set of filters, or fit it to the number of slots on your device. Compare the curves before copying the Equalizer APO settings.

A sweep records what stood out to you during that listening session. Headphone position, seal and playback volume can change the result.

## Voicing

Four sliders add ordinary filters on top of your corrections. They work with a listening test, with pasted filters, or from a flat curve. Each one covers ±6 dB.

| Slider | Directions | Filters |
| --- | --- | --- |
| Temperature | Cooler, warmer | Opposite low and high shelves at 1 kHz, Q 0.3, each with half the gain |
| Bass | Less, more | Low shelf at 100 Hz, Q 0.7 |
| Treble | Darker, brighter | High shelf at 8 kHz, Q 0.7 |
| Soundstage | Closer, wider | Peak at 1.5 kHz, Q 1, lowered as the stage gets wider |

These values are a starting point and may change. You can find them in `src/dsp/voicing.ts`. The step shows the curve but has no audio preview yet.

Voicing adds up to five filters before compression. If the fit looks loose, choose more bands.

## Start from existing filters

Paste Equalizer APO text directly into the compressor. It accepts peaking filters (`PK`) and shelves defined with a corner frequency and Q (`LSC` and `HSC`). The default fit targets five bands with a ±6 dB limit per band. You can choose two to ten bands or turn off the limit. The fit ignores the input preamp and calculates a new one from the output curve. You can go back and add voicing to pasted filters too.

- **Balanced** gives extra weight to narrow treble peaks.
- **Peak control** penalizes the fit more heavily when it leaves a marked peak too loud.
- **Tone** favors the broader curve and removes the extra penalty for missed cuts.

The fit uses 640 logarithmically spaced samples at a 48 kHz sample rate. When fitting is necessary, it keeps one compatible low shelf if present and approximates the remaining response with peaking filters. It minimizes weighted squared error in dB. Weight rises from 20 Hz to 100 Hz, reaches its maximum at 8 kHz, and rolls off to zero at 18 kHz. These weights reflect a listening preference. Inspect the edges of the graph if you care about bass extension or very high treble.

The gain limit applies to each filter. Overlapping bands can add up to more than that limit. Check the suggested preamp when moving the result into your player.

## Privacy

Audio generation and fitting run locally. SweepEQ needs no account or microphone. It does not send your markers or EQ settings to a server. If you report a problem publicly, use a synthetic example and omit any personal preset names.

## Development

Use Node.js 24.15 or later and npm.

```sh
npm ci
npm run dev
```

Run `npm test` and `npm run build` to check the project. GitHub Actions publishes only the contents of `dist/` to GitHub Pages after a successful build on `main`.
