# SweepEQ

SweepEQ helps you tune headphones by ear and fit a parametric EQ curve into fewer filter slots. It runs in your browser, with English and Chinese controls.

## Home page and guided flow

The home page offers three ways in:

- **Start** opens a guided flow for newcomers, one step per screen: prepare the headphones, set the volume, listen through the sweep, mark what sticks out, set each gain blind, adjust the voicing, choose how many bands your EQ has, and copy the result. Each step's button stays disabled until that step has happened, for example until a sweep has played or a mark exists.
- **Already have an EQ? Start from it** takes pasted Equalizer APO text through voicing and the band count to the result.
- **Or use a single tool** opens the five tools directly. Every tool except Listen has a Guide button that jumps to the matching guided step.

The guided flow and the tools share their data, so you can leave one for the other and keep your marks and results. When you choose a fixed number of bands, the flow fits with the Balanced mode and the ±6 dB limit. Choose No limit to keep every band.

## Start from a listening test

Turn your playback volume down before you start. Stop if a tone becomes uncomfortable. Leave inaudible frequencies alone. Every visit starts at 10% volume, and the guided flow asks you to set the volume again before anything plays.

1. Sweep through the frequency range, or press and hold the track to hear a single tone at that spot. Mark a peak where the tone suddenly stands out. To describe a wider region, mark its start and end, with an optional peak between them.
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

These values are a starting point and may change. You can find them in `src/dsp/voicing.ts`. The step shows the curve. To hear it with music, open the Listen tool.

Voicing adds up to five filters before compression. If the fit looks loose, choose more bands.

## Start from existing filters

Paste Equalizer APO text directly into the compressor. It accepts peaking filters (`PK`) and shelves defined with a corner frequency and Q (`LSC` and `HSC`). The default fit targets five bands with a ±6 dB limit per band. You can choose two to ten bands or turn off the limit. The fit ignores the input preamp and calculates a new one from the output curve. You can go back and add voicing to pasted filters too.

- **Balanced** gives extra weight to narrow treble peaks.
- **Peak control** penalizes the fit more heavily when it leaves a marked peak too loud.
- **Tone** favors the broader curve and removes the extra penalty for missed cuts.

The fit uses 640 logarithmically spaced samples at a 48 kHz sample rate. When fitting is necessary, it keeps one compatible low shelf if present and approximates the remaining response with peaking filters. It minimizes weighted squared error in dB. Weight rises from 20 Hz to 100 Hz, reaches its maximum at 8 kHz, and rolls off to zero at 18 kHz. These weights reflect a listening preference. Inspect the edges of the graph if you care about bass extension or very high treble.

The gain limit applies to each filter. Overlapping bands can add up to more than that limit. Check the suggested preamp when moving the result into your player.

## Listen with your own music

The Listen tool plays a whole song, or loops a part of it, and switches between up to four versions while it plays: the original, your corrections (from the listening test or a pasted EQ), the corrections with voicing, and the compressed result. A version that does not exist yet, or would not sound different, stays disabled. The corrections come from the Sweep and Tune tools or from an EQ pasted in Compress, the voicing from Voicing, and the compressed version from Compress. Change the EQ there and the versions follow.

**Whole song** plays from the start to the end and stops there. Tap the waveform or use the slider to move to another place. **Loop a section** repeats any part from 1 second up to the whole song, and the end of the loop blends into its start over 20 ms. Changing between the two while music plays stays at the same moment if the section contains it. The music also keeps its place when you switch versions. Keys 1 to 4 choose a version. The music pauses when you leave the tool or the window.

A file can have up to 200 MB and 20 minutes. Decoded stereo at 48 kHz takes about 23 MB per minute. A loop needs a copy of its section, and measuring needs another copy until it is done.

Playback uses the filters the curves show, at 48 kHz where the browser allows it. The browser's own filter nodes ignore the Q of a shelf, so the app calculates its own coefficients.

### Loudness matching

A louder version usually sounds better, so all versions are brought to one loudness. Each version of the song or section is measured with the integrated loudness of ITU-R BS.1770. The shared level is never above the original, and leaves every version at least 1 dB below full scale with peaks between samples included. There is no limiter. Measuring a long song takes a few seconds, and results are kept while the song is loaded, so going back to an earlier choice is quick. These limits remain:

- The measurement models an average listener. It knows nothing about your hearing, headphones or volume, and at low volume it overrates how well you hear bass.
- It is one value for everything that plays. Single moments can still differ in level, above all in a whole song. For a close comparison, loop an even section. A new section is matched again.
- A strong boost makes every version quieter, because the shared level has to leave room for it.
- The gains apply to this comparison only. Use the suggested preamp from the result in your player.

### Blind tests

- **ABX** asks whether you can hear a difference. X is secretly A or B, and you say which. The result gives the number of right answers and how often guessing would do at least as well.
- **A/B** asks which version you prefer. Both are hidden and swapped at random. The result counts the votes and how often chance alone would be at least as one-sided.

The number of trials is fixed before the start, and answers are revealed only at the end. A test you stop early gives no verdict. Each trial is an independent coin toss, drawn from an order code that the result shows. Enter that code again to repeat the same order. In a loop, each trial starts over at the beginning of the section. In a whole song, it starts over at the place where the test began or that you last moved to. A result above chance means you heard something in this music with this setup. A result at chance does not prove that two versions are the same.

## Privacy and saving

Audio generation and fitting run locally. SweepEQ needs no account or microphone, and nothing is uploaded.

Progress and results are saved in this browser's local storage, so a later visit can continue: your marks, listening passes, voicing, pasted EQ text, compression options and last result, and the last guided step. The volume, an unfinished blind pass, your music and blind test results with music are not saved. A music file is only read into memory and is gone when you close the page. To remove the saved data, choose **Clear saved data** on the home page. Your language and theme choices are kept separately; clearing the site data in your browser removes those too.

If you report a problem publicly, use a synthetic example and omit any personal preset names.

## Development

Use Node.js 24.15 or later and npm.

```sh
npm ci
npm run dev
```

Run `npm test` and `npm run build` to check the project.

`npm run build:offline` writes the whole app into one file, `dist-offline/sweepeq-offline.html`, that opens from disk without a server. It keeps its own saved progress, apart from the website.

`npm run verify:listen` checks the Listen tool in Chromium and WebKit with synthetic audio: filter response, loudness against ffmpeg, clicks when switching and looping, a song longer than three minutes played to its end, blind tests and phone layouts. It makes no sound and takes about 15 minutes, because the long song runs in real time in both browsers. It needs ffmpeg and Playwright with both browsers, either in the project or from a global `@playwright/cli`.

GitHub Actions publishes only the contents of `dist/` to GitHub Pages after a successful build on `main`.
