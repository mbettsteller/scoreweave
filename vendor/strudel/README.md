# Pinned Strudel packages

The full revision is in [COMMIT](COMMIT). The build uses the local upstream working repository at `~/src/strudel-upstream` and its frozen pnpm lockfile. Run `npm ci` and `node tools/rebuild-strudel.mjs` from the ScoreWeave checkout. The script archives that revision into a temporary directory, builds selected ESM entry points and copies their output here. It leaves the clone and its checked-out revision in place. Pass `--check` to compare a clean rebuild byte for byte with the vendored output.

The deployed [Web Audio asset](https://strudel.cc/_astro/spectrum.lGLadU8M.js) contained the WAV export checkpoint code introduced in the pinned merge. Its last-modified time, November 30, 2026 at 23:22:06 UTC, is consistent with the merge at 23:21:03 UTC. The public asset did not expose a literal commit identifier.

The build shares one Pattern implementation and one SuperDough sound registry. The selected entry points omit the REPL, its scheduler and hardware integrations. The rebuild script records the changes to the upstream entry points and preserves ScoreWeave's existing audio scheduling calls. It then runs `tools/strudel-dsp-exclusion.mjs`, which removes the Kabelsalat sound engine (generic worklet and graph compiler) and the Dough engine (`dough.wasm` and its worklet), because their provenance is not clear enough to ship. `K()` and `dough()` stay unbound and the editor reports them as working on strudel.cc only. `tests/dsp-exclusion.spec.ts` checks this tree and `tests/release-artifact.spec.ts` checks the build.

The build also copies the website metadata parser and records excluded integration names from the pinned package sources.

Corresponding upstream source is identified by the full commit in [COMMIT](COMMIT) in [the upstream repository](https://codeberg.org/uzu/strudel). See [LICENSE](LICENSE) and the original source notices for upstream authorship and terms.
