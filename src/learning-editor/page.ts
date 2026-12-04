import { isolateHistory } from '@codemirror/commands';
import { ChangeSet, Text } from '@codemirror/state';
import type { Pattern } from '@strudel/core';
import type { en } from '../locales/en';
import { onSoundNeedsNetwork } from '../offline/register';
import {
  evaluateLearningCode, evaluateLearningCodeAsync, learningCodeAsyncReason,
  type LearningEvaluation, type LearningResult,
} from '../staff-band/strudel';
import { readDrumLines, type DrumLoop } from '../drum-loop';
import { readTuneLines, type ParsedTune } from '../tune-code-parse';
import { drawStaffBand } from '../staff-band/view';
import { appendCode } from './append-code';
import { codeAutocomplete } from './autocomplete';
import { setupBlocks } from './blocks';
import { clearInterruptedEvaluation, guardEvaluation, guardLearnerContinuation, interruptedEvaluation } from './crash-guard';
import { explainLearningError, explainSoundWarnings, type EditorDiagnostic } from './diagnostics';
import { drawDrumStrip, drumStripSources, type DrumStripSource } from './drum-strip';
import { createCodeEditor, type CodeLocations } from './editor';
import { codeHelp } from './help-card';
import { strudelLinkPaste } from './link-paste';
import { readShareFragment, shareUrl, strudelCcUrl, type SharedCode } from './share-link';
import { portableStrudelCode, swapVoicesForPiano, usesVoiceName, voiceSoundNames } from '../staff-band/portable-code';
import { evaluateLearningDraft } from './learning-draft';
import { liveSliderExtensions, showLiveSliders } from './live-sliders';
import { createEditorPlayer } from './player';
import { checkMissionPath, hasFreeTask, meetsMission, missionScore, missions, nextMission, type Mission, type MissionProgress } from './mission-path';
import { missionSolution } from './mission-solution';
import { setupMissionStrip } from './mission-strip';
import { loadOwnStart, startFromOwn, type OwnStart } from './own-start';
import {
  clearEditorProgress, loadEditorCode, loadMissionProgress, loadMissionStart, saveEditorCode, saveMissionProgress,
  saveMissionStart, startCode,
} from './progress';
import { drawPunchCard } from './punch-card';
import { setupNumberSliders } from './sliders';
import { retryEditorSoundLoads } from './sound-loading';
import { registeredEditorSoundNames } from './sound-names';
import { prepareEditorPrebake } from './sound-prebake';
import { createEditorSampleBindings, soundMapNeedsNetwork, type SoundNotice } from './sound-sources';
import { setupPieces } from './pieces';
import { hasSavedMyVoice, keptVoiceNames, refreshMyVoice } from './my-voice';
import { prepareEditorSounds } from './sounds';
import type { VisualSource } from './visual-sources';
import { drawLearningVisual } from './visual-view';
import './style.css';
import { productName } from '../product';

