import { beatsPerMeasure } from './phrase';
import { tuneBeatCount, type Tune } from './tune';
import { createTuneTrack, nextTuneBeat } from './tune-transport';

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
) {
  const { context } = output;
  const buffer = renderer.render(initialTune, initialNotes, 0);
  const start = context.currentTime + 0.06;
  const track = createTuneTrack(output, start, once ? tuneBeatCount : undefined);
  const scores = [{ beat: 0, tune: initialTune }];
  const outputRevisions = [{ beat: 0, tune: initialTune, notes: initialNotes }];
  let renderedNotes = initialNotes;
  let selectedNotes = initialNotes;
  let pendingSwitch: { beat: number; notes: Notes } | undefined;

  function scoreAt(beat: number) {
    const next = scores.findIndex(score => score.beat > beat);
    return scores.at(next === -1 ? -1 : next - 1)!.tune;
  }

  function schedule(earliest: number, scoreBeat = Infinity) {
    if (pendingSwitch && pendingSwitch.beat < earliest) {
      renderedNotes = pendingSwitch.notes;
      pendingSwitch = undefined;
    }
    const previousSwitch = pendingSwitch;
    pendingSwitch = undefined;

    // Score changes can move a pending instrument or effect switch to another onset.
    if (selectedNotes !== renderedNotes) {
      const end = once ? tuneBeatCount : Math.max(earliest, scores.at(-1)!.beat) + tuneBeatCount;
      for (let beat = earliest; beat < end; beat++) {
        if (scoreAt(beat)[beat % tuneBeatCount].rest) continue;
        pendingSwitch = { beat, notes: selectedNotes };
        break;
      }
    }

    const instrumentBeat = pendingSwitch?.beat ?? Infinity;
    const firstChange = Math.min(scoreBeat, previousSwitch?.beat ?? Infinity, instrumentBeat);
    if (!Number.isFinite(firstChange)) return;

    const changes = new Set([firstChange]);
    for (const { beat } of scores) if (beat > firstChange) changes.add(beat);
    if (instrumentBeat > firstChange && Number.isFinite(instrumentBeat)) changes.add(instrumentBeat);
    const handoffs = [...changes].sort((a, b) => a - b);
    const superseded = outputRevisions.findIndex(revision => revision.beat >= firstChange);
    if (superseded !== -1) outputRevisions.splice(superseded);

    for (const [index, beat] of handoffs.entries()) {
      const notes = pendingSwitch && instrumentBeat <= beat ? pendingSwitch.notes : renderedNotes;
      const tune = scoreAt(beat);
      outputRevisions.push({ beat, tune, notes });
      const position = beat % tuneBeatCount;
      const firstBeat = renderer.hasTails(notes) ? position : 0;
      track.replace(beat, renderer.render(tune, notes, firstBeat), tuneBeatCount);

      // Omit reflections from notes the listener did not hear with this score and instrument.
      const repeat = beat + tuneBeatCount - position;
      if (!once && firstBeat > 0 && repeat < (handoffs[index + 1] ?? Infinity)) {
        track.replace(repeat, renderer.render(tune, notes, 0), tuneBeatCount);
      }
    }
  }

  function update(tune: Tune) {
    if (once) return;
    const earliest = nextTuneBeat(start, context);
    const beat = Math.ceil(earliest / beatsPerMeasure) * beatsPerMeasure;
    const superseded = scores.findIndex(score => score.beat >= beat);
    if (superseded !== -1) scores.splice(superseded);
    scores.push({ beat, tune });
    while (scores[1]?.beat <= earliest) scores.shift();
    schedule(earliest, beat);
  }

  function select(notes: Notes) {
    selectedNotes = notes;
    schedule(nextTuneBeat(start, context));
  }

  function at(beat: number) {
    while (outputRevisions[1]?.beat <= beat) outputRevisions.shift();
    return outputRevisions[0];
  }

  track.replace(0, buffer, tuneBeatCount);
  return { start, update, select, at, stop: track.stop };
}
