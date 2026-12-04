# Glossary

**Staffweave**: The name learners see for the app, in English and German. It comes from `src/product.ts`. Storage keys, the repository, the remote and the container names keep the earlier identifier `scoreweave` and do not change with the visible name.

**Beat**: The pulse a learner counts. In the first lesson, each quarter note lasts one beat.

**Measure**: A group of beats defined by the meter. Each measure in the first lesson contains four quarter-note beats.

**Cycle**: The unit of pattern time. In the first lesson, one cycle spans one measure.

**Phrase**: The complete musical passage played by a lesson. The pitch lesson's phrase contains eight quarter notes across two measures.

**Melody**:
The line the learner follows by ear or on the staff. In the instrument demonstration, the learner chooses which instrument plays this line.

**Accompaniment**:
The musical parts that support the **Melody**. In the opening demonstration, these are the bass and drums.

**Quarter Note**: A written note that occupies one beat in the lessons' 4/4 meter.

**Quarter Rest**: A written silence that occupies one beat in the lessons' 4/4 meter.

**Rest swap**: An exchange of positions between a **Quarter Rest** and a **Quarter Note** in the same **Measure**. Both keep their written duration.

**Pitch change**:
Moving a **Quarter Note** to another pitch. It keeps its **Beat** and its written duration.

**Exercise**: A practice lesson reached from the opening demonstration. The pitch and rhythm lessons are Exercises.

**Reading Detour**:
An optional short task in the opening demonstration: the learner names three written notes of its **Melody**, then returns to the music. It is not an **Exercise**.
_Avoid_: quiz, reading exercise

**Voice Sound**:
A short sound the learner records with their own voice and plays as the **Melody** instrument or on the keys. It belongs to one device and is kept there only when the learner chooses.
_Avoid_: sample, recording, clip

**Drum Loop**:
The drum part a learner builds from lines of Strudel code. It repeats every **Measure** and can carry the **Melody** on top.
_Avoid_: beat, groove, rhythm track

**Drum Loop Line**:
One line of Strudel code in a **Drum Loop**, divided into one, two or four **Drum Loop Slots**. A learner can switch a line on or off.

**Drum Loop Slot**:
An equal division of a **Measure** within a **Drum Loop Line**. It holds one drum sound or a rest, with an optional count that repeats it within the slot.

**Tune**:
A two-**Measure** line of **Quarter Notes** and **Quarter Rests** that the learner writes. It can play as the **Melody** on any instrument and over a **Drum Loop**, and it is kept on the device only when the learner chooses.
_Avoid_: song, composition, piece

**Staff Band**:
A band of engraved notation that shows what a pattern plays, drawn when the pattern's code asks for it, like a piano roll. Events it cannot write as notes are marked, never silently changed.
_Avoid_: score pane, notation pane

**Suggestion**:
A ready-made change to the learner's code that they can hear before taking it. Taking it adds or changes real Strudel code that the learner can read and undo.
_Avoid_: hint, AI, autocomplete

**Piece**:
A kept version of the learner's code, stored on their device under a name. At most 12 are kept; the same code is kept once. A Piece can be opened, renamed, deleted, shared as a link or opened on strudel.cc. German UI: "Stück".
_Avoid_: project, song, file, save slot (the editor's working code is not a Piece)

**Mission**:
A short task in the editor that introduces one Strudel function and checks itself by what the pattern plays. Missions form a path and lock nothing.
_Avoid_: Exercise (that is a practice lesson), level, lesson

**Free task**:
A note under a **Mission** from Mission 7 on that invites the learner to use the new function in their own piece. It is never checked, never saved and never blocks the path.
_Avoid_: homework, challenge, exercise

**Playground**:
The editor without a Mission, with everything available and starting from the learner's current code. German UI: "Freies Spiel".
_Avoid_: sandbox, free mode (whether it is also "free entry" is an open naming question)

**Intro**:
The self-building Strudel piece before the Backstage opening. Its code types itself, and it ends with the learner changing a note while the music plays.
_Avoid_: opening (that is the Backstage opening), demo, tutorial

**Backstage**:
The learner's workshop in the app. They record a **Voice Sound**, write a **Tune** and build a **Drum Loop** there, and reach the code editor from it. German UI: "Backstage".
_Avoid_: studio, dashboard

**Score Mode**:
Working on a note model, such as a **Tune** or **Drum Loop** with picture tools. The model is the source of truth and the code is generated from it.
_Avoid_: staff mode, picture mode

**Live Mode**:
Working in the code editor. The code is the source of truth. Taking code back into **Score Mode** works only where the code fits a model; nothing is promised for arbitrary code (see [ADR 0005](docs/adr/0005-add-own-material-as-code-return-where-it-fits.md)).
_Avoid_: code mode, free mode

