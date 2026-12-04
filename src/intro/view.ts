import { createJoinIn } from './join-in';
import { stack, type Pattern } from '@strudel/core';
import { getAudioContext } from '@strudel/webaudio';
import { Text } from '@codemirror/state';
import type { en } from '../locales/en';
import { evaluateLearningCode, type LearningEvaluation } from '../staff-band/strudel';
import { drawStaffBand } from '../staff-band/view';
import { drawDrumStrip, drumStripSources, type DrumStripSource } from '../learning-editor/drum-strip';
import { createReadOnlyCodeEditor, type CodeLocations } from '../learning-editor/editor';
import { createEditorPlayer, type ContinuedPlayback } from '../learning-editor/player';
import { drawPunchCard } from '../learning-editor/punch-card';
import { prepareEditorSounds } from '../learning-editor/sounds';
import { markIntroSeen } from './first-visit';
import { handOverToBackstage, type BackstageOpening } from './hand-over';
import { introBeatDuration } from './handover-beat';
import { introLineLabels } from './line-labels';
import { introLength, introState, introTempo, sectionStart, type IntroSectionId, type IntroState } from './script-timeline';
import './style.css';
import { productName } from '../product';

declare global {
  interface Window {
    // Test-only: seed the named section before Go, with its preceding lines in place.
    __introStart?: Exclude<IntroSectionId, 'hand-over'>;
  }
}

const tickEvery = 40;
const cyclesPerSecond = 112 / 4 / 60;
const fadeStart = sectionStart('fade')!;

type InlineView = { follow: (cycle?: number) => void; replacePattern?: (pattern: Pattern, cycle?: number) => void; disconnect?: () => void };
type SourceRevision = { locations: CodeLocations; drum?: DrumStripSource };
type IntroBackstage = BackstageOpening & { prepareOpeningDrums: () => Promise<AudioBuffer> };

