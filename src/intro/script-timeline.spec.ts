import { expect, test } from '@playwright/test';
import { introState as firstMelodyState } from './script';
import { introLength, introState, nextBoundary, sectionStart } from './script-timeline';

const melody = '$: note("<[c4 e4 g4 a4] [g4 f4 d4 c4]>").s("marimba")._staff()';
const drum = '$: s("bd ~ sd ~, hh*8")';
const bass = '$: note("c2 ~ g2 ~").s("bass")';

test('places each section after an integral number of measures', () => {
  expect(['melody', 'drum', 'bass', 'join-in', 'growth', 'fade', 'hand-over'].map(sectionStart))
    .toEqual([0, 7, 14, 21, 28, 37, 39]);
  expect(sectionStart('unknown')).toBeUndefined();
  expect(introLength).toBe(39);
});

test('continues the existing melody script into drums and bass', () => {
  for (const position of [0, 1.5, 3, 6.99]) {
    expect(introState(position)).toMatchObject(firstMelodyState(position));
  }

  expect(introState(7).code).toBe(`setcpm(112/4)\n\n${melody}`);
  const drumTyping = introState(8.5);
  expect(drumTyping.current).toMatchObject({ section: 'drum', label: 'drum' });
  expect(drumTyping.current!.typed).toBeGreaterThan(0);
  expect(drumTyping.current!.typed).toBeLessThan(drumTyping.current!.total);
  expect(drumTyping.code).toContain('$: s(');
  expect(drumTyping.playable).not.toContain('$: s(');
  expect(introState(10).playable).toContain(drum);
  expect(introState(17).playable).toContain(bass);
});

test('holds all three playable lines during join-in', () => {
  const opening = introState(21);
  const last = introState(27.99);
  expect(opening).toMatchObject({ section: 'join-in', complete: ['melody', 'drum', 'bass'], finished: false });
  expect(opening.current).toBeUndefined();
  expect(last.code).toBe(opening.code);
  expect(last.playable).toBe(opening.playable);
});

test('types reverb and faster hats in place as separate complete revisions', () => {
  const roomTyping = introState(29);
  expect(roomTyping.code).toContain('.room');
  expect(roomTyping.playable).not.toContain('.room');
  expect(roomTyping.current).toMatchObject({ section: 'growth', label: 'effect' });
  expect(introState(30).playable).toContain('.s("marimba").room(0.5)._staff()');
  const hatsTyping = introState(32.5);
  expect(hatsTyping.code).toContain('hh*1"');
  expect(hatsTyping.playable).toContain('hh*8"');
  expect(hatsTyping.current).toMatchObject({ section: 'growth', label: 'drum' });
  const grown = introState(33);
  expect(grown.complete).toEqual(['melody', 'drum', 'bass', 'room', 'hi-hats']);
  expect(grown.playable).toBe([
    'setcpm(112/4)', melody.replace('._staff()', '.room(0.5)._staff()'), drum.replace('hh*8', 'hh*16'), bass,
  ].join('\n\n'));
  expect(grown.code).toBe(grown.playable);
});

test('keeps the learner’s revised melody when adding reverb', () => {
  const edit = melody.replace('c4 e4', 'c4 f4');
  expect(introState(24, { melodyLine: edit }).playable).toContain(edit);
  expect(introState(33, { melodyLine: edit }).playable).toContain(edit.replace('._staff()', '.room(0.5)._staff()'));
});

test('shows complete lines with reduced motion while preserving scheduled playback', () => {
  for (const [position, line] of [[0, melody], [7, drum], [14, bass], [28, '.room(0.5)'], [32, 'hh*16']] as const) {
    const instant = introState(position, { instant: true });
    expect(instant.code).toContain(line);
    expect(instant.current!.typed).toBe(instant.current!.total);
    expect(instant.playable).toBe(introState(position).playable);
    expect(instant.playable).not.toContain(line);
  }
});

test('fades from full level to silence without changing the displayed code', () => {
  const code = introState(36).code;
  expect(introState(37)).toMatchObject({ code, fadeLevel: 1, section: 'fade', finished: false });
  expect(introState(38)).toMatchObject({ code, fadeLevel: 0.5, section: 'fade', finished: false });
  expect(introState(39)).toMatchObject({ code, fadeLevel: 0, section: 'hand-over', finished: true });
  expect(introState(42)).toMatchObject({ code, fadeLevel: 0, section: 'hand-over', finished: true });
});

test('lists joins, hold, fade and hand-over at their upcoming measure boundaries', () => {
  const actions = [
    { action: 'join', section: 'melody', revision: 'melody', measure: 4 },
    { action: 'join', section: 'drum', revision: 'drum', measure: 11 },
    { action: 'join', section: 'bass', revision: 'bass', measure: 18 },
    { action: 'join-in', measure: 21 },
    { action: 'join', section: 'growth', revision: 'room', measure: 31 },
    { action: 'join', section: 'growth', revision: 'hi-hats', measure: 34 },
    { action: 'fade', measure: 37 },
    { action: 'hand-over', measure: 39 },
  ];
  let position = 0;
  for (const action of actions) {
    expect(nextBoundary(position)).toEqual(action);
    expect(nextBoundary(action.measure - 0.01)).toEqual(action);
    position = action.measure;
  }
  expect(nextBoundary(position)).toBeUndefined();
});
