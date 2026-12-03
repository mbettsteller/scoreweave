# Pinned Strudel evaluator implementation plan

- Build only the music, notation, drawing and audio packages from an archive of the pinned local clone. Keep the existing package imports and a single Pattern and Web Audio runtime. Exclude the upstream REPL, its clocks and hardware integrations at the build boundary.
- Keep `evaluateLearningCode(source)` as the synchronous seam for the editor, Intro, suggestions and Missions. Use the transpiler's top-level AST locations to mark execution lines in one function, retaining label, widget and Mini Notation attribution. Keep the Tune's generated-code evaluator on its existing path.
- Expose the pinned musical scope and wrapper points for later REPL behavior, asynchronous samples, views and phone warnings. Keep note and sound validation, local audio output and existing diagnostics through this change.
- Test the shared drum and bass example, a post-npm function, runtime line attribution and existing editor, Intro and Tune behavior. Check the shipped JavaScript for the excluded clock worker and hardware modules.
- Record the pin and rebuild procedure, then adopt the [learner-code evaluation decision](adr/0004-run-learner-code-with-strudel.md) and update the learning-editor spec.