export function setupIntro(copy: typeof en, language: string, backstage: IntroBackstage) {
  const view = document.querySelector<HTMLElement>('#intro')!;
  const heading = view.querySelector<HTMLElement>('#intro-heading')!;
  const go = view.querySelector<HTMLButtonElement>('#intro-go')!;
  const skip = view.querySelector<HTMLButtonElement>('#intro-skip')!;
  const label = view.querySelector<HTMLElement>('#intro-label')!;
  const status = view.querySelector<HTMLElement>('#intro-status')!;
  const frame = view.querySelector<HTMLElement>('.intro-frame')!;
  const card = view.querySelector<HTMLElement>('.intro-card')!;
  const labels = copy.intro;
  const lineLabels = introLineLabels(labels.lines);

  view.lang = language;
  heading.textContent = labels.heading;
  go.textContent = labels.go;
  skip.textContent = labels.skip;
  frame.setAttribute('aria-label', labels.source);

  let editor: ReturnType<typeof createReadOnlyCodeEditor> | undefined;
  let bandView: { element: HTMLElement; view: InlineView } | undefined;
  let drumView: { source: DrumStripSource; element: HTMLElement; view: InlineView } | undefined;
  let punchView: InlineView | undefined;
  let visible: LearningEvaluation | undefined;
  let latest: LearningEvaluation | undefined;
  const sourceRevisions = new Map<LearningEvaluation, SourceRevision>();
  let timer: number | undefined;
  let startedAt: number | undefined;
  let origin = 0;
  let evaluatedSource: string | undefined;
  let session = 0;
  const joinIn = createJoinIn(sectionStart, copy.introJoinIn.prompt, copy.tune.beat, tick);

  const player = createEditorPlayer(output => {
    const result = output?.result ?? latest;
    const source = result && sourceRevisions.get(result);
    if (result && source && result !== visible) applyWidgets(result, source);
    bandView?.view.follow(output?.cycle);
    drumView?.view.follow(output?.cycle);
    punchView?.follow(output?.cycle);
    editor?.showPlaying(source?.locations, output?.locations);
    if (result && source) forgetOldSources(result);
    const shift = joinIn.follow(output);
    if (shift) player.rescheduleEnding(introLength + shift, fadeStart + shift);
  }, { teaching: true });

  function forgetOldSources(retain: LearningEvaluation) {
    for (const [result, { locations }] of sourceRevisions) {
      if (result === retain) break;
      editor?.discardLocations(locations);
      sourceRevisions.delete(result);
    }
  }

  function wholePattern(result: LearningEvaluation) {
    return stack(...result.patterns.map(({ pattern }) => pattern));
  }

  function applyWidgets(result: LearningEvaluation, { locations, drum }: SourceRevision) {
    if (!editor) return;
    visible = result;
    const [band] = result.bands;
    if (band && !bandView) {
      const element = document.createElement('div');
      const notation = drawStaffBand(element, band.pattern, { measureCount: 1, language, labels: copy.staffBand, respectReducedMotion: true });
      bandView = { element, view: notation };
      joinIn.mount(element, notation);
    }
    if (!band && bandView) {
      bandView.view.disconnect?.();
      bandView = undefined;
    }
    if (drum && drumView?.source !== drum) {
      const element = document.createElement('div');
      drumView = {
        source: drum,
        element,
        view: drawDrumStrip(element, drum, result.cps, copy.learningEditor.blocks.drumPattern(drum.line)),
      };
    } else if (!drum) drumView = undefined;

    editor.showBands([
      ...(band && bandView ? [{ to: locations.get(band.id)?.end ?? band.to, element: bandView.element }] : []),
      ...(drum && drumView ? [{ to: locations.get(drum.id)?.end ?? drum.to, element: drumView.element }] : []),
    ]);
    if (result.patterns.length && !punchView) {
      const element = document.createElement('div');
      card.replaceChildren(element);
      punchView = drawPunchCard(element, wholePattern(result), labels.pianoRoll);
      card.hidden = false;
    }
  }

  function evaluate(source: string) {
    if (!editor || source === evaluatedSource) return;
    evaluatedSource = source;
    const result = evaluateLearningCode(source);
    if (!result.ok) return;
    const [drum] = drumStripSources(Text.of(source.split('\n')), result);
    const widgets = drum ? [...result.bands, drum] : result.bands;
    const revision = { locations: editor.captureLocations(result.locations, widgets, source), drum };
    sourceRevisions.set(result, revision);
    latest = result;
    const cycle = player.replace(result);
    joinIn.evaluated(source, result, cycle);
    const [band] = result.bands;
    if (band) bandView?.view.replacePattern?.(band.pattern, cycle);
    punchView?.replacePattern?.(wholePattern(result), cycle);
    if (cycle === undefined) {
      applyWidgets(result, revision);
      forgetOldSources(result);
    }
  }

  function show(state: IntroState) {
    if (!editor) return;
    const doc = editor.view.state.doc.toString();
    if (doc !== state.code) {
      let from = 0;
      while (from < doc.length && from < state.code.length && doc[from] === state.code[from]) from++;
      let to = doc.length;
      let end = state.code.length;
      while (to > from && end > from && doc[to - 1] === state.code[end - 1]) {
        to--;
        end--;
      }
      editor.view.dispatch({ changes: { from, to, insert: state.code.slice(from, end) } });
    }
    const current = state.current?.label;
    const announcement = startedAt !== undefined && current ? labels.lines[current] : '';
    if (label.textContent !== announcement) label.textContent = announcement;
    view.toggleAttribute('data-adding-reverb', startedAt !== undefined && current === 'effect');
  }

  function advance(state: IntroState) {
    state = joinIn.project(state, startedAt === undefined ? undefined : position(), current => introState(current, { instant: reducedMotion() }));
    show(state);
    evaluate(state.playable);
  }

  function position() {
    const now = getAudioContext().currentTime;
    return startedAt === undefined ? origin : origin + Math.max(0, now - startedAt) * cyclesPerSecond;
  }

  function tick() {
    advance(introState(position(), { instant: reducedMotion() }));
  }

  function reducedMotion() {
    return matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function begin(autoStart: boolean) {
    if (editor) teardown();
    stopClock();
    status.textContent = '';
    view.hidden = false;
    document.title = `${productName} · ${labels.heading}`;
    card.hidden = true;
    card.replaceChildren();
    evaluatedSource = undefined;
    visible = latest = undefined;
    bandView = drumView = punchView = undefined;
    const requested = sectionStart(window.__introStart ?? 'melody') ?? 0;
    origin = requested < introLength ? requested : 0;
    editor = createReadOnlyCodeEditor(frame, introTempo, labels.source, lineLabels);
    advance(introState(origin));
    // Intro again starts at once, so Go never shows.
    go.hidden = autoStart;
    go.disabled = true;
    const opened = ++session;
    // Load the incoming kit along with the Intro sounds so the handover also works offline.
    const openingDrums = backstage.prepareOpeningDrums().catch(() => undefined);
    void Promise.all([prepareEditorSounds(), openingDrums]).then(() => {
      if (opened !== session) return undefined;
      go.disabled = false;
      return autoStart ? start(opened) : undefined;
    }, () => {
      if (opened !== session) return;
      status.textContent = copy.instrumentDemo.audioError;
      go.hidden = false;
      go.disabled = false;
    });
  }

  async function start(opened = session) {
    go.hidden = true;
    status.textContent = '';
    let startTime: number | undefined;
    try {
      startTime = await player.play({
        fromCycle: origin,
        endCycle: introLength,
        continueForSeconds: introBeatDuration,
        fade: {
          fromCycle: fadeStart,
          includes: line => line.sounds.includes('marimba') || line.sounds.includes('bass'),
        },
        onRenderEnd: stopClock,
        finished: end,
      });
    } catch (error) {
      if (opened !== session) return;
      console.error('Intro playback failed', error);
      status.textContent = copy.instrumentDemo.audioError;
      go.hidden = false;
      return;
    }
    if (opened !== session || startTime === undefined) return;
    startedAt = startTime;
    heading.focus();
    timer = window.setInterval(tick, tickEvery);
    tick();
  }

  function stopClock() {
    window.clearInterval(timer);
    timer = undefined;
    startedAt = undefined;
  }

  function closeView() {
    session++;
    joinIn.reset();
    stopClock();
    bandView?.view.disconnect?.();
    bandView = drumView = punchView = undefined;
    sourceRevisions.clear();
    editor?.view.destroy();
    editor = undefined;
    latest = visible = undefined;
    view.hidden = true;
  }

  function teardown() {
    closeView();
    player.stop();
  }

  function end(playback?: ContinuedPlayback) {
    markIntroSeen();
    handOverToBackstage(playback, playback ? closeView : teardown, backstage);
  }

  go.addEventListener('click', () => { void start(); });
  skip.addEventListener('click', () => end());
  window.addEventListener('pagehide', () => {
    if (view.hidden) return;
    session++;
    stopClock();
    player.stop();
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted && !view.hidden) open();
  });

  function open(options: { autoStart?: boolean } = {}) {
    // The tap that opens the Intro again already allows sound.
    if (options.autoStart) void getAudioContext().resume().catch(() => { /* Go reports audio errors. */ });
    begin(options.autoStart === true);
    heading.focus();
  }

  return { open };
}
