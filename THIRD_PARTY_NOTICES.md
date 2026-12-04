# Third-party notices

Staffweave is licensed under [AGPL-3.0-or-later](LICENSE). The [Staffweave lockfile](package-lock.json) records packages installed by Staffweave and the local paths to its Strudel bundles. The [pinned Strudel lockfile](https://codeberg.org/uzu/strudel/src/commit/1686ff877c4090b93497c9cef9c0a639e2035bf7/pnpm-lock.yaml) records the registry versions used to rebuild those bundles. The rebuild's rendered modules identify the packages that contribute code and WebAssembly. Both lockfiles also include packages used during development and build time.

| Runtime dependency | License and upstream notices |
| --- | --- |
| Vendored Strudel music packages and SuperDough | AGPL-3.0-or-later, © Strudel contributors. [Pin and rebuild instructions](vendor/strudel/README.md), [license](vendor/strudel/LICENSE), [pinned corresponding source](https://codeberg.org/uzu/strudel/src/commit/1686ff877c4090b93497c9cef9c0a639e2035bf7) |
| `@codemirror/*`, `@lezer/*`, `@marijn/find-cluster-break`, `style-mod`, `w3c-keyname`, vendored `@tonaljs/*` | MIT. [Distributed learning editor dependency notices](public/notices/learning-editor-dependencies.txt) |
| `vexflow` 5.11.0 | MIT, © 2023–2026 VexFlow contributors and © 2010–2022 Mohit Muthanna Cheppudira. See `LICENSE` and `AUTHORS.md`. [VexFlow source](https://github.com/vexflow/vexflow) |
| `fraction.js` 5.2.1, `nanostores` 0.11.3 | MIT. [Distributed Fraction.js notices](public/notices/Fraction.txt), [distributed Nano Stores notice](public/notices/Nanostores.txt) |
| `web-tree-sitter` 0.24.7, `tree-sitter-haskell` 0.23.1, `soundfont2` 0.4.0, Peggy 4.2.0 parser runtime | MIT. [Distributed bundled music dependency notices](public/notices/bundled-music-dependencies.txt) |
| `sfumato` 0.1.2, `chord-voicings` 0.0.1 | ISC, as declared by the respective packages. The distributed notice includes their author attribution and the standard ISC text. [Distributed bundled music dependency notices](public/notices/bundled-music-dependencies.txt) |
| `structured-clone-es` 1.0.0 | ISC. See `LICENSE.md` and VexFlow's `licenses/structured-clone-es.md`. |
| `acorn` 8.19.0 (Staffweave) and 8.14.0 (Strudel), `estree-walker` 3.0.3 | MIT. See [distributed transpiler dependency notices](public/notices/transpiler-dependencies.txt). |
| `escodegen` 2.1.0, `estraverse` 5.3.0, `esutils` 2.0.3 | BSD-2-Clause. See [distributed transpiler dependency notices](public/notices/transpiler-dependencies.txt). |
| `source-map` 0.6.1 | BSD-3-Clause. See [distributed transpiler dependency notices](public/notices/transpiler-dependencies.txt). |
| `eslint-scope` 8.4.0, `esrecurse` 4.3.0 | BSD-2-Clause. [Distributed learning-code analysis notices](public/notices/learning-code-analysis.txt) |

The build does not include the Kabelsalat sound engine or the Dough engine (`dough.wasm` and its worklet). `K()` is played by Staffweave's own signal-graph engine in `src/dsp/`, an original AGPL-3.0-or-later implementation written from public documentation and textbook specifications (documented in a maintainer clean-room log kept outside the repository). It borrows no code from those engines. Code that uses `.dough()` shows a message that it works on strudel.cc only. Staffweave supplies its own player and scheduling.

Strudel's SoundFont playback bundles `soundfont2` 0.4.0 through `sfumato`. The upstream SoundFont package also declares 0.5.0, which has the same MIT notice. Staffweave installs Fraction.js 5.3.4 for TypeScript declarations. The browser uses the 5.2.1 implementation bundled by Strudel.

## Learning Editor reference

The Learning Editor adapts descriptions and code examples from the Strudel contributors under AGPL-3.0-or-later. The [pinned Strudel source](https://codeberg.org/uzu/strudel/src/commit/a261d47b4e5502fc5c80b14025992b736b26cd5d) contains the original comments and license. Staffweave normalizes the generated documentation, selects functions available in the editor and supplies offline examples where needed. See [reference regeneration](tools/learning-editor/README.md).

## Generated browser helper

Vite 8.4.0 uses Rolldown 1.3.4 to emit the modulepreload polyfill, which adapts Guy Bedford's es-module-shims. The [distributed MIT notices](public/notices/modulepreload-polyfill.txt) preserve the original credits. [Pinned polyfill source and attribution](https://github.com/rolldown/rolldown/tree/7b6091df36258c6c908243ec15549872275e4413/crates/rolldown_plugin_vite_module_preload_polyfill)

## Assets used in the lesson

- The `vexflow/bravura` entry embeds Bravura for music glyphs and Academico regular and bold for text. Both are under SIL Open Font License 1.1. Their copyright and license texts are shipped by VexFlow in `licenses/Bravura.txt` and `licenses/Academico.txt`. The treble clef and notehead are Bravura glyphs. [VexFlow font packages](https://github.com/vexflow/vexflow-fonts)
- Staffweave draws the piano keys and Loom ornaments with CSS and HTML.
- Bricolage Grotesque, Figtree and JetBrains Mono use SIL Open Font License 1.1. The WOFF2 assets are Latin and Latin Extended subsets of the Google Fonts distributions. The upstream copyright and license statements designate no reserved font names in these distributions. [Bricolage Grotesque source](https://github.com/google/fonts/tree/main/ofl/bricolagegrotesque) · [Bricolage Grotesque OFL](public/notices/BricolageGrotesque.txt) · [Figtree source](https://github.com/google/fonts/tree/main/ofl/figtree) · [Figtree OFL](public/notices/Figtree.txt) · [JetBrains Mono source](https://github.com/google/fonts/tree/main/ofl/jetbrainsmono) · [JetBrains Mono OFL](public/notices/JetBrainsMono.txt)
- The pitch and rhythm lessons use Alexander Holm’s *Salamander Grand Piano V3* velocity-8 recordings (C4, D♯4, F♯4, A4 and C5) under CC BY 3.0. Staffweave converted the recordings to 22,050 Hz mono, cropped them to 0.9 seconds with a 120 ms fade, and padded them to one second. Strudel transposes the closest recording for each written pitch. The C4 asset is shared with the instrument demo's stem generator. [Pinned recordings](https://github.com/felixroos/dough-samples/tree/9eacfc86ec4393e68a463ff52b01c19cfaa77f38/piano) · [Upstream attribution](https://github.com/felixroos/dough-samples/tree/9eacfc86ec4393e68a463ff52b01c19cfaa77f38) · [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)

## Static distribution

The lesson footer opens the [component credits and license index](public/notices/index.html). Vite copies this directory into every static build. It includes the SuperDough processor adaptations and reverb generator header, the VexFlow author list and the distributed font licenses, including the reserved names for Bravura and Academico. Review the index and accompanying license snapshots when updating the lockfile.

## Instrument demo audio and illustrations

- `src/assets/demo-piano.wav` uses Alexander Holm's *Salamander Grand Piano V3* C4 velocity-8 recording under CC BY 3.0. Staffweave converted it to 22,050 Hz mono, cropped and faded the sample, resampled it for the Melody pitches, and arranged and normalized the result as a four-measure stem. [Pinned piano recording](https://github.com/felixroos/dough-samples/blob/9eacfc86ec4393e68a463ff52b01c19cfaa77f38/piano/C4v8.mp3) · [Upstream attribution](https://github.com/felixroos/dough-samples/tree/9eacfc86ec4393e68a463ff52b01c19cfaa77f38) · [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)
- `src/assets/demo-accompaniment.wav` contains Staffweave's original synthesis for the same sketch. The bass uses two sine harmonics, the kick uses a decaying pitch sweep, and the snare uses seeded filtered noise.
- The editable stem generator and prepared C4 sample are in [tools/demo-audio](tools/demo-audio/README.md). The prepared sample carries the same CC BY 3.0 attribution as the piano stem.
- The two signed 16-bit PCM stems were rendered at the listening sketch's original levels, each 189,000 frames at 22,050 Hz. This is exactly 16 beats at 112 BPM. Their sum matches the accompanied sketch to within one quantization step per sample over those four measures.
- The marimba uses original Staffweave synthesis. A wooden mallet strike is modeled with a short attack and four decaying sine modes, tuned for each Melody pitch. The browser renders the notes from `src/instrument-demo-audio.ts` without third-party recordings.
- The piano, marimba, and singing Voice Sound are original Staffweave illustrations drawn with CSS and HTML. Their editable source is in `src/instrument-demo-illustration.ts` and `src/style.css` and is distributed under Staffweave's AGPL-3.0-or-later license.


## Drum Loop samples

The bundled drum samples are from the Versilian Community Sample Library by Versilian Studios LLC. Staffweave mixed stereo channels to mono, resampled the clap to 44.1 kHz, trimmed leading silence and room tails, faded the edges, and levelled the attacks. The resulting samples are 44.1 kHz mono 16-bit PCM WAV files. [Original recordings and regeneration instructions](tools/drum-audio/README.md) · [Upstream CC0 1.0 Universal license](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/LICENSE) · [Distributed license](public/notices/VCSL-CC0.txt)

| Bundle | Sound | Pinned recording |
| --- | --- | --- |
| `src/assets/drums/bd.wav` | Kick | [BDrumNew_hit_v3_rr1_Sum.wav](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Membranophones/Struck%20Membranophones/Bass%20Drum%201/BDrumNew_hit_v3_rr1_Sum.wav) |
| `src/assets/drums/sd.wav` | Snare | [Snare3M_HitSN_v4_rr1_Mid.wav](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Membranophones/Struck%20Membranophones/Snare%20Drum%2C%20Modern%202/Snare3M_HitSN_v4_rr1_Mid.wav) |
| `src/assets/drums/hh.wav` | Closed hi-hat | [HiHat_HitC_v3_rr1_Mid.wav](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Idiophones/Struck%20Idiophones/Hi-Hat%20Cymbal/HiHat_HitC_v3_rr1_Mid.wav) |
| `src/assets/drums/cp.wav` | Clap | [Clap_rr1.wav](https://github.com/sgossner/VCSL/blob/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Idiophones/Struck%20Idiophones/Claps/Clap_rr1.wav) |

## Learning Editor sounds

- `bd`, `sd`, `hh` and `cp` use the matching default banks from **Uzu Drumkit**, including all indexed variants. Switch Angel contributed synthesized recordings and Mot4i contributed samples. Staffweave ships the 20 WAV files as published. [Pinned recordings and credits](https://github.com/tidalcycles/uzu-drumkit/tree/2f3e05c70ab4d73ad053a1467adec89bd27377a0) · [Strudel sound map](https://github.com/tidalcycles/uzu-drumkit/blob/2f3e05c70ab4d73ad053a1467adec89bd27377a0/strudel.json) · [Distributed Unlicense](public/notices/Uzu-drumkit-Unlicense.txt)
- `marimba` uses the ten Outrigger soft recordings in Strudel's VCSL bank, by Versilian Studios LLC under CC0 1.0. Staffweave converted the recordings to 22,050 Hz mono signed 16-bit PCM and levelled each peak to −14 dBFS using constant gain. The source named C4 measures approximately 525 Hz and the B4 source approximately 988 Hz. The editor halves the sample playback rate so written A4 sounds at approximately 440 Hz, and by default gives a note its written duration. [Pinned recordings](https://github.com/sgossner/VCSL/tree/c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Idiophones/Struck%20Idiophones/Marimba) · [Strudel sound map](https://github.com/felixroos/dough-samples/blob/9eacfc86ec4393e68a463ff52b01c19cfaa77f38/vcsl.json) · [Distributed CC0 1.0](public/notices/VCSL-CC0.txt)
- `piano` uses the five prepared *Salamander Grand Piano V3* recordings credited above, by Alexander Holm under CC BY 3.0. Strudel transposes these roots for the editor's pitches. [Pinned recordings](https://github.com/felixroos/dough-samples/tree/9eacfc86ec4393e68a463ff52b01c19cfaa77f38/piano) · [Upstream attribution](https://github.com/felixroos/dough-samples/tree/9eacfc86ec4393e68a463ff52b01c19cfaa77f38) · [Distributed CC BY 3.0](public/notices/CC-BY-3.0.txt)
- `triangle` (the bass sound), `sine`, `square` and `sawtooth` (also named `saw`) are built-in Strudel/SuperDough synthesis under AGPL-3.0-or-later. They require no sample recordings. [Pinned synthesis source](https://codeberg.org/uzu/strudel/src/commit/a261d47b4e5502fc5c80b14025992b736b26cd5d/packages/superdough/synth.mjs) · [Distributed AGPL-3.0](public/notices/AGPL-3.0.txt)

Copied Strudel keeps the learner's sample controls and replaces `._staff()` with `._pianoroll()`. The marimba correction and local sample levels apply within Staffweave. Upstream playback uses the bank's original rate and sample envelope defaults, so the copied part can sound an octave higher and ring longer on strudel.cc.
