import { setupPractice } from './practice';
import { auditionPitch, patternSuffix, playPhrase, setTempo, stopSound } from './audition';
import { languageFor, pitchName } from './naming';
import { miniSource, phrase } from './phrase';
import { drawStaff, revealStaffNote } from './staff';
import { setupRhythmLesson } from './rhythm-lesson';
import { setupInstrumentDemo } from './instrument-demo';
import { setupDrumLoopView } from './drum-loop-view';
import { setupTuneView } from './tune-view';
import { setupBackstage } from './backstage';
import { setupLearningEditor } from './learning-editor/page';
import { readShareFragment } from './learning-editor/share-link';
import { hasSeenIntro } from './intro/first-visit';
import { setupIntro } from './intro/view';
import { de } from './locales/de';
import { en } from './locales/en';
import './style.css';
import './backstage-activity.css';

const staffArt = document.querySelector<HTMLDivElement>('#staff-art')!;
const scoreScroll = document.querySelector<HTMLElement>('.score-scroll')!;
const piano = document.querySelector<HTMLElement>('.keyboard')!;
const pattern = document.querySelector<HTMLElement>('#pattern')!;
const status = document.querySelector<HTMLElement>('#audio-status')!;

function reportFailure(error: unknown) {
  stopPitch();
  console.error('Audio playback failed', error);
  status.textContent = 'Audio playback failed. Try again.';
}

function button(index: number, view: 'staff' | 'piano', name: string) {
  const control = document.createElement('button');
  control.type = 'button';
  control.className = view === 'staff' ? 'staff-note' : 'piano-key';
  control.setAttribute('aria-label', name + ' on the ' + view);
  control.setAttribute('aria-pressed', 'false');
  control.addEventListener('click', () => {
    status.textContent = '';
    showSounding(-1);
    highlight(index);
    void auditionPitch(index, playing => showSounding(playing ? index : -1)).catch(reportFailure);
  });
  return control;
}

pattern.append('note("');
let cursor = 0;
const views = phrase.map((pitch, index) => {
  const name = pitchName(pitch, navigator.language);
  const staff = button(index, 'staff', name);
  staff.hidden = true;
  staffArt.parentElement!.append(staff);
  const key = button(index, 'piano', name);
  key.textContent = name;
  piano.append(key);
  const start = miniSource.indexOf(pitch.token, cursor);
  const token = document.createTextNode(pitch.token);
  pattern.append(miniSource.slice(cursor, start), token);
  cursor = start + pitch.token.length;
  return { staff, key, token };
});
pattern.append(miniSource.slice(cursor), patternSuffix);

let sounding = -1;
function showSounding(index: number) {
  if (sounding === index) return;
  views[sounding]?.staff.removeAttribute('data-active');
  sounding = index;
  views[sounding]?.staff.setAttribute('data-active', '');
}

let active = -1;
function highlight(index: number) {
  if (active === index) return;
  if (active >= 0) {
    const { staff, key, token } = views[active];
    staff.setAttribute('aria-pressed', 'false');
    key.setAttribute('aria-pressed', 'false');
    token.parentElement!.replaceWith(token);
  }
  active = index;
  if (index >= 0) {
    const { staff, key, token } = views[index];
    staff.setAttribute('aria-pressed', 'true');
    revealStaffNote(scoreScroll, staff);
    key.setAttribute('aria-pressed', 'true');
    const mark = document.createElement('mark');
    token.replaceWith(mark);
    mark.append(token);
  }
}

const tempo = document.querySelector<HTMLSelectElement>('#tempo')!;
tempo.addEventListener('change', () => setTempo(Number(tempo.value)));

document.querySelector('#play')!.addEventListener('click', () => {
  status.textContent = '';
  highlight(-1);
  showSounding(-1);
  void playPhrase(index => {
    highlight(index);
    showSounding(index);
  }).catch(reportFailure);
});
document.querySelector('#stop')!.addEventListener('click', stopPitch);

await drawStaff(staffArt, views.map(view => view.staff), scoreScroll);
function stopPitch() {
  stopSound();
  highlight(-1);
  showSounding(-1);
}
setupPractice(stopPitch);
const rhythm = setupRhythmLesson();
const demo = setupInstrumentDemo();
const drumLoop = setupDrumLoopView(demo.open, demo.voiceSound, lines => learningEditor.openWith(lines));
const pitchLesson = document.querySelector<HTMLElement>('#lesson')!;
const pitchHeading = document.querySelector<HTMLElement>('#pitch-heading')!;
const openPitch = document.querySelector<HTMLButtonElement>('#demo-open-pitch')!;
const openDrumLoop = document.querySelector<HTMLButtonElement>('#demo-open-drums')!;
const pitchBackToDemo = document.querySelector<HTMLButtonElement>('#pitch-back-to-demo')!;
const openRhythmFromPitch = document.querySelector<HTMLButtonElement>('#open-rhythm')!;
const openRhythmFromDemo = document.querySelector<HTMLButtonElement>('#demo-open-rhythm')!;
const returnFromRhythm = document.querySelector<HTMLButtonElement>('#return-from-rhythm')!;
const language = languageFor(navigator.language);
const copy = language === 'de' ? de : en;
document.querySelector<HTMLAnchorElement>('#footer-impressum')!.textContent = copy.legal.impressum;
document.querySelector<HTMLAnchorElement>('#footer-privacy')!.textContent = copy.legal.privacy;
const tune = setupTuneView(copy, language, demo.open, demo.voiceSound, lines => learningEditor.openWith(lines));
const openTune = document.querySelector<HTMLButtonElement>('#demo-open-tune')!;
openTune.textContent = copy.tune.heading;
openTune.addEventListener('click', () => {
  demo.close();
  tune.open();
});

