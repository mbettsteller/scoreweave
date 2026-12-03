# 0005. Add own material as code, take it back only where it fits

A learner's **Tune** and **Drum Loop** open in the code editor as generated Strudel lines. The lines are appended after the existing code, separated by a blank line. The editor never replaces what the learner wrote. The generators of ADR 0002 stay the only code writers. The saved **Voice Sound** plays in code as `my_voice`.

Code goes back to **Score Mode** only where it fits. Drum lines that the Drum Loop code parser reads open as a **Drum Loop**. A melody line opens as a **Tune** only in the exact generated shape. Everything else is named as not fitting, with its line number, and stays in the editor untouched. Taking code back changes neither the editor code nor the learner's other lines.

Considered and rejected:
- Replacing the editor code on open. It would delete the learner's work, and a learner learning Strudel from their own music must be able to experiment safely.
- A lossless round trip for arbitrary code. Code can express far more than the note model, so the promise could not be kept. A plain "does not fit" is honest.
- A second code writer for the editor. It would drift from the Tune and Drum Loop generators.
