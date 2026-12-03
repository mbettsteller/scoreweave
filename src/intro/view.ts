import { createJoinIn } from './join-in';
import { stack, type Pattern } from '@strudel/core';
import { getAudioContext } from '@strudel/webaudio';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import type { en } from '../locales/en';
import { evaluateLearningCode, type LearningEvaluation } from '../staff-band/strudel';
import { drawStaffBand } from '../staff-band/view';
import { createCodeEditor, type CodeLocations } from '../learning-editor/editor';
import { createEditorPlayer } from '../learning-editor/player';
import { drawPunchCard } from '../learning-editor/punch-card';
import { prepareEditorSounds } from '../learning-editor/sounds';
import { markIntroSeen } from './first-visit';
import { introState, introTempo, sectionStart, type IntroState } from './script';
import './style.css';

declare global {
  interface Window {
    // Test-only: start the Intro at a section, with the sections before it already typed.
    scoreweaveIntroStart?: { section: string };
  }
}

const tickEvery = 40;
const cyclesPerSecond = 112 / 4 / 60;

type InlineView = { follow: (cycle?: number) => void; replacePattern?: (pattern: Pattern, cycle?: number) => void; disconnect?: () => void };

export function setupIntro(copy: typeof en, language: string, finish: () => void) {
  const view = document.querySelector<HTMLElement>('#intro')!;
  const heading = view.querySelector<HTMLElement>('#intro-heading')!;
  const go = view.querySelector<HTMLButtonElement>('#intro-go')!;
  const skip = view.querySelector<HTMLButtonElement>('#intro-skip')!;
  const label = view.querySelector<HTMLElement>('#intro-label')!;
  const status = view.querySelector<HTMLElement>('#intro-status')!;
  const frame = view.querySelector<HTMLElement>('.intro-frame')!;
  const card = view.querySelector<HTMLElement>('.intro-card')!;
  const labels = copy.intro;

  view.lang = language;
  heading.textContent = labels.heading;
  go.textContent = labels.go;
  skip.textContent = labels.skip;
  frame.setAttribute('aria-label', labels.source);

  let editor: ReturnType<typeof createCodeEditor> | undefined;
  let bandView: { element: HTMLElement; view: InlineView } | undefined;
  let punchView: InlineView | undefined;
  let visible: LearningEvaluation | undefined;
  let latest: LearningEvaluation | undefined;
  const sourceRevisions = new Map<LearningEvaluation, CodeLocations>();
  let timer: number | undefined;
  let startedAt: number | undefined;
  let origin = 0;
  let evaluated = 0;
  let session = 0;
  const joinIn = createJoinIn(sectionStart, copy.introJoinIn.prompt, copy.tune.beat, tick);

  const player = createEditorPlayer(output => {
    const result = output?.result ?? latest;
    const source = result && sourceRevisions.get(result);
    if (result && source && result !== visible) applyWidgets(result, source);
    bandView?.view.follow(output?.cycle);
    punchView?.follow(output?.cycle);
    editor?.showPlaying(source, output?.locations);
    if (result && source) forgetOldSources(result);
    joinIn.follow(output);
  });

  function forgetOldSources(retain: LearningEvaluation) {
    for (const [result, locations] of sourceRevisions) {
      if (result === retain) break;
      editor?.discardLocations(locations);
      sourceRevisions.delete(result);
    }
  }

  function wholePattern(result: LearningEvaluation) {
    return stack(...result.patterns.map(({ pattern }) => pattern));
  }

  function applyWidgets(result: LearningEvaluation, locations: CodeLocations) {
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
    editor.showBands(band && bandView ? [{ to: locations.get(band.id)?.end ?? band.to, element: bandView.element }] : []);
    if (result.patterns.length && !punchView) {
      const element = document.createElement('div');
      card.replaceChildren(element);
      punchView = drawPunchCard(element, wholePattern(result), labels.pianoRoll);
      card.hidden = false;
    }
  }

  function evaluate(source: string) {
    if (!editor) return;
    const result = evaluateLearningCode(source);
    if (!result.ok) return;
    const locations = editor.captureLocations(result.locations, result.bands, source);
    sourceRevisions.set(result, locations);
    latest = result;
    const cycle = player.replace(result);
    joinIn.evaluated(source, result, cycle);
    const [band] = result.bands;
    if (band) bandView?.view.replacePattern?.(band.pattern, cycle);
    punchView?.replacePattern?.(wholePattern(result), cycle);
    if (cycle === undefined) applyWidgets(result, locations);
  }

  function show(state: IntroState) {
    if (!editor) return;
    const doc = editor.view.state.doc.toString();
    if (doc !== state.code) {
      let from = 0;
      while (from < doc.length && from < state.code.length && doc[from] === state.code[from]) from++;
      editor.view.dispatch({ changes: { from, to: doc.length, insert: state.code.slice(from) } });
    }
    const current = state.current?.label;
    label.textContent = startedAt !== undefined && current ? labels.lines[current] : '';
  }

  function advance(state: IntroState) {
    state = joinIn.project(state, startedAt === undefined ? undefined : position(), current => introState(current, { instant: reducedMotion() }));
    show(state);
    while (evaluated < state.complete.length) {
      evaluated++;
      evaluate(state.playable);
    }
  }

  function position() {
    const now = getAudioContext().currentTime;
    return startedAt === undefined ? 0 : origin + (now - startedAt) * cyclesPerSecond;
  }

  function tick() {
    const state = introState(position(), { instant: reducedMotion() });
    advance(state);
    if (state.finished) end();
  }

  function reducedMotion() {
    return matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function begin() {
    if (editor) teardown();
    stopClock();
    status.textContent = '';
    view.hidden = false;
    document.title = `ScoreWeave · ${labels.heading}`;
    card.hidden = true;
    card.replaceChildren();
    evaluated = 0;
    visible = latest = undefined;
    bandView = punchView = undefined;
    const requested = window.scoreweaveIntroStart?.section;
    origin = (requested === undefined ? undefined : sectionStart(requested)) ?? 0;
    editor = createCodeEditor(frame, introTempo, labels.source, () => {}, () => {}, () => {}, [
      EditorState.readOnly.of(true),
      EditorView.editable.of(false),
    ]);
    const opening = evaluateLearningCode(introTempo);
    if (opening.ok) player.replace(opening);
    advance(introState(origin));
    go.hidden = false;
    go.disabled = true;
    const opened = ++session;
    void prepareEditorSounds().catch(() => {
      if (opened === session) status.textContent = copy.instrumentDemo.audioError;
    }).finally(() => {
      if (opened === session) go.disabled = false;
    });
  }

  async function start(opened = session) {
    go.hidden = true;
    status.textContent = '';
    try {
      await player.play();
    } catch (error) {
      if (opened !== session) return;
      console.error('Intro playback failed', error);
      status.textContent = copy.instrumentDemo.audioError;
      go.hidden = false;
      return;
    }
    if (opened !== session) return;
    startedAt = getAudioContext().currentTime;
    timer = window.setInterval(tick, tickEvery);
    tick();
  }

  function stopClock() {
    window.clearInterval(timer);
    timer = undefined;
    startedAt = undefined;
  }

  function teardown() {
    session++;
    joinIn.reset();
    stopClock();
    player.stop();
    bandView?.view.disconnect?.();
    bandView = punchView = undefined;
    sourceRevisions.clear();
    editor?.view.destroy();
    editor = undefined;
    latest = visible = undefined;
    view.hidden = true;
  }

  function end() {
    teardown();
    markIntroSeen();
    finish();
  }

  go.addEventListener('click', () => { void start(); });
  skip.addEventListener('click', end);
  window.addEventListener('pagehide', () => { if (!view.hidden) player.stop(); });

  function open(options: { autoStart?: boolean } = {}) {
    // The tap that opens the Intro again already allows sound.
    if (options.autoStart) void getAudioContext().resume().catch(() => { /* Go reports audio errors. */ });
    begin();
    heading.focus();
    if (options.autoStart) {
      const opened = session;
      void prepareEditorSounds().then(() => opened === session ? start(opened) : undefined)
        .catch(() => { /* begin reports audio errors. */ });
    }
  }

  return { open, close: teardown };
}
