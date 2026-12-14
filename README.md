# SweepEQ

SweepEQ helps you tune headphones by ear and fit a parametric EQ curve into fewer filter slots. It runs in your browser, with English and Chinese controls.

## Home page and guided flow

The home page offers three ways in:

- **Start** opens a guided flow for newcomers, one step per screen: prepare the headphones, set the volume, listen through the sweep, mark what sticks out, set each gain blind, adjust the voicing, choose how many bands your EQ has, and copy the result. Each step's button stays disabled until that step has happened, for example until a sweep has played or a mark exists.
- **Already have an EQ? Start from it** takes pasted Equalizer APO text through voicing and the band count to the result.
- **Or use a single tool** opens the five tools directly. Every tool except Blind has a Guide button that jumps to the matching guided step.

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

These values are a starting point and may change. You can find them in `src/dsp/voicing.ts`. The step shows the curve, and the music player lets you hear it while you move a slider.

Voicing adds up to five filters before compression. If the fit looks loose, choose more bands.

## Start from existing filters

Paste Equalizer APO text directly into the compressor. It accepts peaking filters (`PK`) and shelves defined with a corner frequency and Q (`LSC` and `HSC`). The default fit targets five bands with a ±6 dB limit per band. You can choose two to ten bands or turn off the limit. The fit ignores the input preamp and calculates a new one from the output curve. You can go back and add voicing to pasted filters too.

- **Balanced** gives extra weight to narrow treble peaks.
- **Peak control** penalizes the fit more heavily when it leaves a marked peak too loud.
- **Tone** favors the broader curve and removes the extra penalty for missed cuts.

The fit uses 640 logarithmically spaced samples at a 48 kHz sample rate. When fitting is necessary, it keeps one compatible low shelf if present and approximates the remaining response with peaking filters. It minimizes weighted squared error in dB. Weight rises from 20 Hz to 100 Hz, reaches its maximum at 8 kHz, and rolls off to zero at 18 kHz. These weights reflect a listening preference. Inspect the edges of the graph if you care about bass extension or very high treble.

The gain limit applies to each filter. Overlapping bands can add up to more than that limit. Check the suggested preamp when moving the result into your player.

## Hear it with your own music

A small music player sits in the corner of every page with an EQ to hear, and at the bottom of the screen on phones. Choose a song and it plays on while you move between pages. One button goes back and forth between **A** and **B**, which are no EQ and the latest EQ at first. The player stays away from the pages that make their own test sounds, such as the sweep, and keeps its place until you are back.

The voicing sliders can be heard while they move. The new loudness is predicted from the spectrum of the music at once, and measured as soon as the slider rests.

Open the player for the rest:

- **A and B** can be any two of: no EQ, the corrections (from the listening test or a pasted EQ), the corrections with voicing, and the compressed result. **Latest EQ** follows your work through the steps. An EQ that does not exist yet stays disabled.
- **Whole song** plays from the start to the end and stops there. **Loop a section** repeats any part from 1 second up to the whole song, and the end of the loop blends into its start over 20 ms. Changing between the two while music plays stays at the same moment if the section contains it.
- The volume, another song, and removing the song.

The music pauses when the window loses focus. A file can have up to 200 MB and 20 minutes. Decoded stereo at 48 kHz takes about 23 MB per minute. A loop needs a copy of its section, and measuring needs another copy until it is done.

Playback uses the filters the curves show, at 48 kHz where the browser allows it. The browser's own shelves ignore Q, so the app calculates its own coefficients, or builds a shelf from filters that share its poles where a slider moves it.

### Loudness matching

A louder EQ usually sounds better, so all of them are brought to one loudness. The song or section is measured with the integrated loudness of ITU-R BS.1770 after each EQ. The shared level is never above the original, and leaves every EQ at least 1 dB below full scale with peaks between samples included. There is no limiter. Measuring a long song takes a few seconds, and results are kept while the song is loaded. These limits remain:

- The measurement models an average listener. It knows nothing about your hearing, headphones or volume, and at low volume it overrates how well you hear bass.
- It is one value for everything that plays. Single moments can still differ in level, above all in a whole song. For a close comparison, loop an even section.
- A strong boost makes everything quieter, because the shared level has to leave room for it.
- While a slider moves, the prediction can be off by a few tenths of a dB in loudness and by more in peak level.
- The gains apply to this comparison only. Use the suggested preamp from the result in your player.

### Blind test

The Blind tool finds out which of two EQs you prefer without their names. Compare no EQ with yours, any two versions, or paste an EQ from elsewhere on either side. There are eight rounds. In each, A and B are swapped at random, and you pick the one you like better, or neither. Every round starts over at the same place in the music: the beginning of the loop, or where you last moved to in a song.

Seven votes out of eight count as a clear preference. Someone without any preference gets there by chance in about 7 of 100 tests. A test you stop early gives no verdict.

## Privacy and saving

Audio generation and fitting run locally. SweepEQ needs no account or microphone, and nothing is uploaded.

Progress and results are saved in this browser's local storage, so a later visit can continue: your marks, listening passes, voicing, pasted EQ text, compression options and last result, and the last guided step. The volume, an unfinished blind pass, your music, an EQ pasted for a blind test and the result of that test are not saved. A music file is only read into memory and is gone when you close the page. To remove the saved data, choose **Clear saved data** on the home page. Your language and theme choices are kept separately; clearing the site data in your browser removes those too.

If you report a problem publicly, use a synthetic example and omit any personal preset names.

## Development

Use Node.js 24.15 or later and npm.

```sh
npm ci
npm run dev
```

Run `npm test` and `npm run build` to check the project.

`npm run build:offline` writes the whole app into one file, `dist-offline/sweepeq-offline.html`, that opens from disk without a server. It keeps its own saved progress, apart from the website.

`npm run verify:listen` checks the music player and the blind test in Chromium and WebKit with synthetic audio: filter response, loudness against ffmpeg, clicks when switching, looping and moving a slider, a song longer than three minutes played to its end across pages, and layouts. It makes no sound and takes about 15 minutes, because the long song runs in real time in both browsers. Add `-- --short` to play only its last half minute. It needs ffmpeg and Playwright with both browsers, either in the project or from a global `@playwright/cli`.

GitHub Actions publishes only the contents of `dist/` to GitHub Pages after a successful build on `main`.
