import { shortAudioRelease } from './audio-mix';
import { beatsPerMeasure } from './phrase';
import { tuneBeatCount, type Tune } from './tune';
import { createTuneTrack, earliestTuneStart, nextTuneBeat } from './tune-transport';

type TuneMelodyRenderer<Notes> = {
  hasTails: (notes: Notes) => boolean;
  render: (tune: Tune, notes: Notes, firstBeat: number) => AudioBuffer;
};

export function createTuneMelody<Notes>(
  output: AudioNode,
  initialTune: Tune,
  initialNotes: Notes,
  renderer: TuneMelodyRenderer<Notes>,
  once = false,
  scheduleStart?: (earliestTime: number) => number | undefined,
) {
  const { context } = output;
  const buffer = renderer.render(initialTune, initialNotes, 0);
  const start = scheduleStart?.(earliestTuneStart(context)) ?? (context.currentTime + 0.06);
  const track = createTuneTrack(output, start, once ? tuneBeatCount : undefined, shortAudioRelease);
  let scores = [{ beat: 0, tune: initialTune }];
  const outputRevisions = [{ beat: 0, tune: initialTune, notes: initialNotes }];
  let renderedNotes = initialNotes;
  let selectedNotes = initialNotes;
  let pendingSwitch: { beat: number; notes: Notes } | undefined;

  function plan(earliest: number, edit?: Tune) {
    const scoreBeat = edit ? Math.ceil(earliest / beatsPerMeasure) * beatsPerMeasure : Infinity;
    const plannedScores = edit
      ? [...scores.filter(score => score.beat < scoreBeat), { beat: scoreBeat, tune: edit }]
      : scores;
    const previousSwitch = pendingSwitch && pendingSwitch.beat >= earliest ? pendingSwitch : undefined;
    const currentNotes = previousSwitch ? renderedNotes : pendingSwitch?.notes ?? renderedNotes;
    let nextSwitch: typeof pendingSwitch;

    function scoreAt(beat: number) {
      const next = plannedScores.findIndex(score => score.beat > beat);
      return plannedScores.at(next === -1 ? -1 : next - 1)!.tune;
    }

    // Score changes can move a pending instrument or effect switch to another onset.
    if (selectedNotes !== currentNotes) {
      const end = once ? tuneBeatCount : Math.max(earliest, plannedScores.at(-1)!.beat) + tuneBeatCount;
      for (let beat = earliest; beat < end; beat++) {
        if (scoreAt(beat)[beat % tuneBeatCount].rest) continue;
        nextSwitch = { beat, notes: selectedNotes };
        break;
      }
    }

    const instrumentBeat = nextSwitch?.beat ?? Infinity;
    const firstChange = Math.min(scoreBeat, previousSwitch?.beat ?? Infinity, instrumentBeat);
    const changes = new Set<number>();
    if (Number.isFinite(firstChange)) changes.add(firstChange);
    for (const { beat } of plannedScores) if (beat > firstChange) changes.add(beat);
    if (Number.isFinite(instrumentBeat)) changes.add(instrumentBeat);
    const handoffs = [...changes].sort((a, b) => a - b).map(beat => ({
      beat,
      tune: scoreAt(beat),
      notes: nextSwitch && instrumentBeat <= beat ? nextSwitch.notes : currentNotes,
    }));
    return { scoreBeat, firstChange, handoffs, plannedScores, currentNotes, nextSwitch };
  }

  function schedule(edit?: Tune) {
    const prepared: { tune: Tune; notes: Notes; firstBeat: number; buffer: AudioBuffer }[] = [];

    function getBuffer(tune: Tune, notes: Notes, firstBeat: number) {
      const existing = prepared.find(item => item.tune === tune && item.notes === notes && item.firstBeat === firstBeat);
      if (existing) return existing.buffer;
      const buffer = renderer.render(tune, notes, firstBeat);
      prepared.push({ tune, notes, firstBeat, buffer });
      return buffer;
    }

    while (true) {
      const earliest = nextTuneBeat(start, context, shortAudioRelease);
      const { scoreBeat, firstChange, handoffs, plannedScores, currentNotes, nextSwitch } = plan(earliest, edit);
      const replacements: { beat: number; buffer: AudioBuffer }[] = [];
      for (const [index, { beat, tune, notes }] of handoffs.entries()) {
        const position = beat % tuneBeatCount;
        const firstBeat = renderer.hasTails(notes) ? position : 0;
        replacements.push({ beat, buffer: getBuffer(tune, notes, firstBeat) });

        // Omit reflections from notes the listener did not hear with this score and instrument.
        const repeat = beat + tuneBeatCount - position;
        if (!once && firstBeat > 0 && repeat < (handoffs[index + 1]?.beat ?? Infinity)) {
          replacements.push({ beat: repeat, buffer: getBuffer(tune, notes, 0) });
        }
      }

      // Rendering can span a handoff while the audio thread keeps playing.
      // Replan against the committed score and selection before replacing any sources.
      if (nextTuneBeat(start, context, shortAudioRelease) > firstChange) continue;

      scores = plannedScores;
      while (scores[1]?.beat < earliest) scores.shift();
      renderedNotes = currentNotes;
      pendingSwitch = nextSwitch;
      const superseded = outputRevisions.findIndex(revision => revision.beat >= firstChange);
      if (superseded !== -1) outputRevisions.splice(superseded);
      outputRevisions.push(...handoffs);
      for (const { beat, buffer } of replacements) track.replace(beat, buffer, tuneBeatCount);
      return scoreBeat;
    }
  }

  function update(tune: Tune) {
    if (!once) return schedule(tune);
  }

  function select(notes: Notes) {
    selectedNotes = notes;
    schedule();
  }

  function at(beat: number) {
    while (outputRevisions[1]?.beat <= beat) outputRevisions.shift();
    return outputRevisions[0];
  }

  track.replace(0, buffer, tuneBeatCount);
  return { start, update, select, at, stop: track.stop };
}
