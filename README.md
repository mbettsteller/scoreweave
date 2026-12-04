# Staffweave

Staffweave is an independent music education project licensed under [AGPL-3.0-or-later](LICENSE). It uses [Strudel](https://strudel.cc/) for sound.

Copyright (C) 2026 the Staffweave contributors. Staffweave is free software under the GNU Affero General Public License, version 3 or later; see [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

**Source code (AGPL network use).** If you use a running Staffweave instance over a network, you may get its corresponding source code. The source is in the public repository, <https://github.com/mbettsteller/scoreweave> (the repository keeps its earlier name). The **Source code** footer link in the app opens the Source page, which names the exact commit the instance was built from.

Staffweave opens in Backstage. Choose **Record my voice**, allow microphone access and sing one “ah” for two seconds. Your Voice Sound plays an eight-note Melody over a Drum Loop while the score highlights the sounding note. **Stop** silences both parts and **Play again** restarts them from the first beat. The microphone is released after capture. The take stays in memory and can be kept from the instrument demo.

Backstage links to the instrument demo, beat builder, Tune and Exercises. In the **Instrument demo**, press **Play** to hear and follow the four-measure Melody. Choose **Read three notes** to stop the music and name G, A and F on the same staff. A correct answer plays the note on your selected instrument. A wrong answer shows where the picked note sits so you can try again. **Back to the music** starts the demo again from the first measure.

Choose **My voice** in the demo to record a short **Voice Sound**. Trim it, choose an effect, then use it to play the Melody or try the six keys. You can keep up to twelve Voice Sounds under different pictures, edit them later, or export them as WAV files. The browser keeps saved sounds in IndexedDB on this device. Sounds you leave unkept last until you reload or close the page. The demo starts on Piano on a fresh page and takes the current Voice Sound when you arrive directly from Backstage after recording.

The pitch and rhythm lessons also open from the demo. Either lesson stops the demo and offers a way back.

Audition any note from C4 to C5 on the staff or piano with a click, tap, Enter, or Space. The matching note, key and pattern token stay selected after an individual audition. Play phrase follows eight quarter notes across two measures, initially at 60 BPM. Choose 60, 90 or 120 BPM with the Tempo control. During playback, Staffweave estimates which beat you’ll hear next and applies the new tempo there if the audio engine can still adjust that beat. Otherwise the change waits for the next beat that can still be adjusted, if one remains. If the audio engine misses the deadline to schedule a note, you may hear a pause before the remaining notes resume at their intended spacing. Replay starts at the selected tempo. Stop clears the selection and silences playback.

Choose **Practice note naming** to identify a randomly selected note on the treble staff. Check your answer to see the correct note name and your score, then choose **Next note** when you’re ready.

Choose **Open rhythm lesson** to hear a piano measure with notes on beats 1 and 3. Swap a quarter note and a quarter rest, predict which beats will sound, then listen to the changed measure. After all four beats, Staffweave compares your prediction with what you heard. You can also practice identifying a written quarter note and quarter rest.

## Run locally

Use Node.js 26 and npm 12. The lockfile pins the dependencies.

```sh
npm ci
npm run dev
```

Build and serve the production files locally:

```sh
npm run build
npm run preview
```

Run the type check and test the production build in Chromium and Firefox:

```sh
npx playwright install chromium firefox
npm run typecheck
npm test -- --browser=chromium
npm test -- --browser=firefox
```

The browser tests build the app and serve `dist/` with Vite preview.

## Run the production container

From a clean checkout, build the image with rootless Podman and start it with a Compose provider:

```sh
tools/build-image
export SCOREWEAVE_TAG=$(git rev-parse --short HEAD)
podman compose up -d
```

Open <http://127.0.0.1:8080>. The build uses tracked files from the tagged commit. To choose another listening address or port, set `SCOREWEAVE_BIND` or `SCOREWEAVE_PORT` before starting Compose. The default loopback address supports microphone access for local testing. Other devices need HTTPS for recording.

The footer's **Source code** link opens the Source page at `/source/`. The build writes that page and a matching archive of the tracked files, `source/staffweave-<first 12 hex of the commit>.tar.gz`, from the commit it runs: `tools/build-image` passes the commit and the archive into the image build, and a build from a Git checkout reads `HEAD` and runs `git archive`. The page shows the full commit hash, links the archive and a link to that commit in the public repository (never a branch). A build from a checkout with uncommitted changes says so on the page; a build with no commit and no checkout offers no source. The archive is not part of the offline app shell. The product name on the page comes from `src/product.ts`; footer links are list items in `index.html` with a `data-footer` key that the locale resources label.

With the test dependencies and Chromium installed as above, check the running container and the pinned evaluator:

```sh
SCOREWEAVE_BASE_URL="http://127.0.0.1:${SCOREWEAVE_PORT:-8080}" \
  "${SCOREWEAVE_SILENT_BROWSER:?Set the absolute path to the silent browser wrapper}" npm run test:release
pactl list sink-inputs
```

Set `SCOREWEAVE_SILENT_BROWSER` to the absolute path of the maintainer-only silent browser wrapper (not tracked in the repository; it must route Chromium audio to a null sink named `scoreweave_tests`). After the run, verify the browser audio inputs used `scoreweave_tests`.

`npm run test:release` requires a fresh conformance run from `~/src/strudel-upstream` at the revision in `vendor/strudel/COMMIT`. The standalone corpus spec records per-item results under an untracked `.scratch/corpus/` folder.

See the [Strudel update runbook](docs/strudel-update.md) for the monthly compatibility check and the [sound route deployment notes](container/README.md) for the cache mount and disk quota.

Set `SCOREWEAVE_BASE_URL` to another running build to check that origin. The suite then skips the preview server and tests that require the simulated microphone or audio analyser. The smoke test uses Chromium’s audible-tab indicator.

Run `podman compose down` to stop the service. To switch back to a previously built image, export its short commit as `SCOREWEAVE_TAG` and run `podman compose up -d` again.

## Audition integration

- VexFlow 5.11.0 engraves the two measures in SVG. A native button centered on each notehead provides pointer and keyboard access.
- Strudel Core and Mini 1.2.6 query the generated pattern across two cycles. Strudel Web Audio 1.3.0 and SuperDough 1.3.0 play the pitch and rhythm lessons with locally served Salamander Grand Piano samples. The first activation resumes the audio context. The displayed Strudel token and played event come from the same written pitch.
- Phrase highlights follow an estimate of audio output time. If the browser provides no usable output timestamp, the estimate uses the render clock minus any latency the browser reports. Highlight alignment can vary with the browser and audio device.
- The app uses TypeScript 6.0.3 and Vite 8.4.0 with native DOM controls. Playwright 1.61.1 verifies the production build. See the [runtime notices and asset provenance](THIRD_PARTY_NOTICES.md).

### Initial middle C trial

The initial trial used a synthesized tone before the lessons adopted the sampled piano. Chromium 149.0.7827.55 on Linux rendered C4 on the first ledger line below the five treble staff lines. The browser tests verify visible focus, staff and key selection, the outlined `c4` token, and a C4 signal at the Web Audio output for each of the four activation paths. The tests open a fresh page for each path. An analyser attached under the headless shell stopped reporting after the first tone on a reused page, so repeated activations were also checked with the browser's normal audio graph.

In headed Chromium, a 48 kHz system output monitor recorded four separate tones from the staff and piano, each activated by keyboard and pointer. Each measured 261.66 Hz, within 0.04 Hz of equal-tempered C4 at A4 = 440 Hz, and lasted about 0.46–0.47 s. The selected note, key, and token remained visibly outlined. This was a digital output measurement through the normal desktop audio route. Acoustic output and display-to-audio latency were not measured.

At the time of the trial, the audition requested only local HTML, CSS, and JavaScript. Music glyphs are embedded in the JavaScript bundle. Vite reports a chunk-size warning for the combined JavaScript bundle.