openPitch.textContent = copy.instrumentDemo.openPitch;
openDrumLoop.textContent = copy.drumLoop.open;
pitchBackToDemo.lang = openRhythmFromPitch.lang = language;
pitchBackToDemo.textContent = copy.instrumentDemo.back;
openRhythmFromPitch.textContent = openRhythmFromDemo.textContent = copy.rhythm.open;

function showPitch(focus: HTMLElement) {
  pitchLesson.hidden = pitchHeading.hidden = false;
  document.title = `${pitchHeading.textContent} · Scoreloom`;
  focus.focus();
}

openDrumLoop.addEventListener('click', () => {
  demo.close();
  drumLoop.open();
});
openPitch.addEventListener('click', () => {
  demo.close();
  showPitch(pitchHeading);
});
pitchBackToDemo.addEventListener('click', () => {
  stopPitch();
  demo.open();
  pitchLesson.hidden = pitchHeading.hidden = true;
});

let rhythmOpenedFromPitch = false;
openRhythmFromPitch.addEventListener('click', () => {
  stopPitch();
  rhythmOpenedFromPitch = true;
  returnFromRhythm.textContent = copy.rhythm.back;
  pitchLesson.hidden = pitchHeading.hidden = true;
  rhythm.open();
});
openRhythmFromDemo.addEventListener('click', () => {
  demo.close();
  rhythmOpenedFromPitch = false;
  returnFromRhythm.textContent = copy.instrumentDemo.back;
  rhythm.open();
});
returnFromRhythm.addEventListener('click', () => {
  if (rhythmOpenedFromPitch) showPitch(openRhythmFromPitch);
  else demo.open();
  rhythm.close();
});

const backstage = setupBackstage(copy, language);
const learningEditor = setupLearningEditor(copy, language, backstage.open, drumLoop.openLoop, parsed => tune.openTune(parsed));
const intro = setupIntro(copy, language, backstage);
document.querySelector('#backstage-activities')!.setAttribute('aria-label', copy.backstage.activities);

let sharedVoice: ReturnType<typeof backstage.voiceSound>;
function openDemoFromBackstage() {
  const voice = backstage.voiceSound();
  if (voice && voice !== sharedVoice) {
    demo.useVoiceSound(voice);
    sharedVoice = voice;
  }
  demo.open();
}

document.querySelector<HTMLButtonElement>('#backstage-keep')!.addEventListener('click', () => {
  backstage.close();
  openDemoFromBackstage();
  demo.revealKeep();
});

const activities = [
  ['#backstage-open-demo', copy.instrumentDemo.heading, openDemoFromBackstage],
  ['#backstage-open-drums', copy.drumLoop.open, drumLoop.open],
  ['#backstage-open-tune', copy.tune.heading, tune.open],
  ['#backstage-open-exercises', copy.backstage.exercises, () => showPitch(pitchHeading)],
  ['#backstage-open-code', copy.learningEditor.heading, learningEditor.open],
  ['#backstage-open-intro', copy.intro.again, () => intro.open({ autoStart: true })],
] as const;
for (const [selector, label, open] of activities) {
  const control = document.querySelector<HTMLButtonElement>(selector)!;
  control.textContent = label;
  control.addEventListener('click', () => {
    backstage.close();
    open();
  });
}

const returnToBackstage = document.querySelector<HTMLButtonElement>('#demo-back-to-backstage')!;
returnToBackstage.textContent = copy.backstage.back;
returnToBackstage.addEventListener('click', () => {
  demo.close();
  backstage.open();
});

// A shared link keeps the code in the fragment and opens straight in the editor.
const shared = readShareFragment(location.hash);
if (shared) history.replaceState(null, '', location.pathname + location.search);
window.addEventListener('hashchange', () => {
  if (readShareFragment(location.hash)) location.reload();
});
if (shared === 'invalid') learningEditor.showUnreadableShare();
else if (shared) learningEditor.openShared(shared);
else if (hasSeenIntro()) backstage.open(false);
else intro.open();
