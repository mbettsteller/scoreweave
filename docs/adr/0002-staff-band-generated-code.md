# 0002. Evaluate the generated Tune melody for the Staff Band

The Staff Band reads the same Strudel melody line that Write a Tune shows the learner. The app builds this line from constrained Tune pitch, rest and sound tokens. The Staff Band adapter transpiles it and runs the resulting JavaScript synchronously with a small set of pattern and Mini Notation bindings from the pinned Strudel packages. Tune playback continues to use its existing Web Audio transport and output clock.

The page uses the `Function` constructor, so a page Content Security Policy that blocks string evaluation also blocks this feature. Where a `script-src` restriction applies, this implementation requires `'unsafe-eval'`. Compiled code can access ordinary page globals. Keep the page evaluator limited to the generated melody. An editable Strudel surface needs its own execution boundary before accepting user-provided code.

The adapter registers the Staff Band methods and inline widget at module load. The transpiler lowers labels to `Pattern.prototype.p` calls, so each evaluation temporarily supplies a label handler and a band collector. The synchronous evaluation restores the prior state in `finally` before returning or propagating an error. Keep asynchronous work outside this interval.