export function setupLearningEditor(
  copy: typeof en, language: string, back: () => void,
  openDrums: (loop: DrumLoop, note: string) => void,
  openTune: (parsed: ParsedTune) => void,
) {
  const page = document.querySelector<HTMLElement>('#learning-editor')!;
  const heading = page.querySelector<HTMLElement>('#learning-editor-heading')!;
  const play = page.querySelector<HTMLButtonElement>('#learning-editor-play')!;
  const undo = page.querySelector<HTMLButtonElement>('#learning-editor-undo')!;
  const drums = page.querySelector<HTMLButtonElement>('#learning-editor-drums')!;
  const tuneButton = page.querySelector<HTMLButtonElement>('#learning-editor-tune')!;
  const keepButton = page.querySelector<HTMLButtonElement>('#learning-editor-keep')!;
  const shareButton = page.querySelector<HTMLButtonElement>('#learning-editor-share')!;
  const strudelButton = page.querySelector<HTMLButtonElement>('#learning-editor-strudel')!;
  const status = page.querySelector<HTMLElement>('#learning-editor-status')!;
  const returnButton = page.querySelector<HTMLButtonElement>('#learning-editor-back')!;
  const frame = page.querySelector<HTMLElement>('.learning-editor-frame')!;
  const dock = page.querySelector<HTMLElement>('.learning-editor-dock')!;
  const symbols = dock.querySelector<HTMLElement>('.learning-editor-symbols')!;
  const diagnostic = page.querySelector<HTMLElement>('#learning-editor-diagnostic')!;
  const symbolDiagnostic = symbols.querySelector<HTMLElement>('.learning-editor-symbol-diagnostic')!;
  const labels = copy.learningEditor;
  const editorTitle = `${labels.heading} · ${productName}`;
  const soundStatus = document.createElement('div');
  soundStatus.className = 'learning-editor-sound-status';
  soundStatus.setAttribute('role', 'status');
  status.after(soundStatus);
  const externalSounds = new Set<string>();
  const soundLoads = new Map<number, { notice: SoundNotice; detail: string; url?: string }>();
  const networkMisses = new Set<string>();
  let detachNetworkListener: (() => void) | undefined;

  function soundNeedsNetwork(url: string) {
    networkMisses.add(url);
    for (const load of soundLoads.values()) {
      if (load.url === url) load.notice = 'offline';
    }
    showSoundStatus();
  }

  function retrySoundLoads() {
    networkMisses.clear();
    retryEditorSoundLoads();
    if (offlineMapSource !== undefined && editor?.view.state.doc.toString() === offlineMapSource) evaluate(offlineMapSource);
  }

  function showSoundStatus() {
    const messages = [...Array.from(externalSounds, host => labels.soundNotices.outside(host)),
      ...Array.from(soundLoads, ([line, { notice, detail }]) =>
        labels.diagnostics.line(line, labels.soundNotices[notice](detail)))];
    soundStatus.replaceChildren(...messages.map(message => {
      const row = document.createElement('div');
      row.textContent = message;
      return row;
    }));
  }

  function reportSoundStatus(line: number, notice: SoundNotice | undefined, detail: string, path?: string) {
    const url = path && new URL(path, document.baseURI).href;
    if (notice === 'failed' && url && networkMisses.has(url)) notice = 'offline';
    if (notice === 'outside') externalSounds.add(detail);
    else if (notice) soundLoads.set(line, { notice, detail, url });
    else soundLoads.delete(line);
    showSoundStatus();
  }

  const largeVisual = document.createElement('section');
  largeVisual.className = 'learning-full-visual';
  largeVisual.setAttribute('aria-label', labels.visuals.full);
  largeVisual.hidden = true;
  frame.before(largeVisual);

  page.lang = language;
  heading.textContent = labels.heading;
  play.textContent = copy.instrumentDemo.play;
  undo.setAttribute('aria-label', labels.undo);
  drums.textContent = labels.openAsDrums;
  tuneButton.textContent = labels.openAsTune;
  keepButton.textContent = labels.pieces.keep;
  shareButton.textContent = labels.share.button;
  strudelButton.textContent = labels.share.openOnStrudel;
  returnButton.textContent = copy.backstage.back;
  symbols.setAttribute('aria-label', labels.symbols);

  type InlineView = {
    follow: (cycle?: number, cps?: number) => void;
    replacePattern?: (pattern: Pattern, cycle?: number) => void;
    disconnect?: () => void;
  };
  const widgets = new Map<string, { element: HTMLElement; view: InlineView; drum?: DrumStripSource; visual?: VisualSource }>();
  let large: { source: VisualSource; view: InlineView } | undefined;
  const drumRevisions = new WeakMap<LearningEvaluation, DrumStripSource[]>();
  const sourceRevisions = new Map<LearningEvaluation, CodeLocations>();
  let editor: ReturnType<typeof createCodeEditor> | undefined;
  const sliders = setupNumberSliders(labels.blocks, available => { sliderKey.hidden = !available; });
  const blocks = setupBlocks(page, frame, dock, labels.blocks, () => editor?.view, sliders.open, result => {
    void previewSuggestion(result);
  }, () => !recoveryPending);
  let latest: LearningEvaluation | undefined;
  let evaluated: LearningEvaluation | undefined;
  let lastWorkingSource = startCode;
  let visible: LearningEvaluation | undefined;
  let pending: number | undefined;
  let recoveryPending = false;
  let playing = false;
  let transportRequest = 0;
  let mapsReady = false;
  let evaluationVersion = 0;
  let asyncEvaluation: Promise<void> | undefined;
  let offlineMapSource: string | undefined;
  const player = createEditorPlayer(output => {
    const result = output?.result ?? latest;
    const source = result && sourceRevisions.get(result);
    if (result && source && result !== visible) applyWidgets(result, source);
    widgets.forEach(widget => widget.view.follow(output?.cycle, result?.cps));
    large?.view.follow(output?.cycle, result?.cps);
    editor?.showPlaying(source, output?.locations);
    if (result && source) forgetOldSources(result);
  }, { soundStatus: reportSoundStatus });

  const pieces = setupPieces(page, labels.pieces, labels.share, () => editor?.view.state.doc.toString() ?? '', code => {
    const view = editor?.view;
    if (!view) return;
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: code },
      annotations: isolateHistory.of('full'),
      scrollIntoView: true,
    });
  }, {
    share: code => shareCode(code),
    openOnStrudel: code => openOnStrudel(code),
  });

  let active: Mission | undefined;
  // The free task shown after a Mission. It is only a note: nothing checks or waits for it.
  let freeTask: Mission | undefined;
  let progress: MissionProgress = { done: [] };
  let announced = 0;
  // What the Missions started from: the example, or the code the learner started an own Tune or Drum Loop Mission on.
  const exampleOpening = evaluateLearningCode(startCode, undefined, player);
  let opening = exampleOpening;
  let openingScore = opening.ok ? missionScore(opening) : undefined;
  function setOpening(source: string | undefined) {
    const result = source === undefined || source === startCode ? undefined : evaluateLearningDraft(source, player);
    opening = result?.ok ? result : exampleOpening;
    openingScore = opening.ok ? missionScore(opening) : undefined;
  }
  // The code before a Skip changed it: Undo back to it unties the Mission the Skip tied.
  let skipped: { mission: Mission; before: string } | undefined;
  let own: OwnStart = {};
  let ownRequests = 0;
  const missionStrip = setupMissionStrip(page, labels.missions, mission => {
    active = mission;
    freeTask = undefined;
    skipped = undefined;
    if (pending !== undefined) flushEvaluation();
    else updateMissions(evaluated);
  }, skipMission, reset, startMissionFrom);

  function updateMissions(result?: LearningEvaluation) {
    if (skipped && editor && editor.view.state.doc.toString() === skipped.before) {
      const { mission } = skipped;
      skipped = undefined;
      progress = { ...progress, done: progress.done.filter(done => done !== mission) };
      saveMissionProgress(progress);
      announced = Math.min(announced, progress.done.length);
      freeTask = undefined;
      active = mission;
    }
    if (active && !progress.done.includes(active) && result && openingScore) {
      const next = checkMissionPath(active, progress, missionScore(result), openingScore);
      active = next.active;
      const finished = next.progress.done.filter(done => !progress.done.includes(done) && hasFreeTask(done));
      if (finished.length) freeTask = finished[finished.length - 1];
      if (next.progress !== progress) {
        progress = next.progress;
        saveMissionProgress(progress);
      }
    }
    missionStrip.render(active, progress.done, freeTask);
    if (progress.done.length > announced) {
      announced = progress.done.length;
      void player.playMissionSuccess().catch(() => { /* The tied knot still gives feedback. */ });
    }
  }

  function startMissionFrom(kind: 'example' | 'tune' | 'drums') {
    if (!editor) return;
    flushEvaluation();
    const current = editor.view.state.doc.toString();
    let source: string;
    if (kind === 'example') {
      // The example start replaces code, so a learner's own code is only replaced after they agree.
      if (current.trim() !== startCode.trim() && !window.confirm(labels.missions.start.replaceExample)) return;
      source = startCode;
    } else {
      const lines = own[kind];
      if (!lines) return;
      source = startFromOwn(current, lines);
    }
    if (source !== current) {
      editor.view.dispatch({
        changes: { from: 0, to: editor.view.state.doc.length, insert: source },
        annotations: isolateHistory.of('full'),
        scrollIntoView: true,
      });
    }
    saveMissionStart(kind === 'example' ? undefined : source);
    setOpening(kind === 'example' ? undefined : source);
    flushEvaluation();
  }

  function skipMission() {
    if (!recoveryPending) guardEvaluation(applyMissionSolution);
  }

  function applyMissionSolution() {
    const mission = active;
    if (!mission || !editor || !opening.ok || !openingScore) return;
    flushEvaluation();
    if (active !== mission) return;

    const doc = editor.view.state.doc;
    const result = evaluated ?? opening;
    const score = missionScore(result);
    let changes = evaluated && meetsMission(mission, score, openingScore, progress.hatGoal) ? undefined
      : ChangeSet.of(missionSolution(mission, doc, result, score, progress.hatGoal), doc.length);
    if (changes) {
      const proposed = changes.apply(doc).toString();
      if (evaluateLearningDraft(proposed, player)?.ok === false) {
        const workingDoc = Text.of(lastWorkingSource.split('\n'));
        const workingResult = latest ?? opening;
        const example = missionSolution(mission, workingDoc, workingResult, missionScore(workingResult), progress.hatGoal);
        const recovered = ChangeSet.of(example, workingDoc.length).apply(workingDoc).toString();
        if (evaluateLearningDraft(recovered, player)?.ok === false) return;
        changes = ChangeSet.of({ from: 0, to: doc.length, insert: recovered }, doc.length);
      }
      let selection: { anchor: number; head: number } | undefined;
      changes.iterChanges((_from, _to, from, to, inserted) => {
        selection = { anchor: from + (inserted.lines > 1 && inserted.line(1).length === 0 ? 1 : 0), head: to };
      });
      editor.view.dispatch({
        changes,
        selection,
        annotations: isolateHistory.of('full'),
        scrollIntoView: true,
      });
    }
    skipped = undefined;
    if (!progress.done.includes(mission)) {
      if (changes) skipped = { mission, before: doc.toString() };
      progress = { ...progress, done: [...progress.done, mission] };
      saveMissionProgress(progress);
    }
    active = nextMission(progress.done);
    // After a Skip the note stays only under the Mission that follows the skipped one, or once the path ends.
    freeTask = hasFreeTask(mission) && (active === undefined || active === missions[missions.indexOf(mission) + 1])
      ? mission : undefined;
    // A solution that changes nothing leaves no evaluation pending.
    const flushing = pending !== undefined;
    flushEvaluation();
    if (!flushing) updateMissions(evaluated);
  }

  function showSymbols(focused: boolean) {
    symbols.hidden = !focused;
  }

  function addSymbol(label: string, action: () => void, isAction = false) {
    const key = document.createElement('button');
    key.type = 'button';
    key.textContent = label;
    if (isAction) key.classList.add('learning-editor-symbol-action');
    key.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      event.preventDefault();
      if (!isAction) action();
    });
    if (isAction) key.addEventListener('touchend', event => {
      const touch = event.changedTouches[0];
      if (!touch || event.touches.length || !key.contains(document.elementFromPoint(touch.clientX, touch.clientY))) return;
      event.preventDefault();
      action();
    }, { passive: false });
    key.addEventListener('click', event => {
      if (isAction || event.detail === 0) action();
    });
    symbols.append(key);
    return key;
  }

  for (const symbol of ['"', '(', ')', '.', '<', '>', '~', '*', '[', ']', ',', '$:']) {
    addSymbol(symbol, () => editor?.insert(symbol));
  }
  const sliderKey = addSymbol(labels.slider, () => {
    if (editor) sliders.openAtCaret(editor.view);
  }, true);
  sliderKey.hidden = true;
  addSymbol(`${labels.done} ⌄`, () => editor?.view.contentDOM.blur(), true);

  function forgetOldSources(retain: LearningEvaluation) {
    for (const [result, locations] of sourceRevisions) {
      if (result === retain) break;
      editor?.discardLocations(locations);
      sourceRevisions.delete(result);
    }
  }

  const voiceSignature = () => `${hasSavedMyVoice()} ${[...keptVoiceNames()].sort().join()}`;

  function showDiagnostics(issues: readonly EditorDiagnostic[] = []) {
    const [issue] = issues;
    const messages = labels.diagnostics;
    const message = issue ? messages[issue.key](issue.detail ?? '') : '';
    const sentence = issue?.suggestion ? `${message} ${messages.suggestion(issue.suggestion)}` : message;
    const text = issue?.line ? messages.line(issue.line, sentence) : sentence;
    diagnostic.textContent = issue?.raw ? `${text} ${issue.raw}` : text;
    symbolDiagnostic.textContent = text;
    editor?.showDiagnostics(issues);
  }

  function evaluate(source: string) {
    if (recoveryPending || !editor) return;
    offlineMapSource = undefined;
    const version = ++evaluationVersion;
    const isCurrent = () => evaluationVersion === version && editor?.view.state.doc.toString() === source;
    externalSounds.clear();
    soundLoads.clear();
    showSoundStatus();
    const bindings = createEditorSampleBindings((notice, detail) => {
      if (notice === 'outside' && isCurrent()) {
        externalSounds.add(detail);
        showSoundStatus();
      }
    }, isCurrent);
    const asyncReason = learningCodeAsyncReason(source);
    if (asyncReason) {
      evaluated = undefined;
      const ready = asyncReason === 'await' ? prepareEditorPrebake() : Promise.resolve();
      const task = ready.then(async () => {
        if (!isCurrent()) return;
        const result = await evaluateLearningCodeAsync(source, bindings, player, {
          run: guardEvaluation, resume: guardLearnerContinuation, isCurrent,
        });
        if (isCurrent()) guardEvaluation(() => applyEvaluation(source, result));
      }).finally(() => {
        if (task === asyncEvaluation) asyncEvaluation = undefined;
      });
      asyncEvaluation = task;
      return;
    }
    asyncEvaluation = undefined;
    guardEvaluation(() => applyEvaluation(source, evaluateLearningCode(source, bindings, player)));
  }

  function applyEvaluation(source: string, evaluation: LearningResult) {
    if (!editor) return;
    if (!evaluation.ok) {
      if (evaluation.error.raw === soundMapNeedsNetwork) offlineMapSource = source;
      evaluated = undefined;
      updateMissions();
      showDiagnostics([explainLearningError(evaluation.error, source)]);
      return;
    }
    const title = evaluation.metadata?.title;
    document.title = title ? `${title} · ${editorTitle}` : editorTitle;
    const warnings = explainSoundWarnings(evaluation.patterns, registeredEditorSoundNames(), hasSavedMyVoice(), keptVoiceNames());
    if (!mapsReady) warnings.clear();
    showDiagnostics([...(evaluation.warnings ?? []).map(warning => explainLearningError(warning, source)), ...warnings.values()]);
    const result = warnings.size
      ? { ...evaluation, patterns: evaluation.patterns.filter(({ line }) => !warnings.has(line)) }
      : evaluation;
    const sources = [...result.bands, ...result.punchCards];
    const inlineVisuals = result.visuals.filter(visual => visual.inline);
    showLiveSliders(editor.view, result.sliders);
    const drums = drumStripSources(editor.view.state.doc, result);
    const locations = editor.captureLocations(result.locations, [...sources, ...drums, ...inlineVisuals]);
    sourceRevisions.set(result, locations);
    drumRevisions.set(result, drums);
    lastWorkingSource = source;
    latest = evaluated = result;
    updateMissions(result);
    const cycle = player.replace(result);
    for (const { id, pattern } of sources) widgets.get(id)?.view.replacePattern?.(pattern, cycle);
    if (cycle !== undefined) return;
    applyWidgets(result, locations);
    forgetOldSources(result);
  }

  function visualLabel({ kind }: VisualSource) {
    if (kind === 'pianoroll' || kind === 'punchcard' || kind === 'wordfall') return labels.pianoRoll;
    if (kind === 'tscope' || kind === 'fscope') return labels.visuals.scope;
    return labels.visuals[kind];
  }

  function applyWidgets(result: LearningEvaluation, locations: CodeLocations) {
    if (!editor) return;
    visible = result;
    const drums = drumRevisions.get(result) ?? [];
    const fullVisual = result.visuals.filter(visual => !visual.inline).at(-1);
    if (fullVisual !== large?.source) {
      large?.view.disconnect?.();
      large = undefined;
      largeVisual.replaceChildren();
      largeVisual.hidden = !fullVisual;
      if (fullVisual) {
        const element = document.createElement('div');
        const view = drawLearningVisual(element, fullVisual, visualLabel(fullVisual));
        largeVisual.append(element);
        large = { source: fullVisual, view };
      }
    }
    const sources = [...result.bands, ...result.punchCards, ...drums, ...result.visuals.filter(visual => visual.inline)]
      .sort((a, b) => a.to - b.to);
    const cardIds = new Set(result.punchCards.map(card => card.id));
    for (const [id, widget] of widgets) {
      if (sources.some(source => source.id === id)) continue;
      widget.view.disconnect?.();
      widgets.delete(id);
    }
    editor.showBands(sources.map(source => {
      const { id, to, pattern } = source;
      const drum = 'weavable' in source ? source : undefined;
      const visual = 'options' in source ? source : undefined;
      let widget = widgets.get(id);
      if (!widget || widget.drum !== drum || widget.visual !== visual) {
        widget?.view.disconnect?.();
        const element = document.createElement('div');
        const view = visual ? drawLearningVisual(element, visual, visualLabel(visual))
          : drum ? drawDrumStrip(element, drum, result.cps, labels.blocks.drumPattern(drum.line))
          : cardIds.has(id) ? drawPunchCard(element, pattern, labels.pianoRoll) : drawStaffBand(element, pattern, {
            measureCount: 1, language, labels: copy.staffBand, respectReducedMotion: true,
          });
        widget = { element, view, drum, visual };
        widgets.set(id, widget);
      }
      return { to: locations.get(id)?.end ?? to, element: widget.element };
    }));
  }

  function preview(example: string) {
    const openedEditor = editor;
    void player.preview(example).catch(() => {
      if (editor === openedEditor) status.textContent = copy.instrumentDemo.audioError;
    });
  }

  function open(append?: string) {
    detachNetworkListener?.();
    detachNetworkListener = onSoundNeedsNetwork(soundNeedsNetwork);
    window.addEventListener('online', retrySoundLoads);
    page.hidden = false;
    document.title = editorTitle;
    void player.enableMissionFeedback().catch(() => { /* Sound remains optional. */ });
    const source = append === undefined ? loadEditorCode() : appendCode(loadEditorCode(), append);
    if (append !== undefined) saveEditorCode(source);
    recoveryPending = interruptedEvaluation();
    progress = loadMissionProgress();
    announced = progress.done.length;
    active = nextMission(progress.done);
    freeTask = undefined;
    skipped = undefined;
    missionStrip.render(active, progress.done);
    setOpening(loadMissionStart());
    if (opening.ok) player.replace(opening);
    own = {};
    missionStrip.showOwn(own);
    const ownRequest = ++ownRequests;
    void loadOwnStart().then(found => {
      if (ownRequest !== ownRequests) return;
      own = found;
      missionStrip.showOwn(found);
    });
    undo.disabled = true;
    editor = createCodeEditor(frame, source, labels.source, (code, fromLiveSlider) => {
      saveEditorCode(code);
      if (recoveryPending) return;
      if (fromLiveSlider && !asyncEvaluation) {
        if (pending === undefined && evaluated) {
          lastWorkingSource = code;
          updateMissions(evaluated);
        }
        return;
      }
      window.clearTimeout(pending);
      pending = window.setTimeout(() => {
        pending = undefined;
        if (editor) evaluate(editor.view.state.doc.toString());
      }, 280);
    }, showSymbols, available => { undo.disabled = !available; }, [
      strudelLinkPaste({
        startCode,
        confirmReplacement: () => window.confirm(labels.replaceLinkCode),
        showProblem: key => {
          if (recoveryPending) status.textContent = labels.diagnostics[key]();
          else showDiagnostics([{ key, severity: 'warning' }]);
        },
      }),
      codeAutocomplete({ language, label: labels.completions, play: copy.instrumentDemo.play, preview }),
      codeHelp({ language, ...labels.help, play: copy.instrumentDemo.play, preview }),
      blocks.extensions,
      sliders.extensions,
      liveSliderExtensions(labels.slider),
    ]);
    blocks.attach(editor.view);
    if (recoveryPending) showDiagnostics([{ key: 'interruptedCode', severity: 'warning' }]);
    else evaluate(source);
    status.textContent = '';
    const openedEditor = editor;
    void prepareEditorSounds().catch(() => {
      if (editor === openedEditor) status.textContent = copy.instrumentDemo.audioError;
    });
    void Promise.all([prepareEditorPrebake(), refreshMyVoice()]).then(() => {
      if (editor !== openedEditor) return;
      mapsReady = true;
      if (pending === undefined && !asyncEvaluation) evaluate(editor.view.state.doc.toString());
    }).catch(() => {
      if (editor === openedEditor) status.textContent = copy.instrumentDemo.audioError;
    });
    void pieces.open();
    heading.focus();
  }

  function closeEditor() {
    pieces.close();
    stop();
    evaluationVersion++;
    asyncEvaluation = undefined;
    offlineMapSource = undefined;
    detachNetworkListener?.();
    detachNetworkListener = undefined;
    window.removeEventListener('online', retrySoundLoads);
    networkMisses.clear();
    window.clearTimeout(pending);
    pending = undefined;
    widgets.forEach(widget => widget.view.disconnect?.());
    widgets.clear();
    large?.view.disconnect?.();
    large = undefined;
    largeVisual.replaceChildren();
    largeVisual.hidden = true;
    blocks.close();
    editor?.view.destroy();
    editor = undefined;
    showSymbols(false);
    showDiagnostics();
    externalSounds.clear();
    showSoundStatus();
    sourceRevisions.clear();
    latest = evaluated = visible = undefined;
    lastWorkingSource = startCode;
  }

  function reset() {
    closeEditor();
    clearEditorProgress();
    clearInterruptedEvaluation();
    open();
  }

  returnButton.addEventListener('click', () => {
    flushEvaluation();
    closeEditor();
    page.hidden = true;
    back();
  });

  undo.addEventListener('click', () => editor?.undo());

  // Reads the drum lines out of the code. The code itself is never changed.
  drums.addEventListener('click', () => {
    if (!editor) return;
    flushEvaluation();
    const { loop, misfits } = readDrumLines(editor.view.state.doc.toString());
    const named = misfits.map(({ line, text }) => labels.drumMisfitLine(line, text)).join(' · ');
    if (!loop) {
      status.textContent = misfits.length ? labels.drumMisfits(named) : labels.noDrumLines;
      return;
    }
    saveEditorCode(editor.view.state.doc.toString());
    closeEditor();
    page.hidden = true;
    openDrums(loop, misfits.length ? labels.drumMisfits(named) : '');
  });

  // Reads the melody line out of the code. The code itself is never changed.
  tuneButton.addEventListener('click', () => {
    if (!editor) return;
    flushEvaluation();
    const source = editor.view.state.doc.toString();
    const { parsed, misfits } = readTuneLines(source);
    if (!parsed) {
      const named = misfits.map(({ line, text }) => labels.drumMisfitLine(line, text)).join(' · ');
      status.textContent = misfits.length ? labels.tuneMisfits(named) : labels.noTuneLines;
      return;
    }
    saveEditorCode(source);
    closeEditor();
    page.hidden = true;
    openTune(parsed);
  });

  // Copies a link that carries the code in its fragment. Voices only Staffweave knows are swapped for piano.
  async function shareCode(source: string) {
    const names = voiceSoundNames;
    const voices = usesVoiceName(source, names);
    const url = shareUrl(`${location.origin}${location.pathname}`, swapVoicesForPiano(source, names), voices);
    try {
      await navigator.clipboard.writeText(url);
      return voices ? labels.share.copiedVoices : labels.share.copied;
    } catch {
      window.prompt(labels.share.copyByHand, url);
      return '';
    }
  }

  // Opens the same portable code on strudel.cc, where own sounds are not known and play as piano.
  function openOnStrudel(source: string) {
    window.open(strudelCcUrl(portableStrudelCode(source)), '_blank', 'noopener,noreferrer');
    return labels.share.strudelNote;
  }

  shareButton.addEventListener('click', async () => {
    if (!editor) return;
    flushEvaluation();
    status.textContent = await shareCode(editor.view.state.doc.toString());
  });

  strudelButton.addEventListener('click', () => {
    if (!editor) return;
    flushEvaluation();
    status.textContent = openOnStrudel(editor.view.state.doc.toString());
  });

  function stop() {
    transportRequest++;
    playing = false;
    play.textContent = copy.instrumentDemo.play;
    player.stop();
    soundLoads.clear();
    showSoundStatus();
  }

  function flushEvaluation() {
    if (pending === undefined || !editor) return;
    window.clearTimeout(pending);
    pending = undefined;
    evaluate(editor.view.state.doc.toString());
  }

  async function previewSuggestion(result: LearningEvaluation) {
    flushEvaluation();
    const request = playing ? transportRequest : ++transportRequest;
    playing = true;
    play.textContent = copy.instrumentDemo.stop;
    try {
      await player.previewSuggestion(result, () => {
        if (request !== transportRequest) return;
        playing = false;
        play.textContent = copy.instrumentDemo.play;
      });
    } catch (error) {
      if (request !== transportRequest) return;
      stop();
      status.textContent = copy.instrumentDemo.audioError;
      console.error('Suggestion playback failed', error);
    }
  }

  play.addEventListener('click', async () => {
    if (playing) {
      stop();
      return;
    }
    if (recoveryPending && editor) {
      recoveryPending = false;
      evaluate(editor.view.state.doc.toString());
    } else flushEvaluation();
    const request = ++transportRequest;
    status.textContent = '';
    playing = true;
    play.textContent = copy.instrumentDemo.stop;
    try {
      // A voice kept in Backstage after the editor opened is picked up here, so the first play is not silent.
      // Only code that names the voice waits for the device read; other code starts without delay.
      if (editor && /my_voice|voice_/i.test(editor.view.state.doc.toString())) {
        const hadVoices = voiceSignature();
        await refreshMyVoice();
        if (request !== transportRequest) return;
        if (hadVoices !== voiceSignature()) evaluate(editor.view.state.doc.toString());
      }
      while (asyncEvaluation) {
        await asyncEvaluation;
        if (request !== transportRequest) return;
        flushEvaluation();
      }
      await player.play();
    } catch (error) {
      if (request !== transportRequest) return;
      stop();
      status.textContent = copy.instrumentDemo.audioError;
      console.error('Editor playback failed', error);
    }
  });

  // Opens the editor for a shared link. The learner's own code is replaced only after they agree.
  function openShared({ code, voicesSwapped }: SharedCode) {
    const current = loadEditorCode();
    const replace = current === code || current === startCode || window.confirm(labels.share.replace);
    if (replace) saveEditorCode(code);
    open();
    if (replace) status.textContent = voicesSwapped ? labels.share.openedVoices : labels.share.opened;
  }

  function showUnreadableShare() {
    open();
    status.textContent = labels.share.unreadable;
  }

  return {
    open: () => open(), openWith: (lines: string) => open(lines),
    openShared, showUnreadableShare,
  };
}
