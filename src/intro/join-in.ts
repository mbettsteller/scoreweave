import type { EditorOutput } from '../learning-editor/player';
import type { StaffBandDragOptions, StaffBandNoteEdit } from '../staff-band/drag-control';
import type { LearningEvaluation } from '../staff-band/strudel';
import type { drawStaffBand } from '../staff-band/view';

type Band = { element: HTMLElement; view: Pick<ReturnType<typeof drawStaffBand>, 'setNoteDrag'> };
type ScriptState = { code: string; playable: string };

export function createJoinIn(
  sectionStart: (section: string) => number | undefined,
  text: string,
  noteLabel: StaffBandDragOptions['noteLabel'],
  refresh: () => void,
) {
  const start = sectionStart('join-in');
  const growth = sectionStart('growth');
  const fade = sectionStart('fade');
  const prompt = document.createElement('p');
  prompt.className = 'staff-band-feedback';
  prompt.setAttribute('aria-live', 'polite');
  prompt.textContent = text;

  let band: Band | undefined;
  let enabled: Band | undefined;
  let latest: ReturnType<StaffBandDragOptions['getSource']>;
  let joining = false;
  let wait: { note: StaffBandNoteEdit; audible?: { cycle: number; result: LearningEvaluation } } | undefined;
  let continueAt: number | undefined;
  const edits = new Map<number, { to: number; token: string }>();

  function mount(element: HTMLElement, view: Band['view']) {
    band = { element, view };
  }

  function evaluated(source: string, result: LearningEvaluation, cycle: number | undefined) {
    const [melody] = result.bands;
    latest = melody && { source, pattern: melody.pattern, locations: result.locations };
    if (!wait || wait.audible || cycle === undefined) return;
    // The revision switches at a measure boundary. This occurrence may be in the other measure.
    const measure = cycle + (wait.note.measure - cycle % 2 + 2) % 2;
    wait.audible = { cycle: measure + wait.note.onset, result };
  }

  function follow(output?: EditorOutput) {
    const audible = wait?.audible;
    if (!audible || output?.result !== audible.result || output.cycle < audible.cycle) return;
    continueAt = Math.ceil(audible.cycle);
    joining = false;
    wait = undefined;
  }

  const drag: StaffBandDragOptions = {
    getSource: () => latest,
    noteLabel,
    onChange(source, note) {
      const [from, to] = note.range;
      edits.set(from, { to, token: source.slice(from, to) });
      if (joining) wait = { note };
      refresh();
    },
  };

  function withEdits(source: string) {
    // All pitches here have the same token length. Growth adds text after the melody literal.
    for (const [from, { to, token }] of edits) {
      source = source.slice(0, from) + token + source.slice(to);
    }
    return source;
  }

  function project<State extends ScriptState>(
    state: State,
    cycle: number | undefined,
    render: (position: number) => State,
  ): State {
    if (cycle === undefined || start === undefined || growth === undefined || fade === undefined || cycle < start) {
      return state;
    }

    let position = cycle;
    if (cycle < fade) {
      if (continueAt !== undefined && cycle >= continueAt) {
        // Start growth early while keeping the transport's scheduled fade and hand-over.
        position = Math.min(cycle + growth - continueAt, fade - 1e-6);
      } else if (wait || continueAt !== undefined) {
        position = Math.min(cycle, growth - 1e-6);
      }
    }
    joining = position < growth && continueAt === undefined;
    prompt.hidden = !joining;
    if (band && enabled !== band) {
      band.view.setNoteDrag(drag);
      band.element.append(prompt);
      enabled = band;
    }

    const projected = position === cycle ? state : render(position);
    return edits.size ? { ...projected, code: withEdits(projected.code), playable: withEdits(projected.playable) } : projected;
  }

  function reset() {
    band = enabled = latest = undefined;
    joining = false;
    wait = continueAt = undefined;
    edits.clear();
    prompt.remove();
  }

  return { mount, evaluated, follow, project, reset };
}
