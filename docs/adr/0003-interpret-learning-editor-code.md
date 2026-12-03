# 0003. Interpret editable Strudel code with explicit bindings

Superseded by [ADR 0004](0004-run-learner-code-with-strudel.md).

The learning editor uses the Staff Band's transpiler adapter for Strudel labels, Mini Notation source ranges and inline widgets. Its interpreter evaluates pattern expressions with bindings from the pinned core, mini and tonal packages. Variable declarations can name expressions, and expression-bodied arrow callbacks receive the arguments supplied by the pattern functions. Chained calls resolve against an allowlist of Pattern methods. The evaluation exposes neither page globals nor arbitrary object member access, loops or dynamic code execution. The Tune's generated-code path remains as described in ADR 0002.

The editor accepts between 1 and 120 cycles per minute. It limits Mini Notation timing factors and repetitions and estimates event density before querying a pattern. These limits let the editor continue playing the last valid result when a learner types unusually large values. Audio uses registered local sounds and supported effects.

The player schedules a valid edit for a measure boundary beyond the render lookahead. Pattern revisions preserve the cycle position when tempo changes. The output clock selects the audible revision for code highlighting and inline views. Code is saved on the device on each edit.
