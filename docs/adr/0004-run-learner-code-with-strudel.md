# 0004. Run learner code with Strudel's own evaluation

Supersedes ADR 0003. Settles the execution boundary that ADR 0002 left open for editable code.

The learning editor runs learner code the way strudel.cc does. Strudel's transpiler prepares the code. The editor then evaluates it with a curated full Strudel scope, built from one pinned upstream commit that matches strudel.cc's deployed commit and is updated on purpose. Code runs in the page without a sandbox. It can reach page globals, including the learner's local progress, just as code on strudel.cc can. We accept this because Staffweave has no accounts and keeps only learning progress on the device. A sandboxed frame comes with Staffweave's own share links, when strangers' code can arrive without the learner pasting it.

The evaluation stays synchronous, so the editor's existing consumers keep their contract. It becomes asynchronous only when code awaits `samples()`. Staffweave supplies the REPL names itself, because core's `repl()` would reset global time and fight the output clock. Nothing valid is refused: there is no tempo range, and density becomes a warning. A crash mark on the device keeps a frozen program from running again on reload until the learner taps Play.

Considered and rejected:
- Widening ADR 0003's allowlist. It can never reach full compatibility, and it falls further behind with every upstream commit.
- Evaluating inside a sandboxed cross-origin iframe now. Patterns can't cross the frame boundary, so the whole editor would have to move inside. Assets would need CORS, and storage would need messaging.
- Using npm Strudel 1.2.6. strudel.cc runs more than 430 unpublished commits ahead, and some of them change how unchanged code sounds.
