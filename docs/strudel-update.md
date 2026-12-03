# Update the pinned Strudel build

Check the production build on `strudel.cc` every month. When a real shared link fails in ScoreWeave, start this check immediately. Reproduce the link on both sites and keep it as a regression case when its source can be shared. If both sites already use the same revision, investigate the compatibility failure against that pin.

## Identify the production revision

Fetch in the existing upstream clone. Keep its checkout in place and use the clone for all upstream Git history and source reads.

```sh
upstream="$HOME/src/strudel-upstream"
git -C "$upstream" fetch origin
```

Read the live `https://strudel.cc/` HTML, its response headers and the JavaScript assets it actually loads. Use the REPL entry and its music and audio imports to trace the build. Save the observation date, asset URLs and `Last-Modified` headers with your evidence. Use the production origin for this step. The production deployment can lag `origin/main` and the hot preview. [Production site](https://strudel.cc/)

If the live build exposes a full commit ID, verify that object in the local clone. Otherwise, match distinctive behavior or symbols in the served assets to changes in the clone. Use a first-parent history search to identify when those changes reached the deployment branch. Check neighboring commits for further changes you can discriminate in the bundle. Deployment timestamps corroborate the match. If several revisions still fit, record the ambiguity and keep the existing pin until you can distinguish them.

The initial pin used `getExportCheckpoints` from the deployed Web Audio asset. The symbol first reached main in `1686ff87` at 23:21:03 UTC on November 30, 2026. The asset's `Last-Modified` was 23:22:06 UTC that day. This search reproduces the Git side of that check. [Initial pin evidence](../vendor/strudel/README.md)

```sh
git -C "$upstream" log --first-parent -S'getExportCheckpoints' \
  --format='%H %cI %s' origin/main -- packages/webaudio
```

## Rebuild and verify

1. In a clean ScoreWeave worktree, record the previous pin and set `revision` to the verified full commit. The rebuild reads `vendor/strudel/COMMIT` and archives that object from the existing clone.

   ```sh
   revision=$(git -C "$upstream" rev-parse --verify "${revision:?Set the verified commit}^{commit}")
   printf '%s\n' "$revision" > vendor/strudel/COMMIT
   npm ci
   node tools/rebuild-strudel.mjs
   node tools/rebuild-strudel.mjs --check
   npm ci
   npm run typecheck
   ```

2. Review the vendor diff and any rebuild patch failures against the pinned source. Update the runtime corresponding-source links in `THIRD_PARTY_NOTICES.md` and `public/notices/index.html`, along with notices changed by the rebuild. Preserve the actual source revision for independently generated reference data and bundled recordings. Refresh the deployment evidence in `vendor/strudel/README.md`.

3. Set `SCOREWEAVE_SILENT_BROWSER` to the absolute path of `.scratch/first-milestone/silent-host-browser` in the main ScoreWeave checkout. Use your own `SCOREWEAVE_PORT` when running from a worktree. Run the corpus and the strict release check.

   ```sh
   "$SCOREWEAVE_SILENT_BROWSER" npm test -- --browser=chromium tests/corpus-conformance.spec.ts
   "$SCOREWEAVE_SILENT_BROWSER" npm run test:release
   ```

   Read the `.scratch/corpus/` report. The standalone test records mismatches. The release command checks the artifact, playback, shared links and conformance. It fails when the corpus is missing or there are unexpected event differences. Review any upstream change in case counts. Keep upstream tunes and generated snapshots out of Git. Run the browser release matrix through the silent wrapper and verify playback of the reported link in the editor. Check test audio routing with `pactl list sink-inputs`.

4. Commit the verified pin, rebuilt packages and matching notices together. Record the observed production revision, corpus results and previous ScoreWeave release tag in the release evidence. [Production container checks](../README.md#run-the-production-container)
