import { expect, test } from '@playwright/test';
import { pitchName } from '../src/naming';
import { gotoPitchLesson } from './navigation';

test('preserves B natural and B flat spelling across naming conventions', () => {
  const natural = { step: 'B', octave: 4 };
  const flat = { ...natural, accidental: 'flat' as const };
  for (const language of ['en-US', 'fr-FR']) {
    expect(pitchName(natural, language)).toBe('B4');
    expect(pitchName(flat, language)).toBe('B♭4');
  }
  expect(pitchName(natural, 'de-AT')).toBe('H4');
  expect(pitchName(flat, 'de-DE')).toBe('B4');
});

test('hands focus directly to the new view before hiding the focused control', async ({ page }) => {
  await gotoPitchLesson(page);
  const handoffs = await page.evaluateHandle(() => {
    const handoffs: { from: string; to: string; sourceVisible: boolean }[] = [];
    document.addEventListener('focusin', event => {
      const source = event.relatedTarget;
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      handoffs.push({
        from: source instanceof HTMLElement ? source.id : '',
        to: target.id,
        sourceVisible: source instanceof HTMLElement && source.checkVisibility(),
      });
    });
    return handoffs;
  });
  const start = page.getByRole('button', { name: 'Practice note naming' });
  await start.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('combobox', { name: 'Your answer' }).selectOption('C4');
  await page.getByRole('button', { name: 'Check answer' }).click();
  await page.getByRole('button', { name: 'Next note' }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Back to lesson' }).focus();
  await page.keyboard.press('Enter');
  expect(await handoffs.evaluate(entries => entries.filter(entry =>
    entry.to === 'question-staff' || entry.from === 'return-to-lesson',
  ))).toEqual([
    { from: 'start-practice', to: 'question-staff', sourceVisible: true },
    { from: 'next-note', to: 'question-staff', sourceVisible: true },
    { from: 'return-to-lesson', to: 'start-practice', sourceVisible: true },
  ]);
});

test('settles view and round visibility when practice actions precede a render', async ({ page }) => {
  await gotoPitchLesson(page);
  await page.evaluate(() => {
    Math.random = () => 0;
    const answer = document.querySelector<HTMLSelectElement>('#answer')!;
    const form = document.querySelector<HTMLFormElement>('#answer-form')!;
    document.querySelector<HTMLButtonElement>('#start-practice')!.click();
    answer.value = 'C4';
    form.requestSubmit();
    document.querySelector<HTMLButtonElement>('#next-note')!.click();
    answer.value = 'C4';
    form.requestSubmit();
  });
  await expect(page.locator('#lesson')).toBeHidden();
  await expect(page.locator('#feedback')).toHaveText('Correct. The note is C4. 2 of 2 correct.');
  await expect(page.getByRole('button', { name: 'Next note' })).toBeVisible();

  await page.evaluate(() => {
    document.querySelector<HTMLButtonElement>('#return-to-lesson')!.click();
    document.querySelector<HTMLButtonElement>('#start-practice')!.click();
  });
  await expect(page.locator('#lesson')).toBeHidden();
  await expect(page.getByRole('img', { name: 'Treble clef, first ledger line below the staff.' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Next note' })).toBeHidden();
  await expect(page.locator('#practice-score')).toHaveText('2 of 2 correct.');
});

test.describe('keyboard traversal before the next render', () => {
  test.beforeEach(async ({ page }) => {
    const initialTime = new Date('2026-11-29T12:00:00Z');
    await page.clock.install({ time: initialTime });
    await page.clock.pauseAt(new Date(initialTime.getTime() + 1000));
    await gotoPitchLesson(page);
    await page.getByRole('button', { name: 'Practice note naming' }).focus();
    await page.keyboard.press('Enter');
    await page.clock.runFor(48);
  });

  test('tabs past the returned lesson entry without reaching the outgoing practice view', async ({ page }) => {
    const back = page.getByRole('button', { name: 'Back to lesson' });
    const footerLink = page.getByRole('link', { name: 'Strudel', exact: true });
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(back).toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await expect(footerLink).toBeFocused();
    await expect(page.locator('#practice')).toBeHidden();
    await page.clock.runFor(48);
    await expect(footerLink).toBeFocused();
  });

  test('tabs past the previous round’s Next button without losing focus', async ({ page }) => {
    const next = page.getByRole('button', { name: 'Next note' });
    const back = page.getByRole('button', { name: 'Back to lesson' });
    await page.keyboard.press('Tab');
    await page.keyboard.press('c');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await expect(next).toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(back).toBeFocused();
    await expect(next).toBeHidden();
    await page.clock.runFor(48);
    await expect(back).toBeFocused();
  });
});

test.describe('practice with an unsupported browser language', () => {
  test.use({ locale: 'fr-FR' });
  test('reads the staff and completes two rounds by keyboard', async ({ page }) => {
    await gotoPitchLesson(page);
    const start = page.getByRole('button', { name: 'Practice note naming' });
    await expect(start).toBeVisible();
    for (let i = 0; i < 24 && !await start.evaluate(el => el === document.activeElement); i++) {
      await page.keyboard.press('Tab');
    }
    await expect(start).toBeFocused();
    await page.evaluate(() => { Math.random = () => 0.8; });
    await page.keyboard.press('Enter');
    const staff = page.getByRole('img', { name: 'Treble clef, third line from the bottom.' });
    await expect(staff).toBeFocused();
    await expect(staff).toHaveCSS('outline-style', 'solid');
    await expect(staff.locator('.vf-notehead')).toHaveCount(1);
    await expect(page.getByRole('button', { name: /on the (staff|piano)/ })).toHaveCount(0);
    await expect(page.locator('#pattern')).toBeHidden();
    const feedback = page.locator('#feedback');
    await expect(feedback).toHaveAttribute('aria-live', 'polite');
    await expect(feedback).toHaveAttribute('aria-atomic', 'true');
    await expect(feedback).toBeEmpty();
    await expect(page.locator('#practice-score')).toHaveText('0 of 0 correct.');
    const answer = page.getByRole('combobox', { name: 'Your answer' });
    await page.keyboard.press('Tab');
    await expect(answer).toBeFocused();
    await page.keyboard.press('c');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(feedback).toHaveText('Incorrect. The note is B4. 0 of 1 correct.');
    await page.keyboard.press('Space');
    await expect(feedback).toHaveText('Incorrect. The note is B4. 0 of 1 correct.');
    await page.evaluate(() => { Math.random = () => 0; });
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Next note' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('img', { name: 'Treble clef, first ledger line below the staff.' })).toBeFocused();
    await expect(answer).toHaveValue('');
    await expect(feedback).toBeEmpty();
    await expect(page.locator('#practice-score')).toHaveText('0 of 1 correct.');
    await page.keyboard.press('Tab');
    await page.keyboard.press('c');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(feedback).toHaveText('Correct. The note is C4. 1 of 2 correct.');
  });
});

test.describe('German practice', () => {
  test.use({ locale: 'de-AT' });
  test('distinguishes German B from H when grading the written B natural', async ({ page }) => {
    await gotoPitchLesson(page);
    await page.evaluate(() => { Math.random = () => 0.8; });
    await page.getByRole('button', { name: 'Notennamen üben' }).click();
    const answer = page.getByRole('combobox', { name: 'Deine Antwort' });
    const submit = page.getByRole('button', { name: 'Antwort prüfen' });
    const feedback = page.locator('#feedback');
    await answer.selectOption({ label: 'B4' });
    await submit.click();
    await expect(feedback).toHaveText('Falsch. Die Note ist H4. 0 von 1 richtig.');
    await page.getByRole('button', { name: 'Nächste Note' }).click();
    await answer.selectOption({ label: 'H4' });
    await submit.click();
    await expect(feedback).toHaveText('Richtig. Die Note ist H4. 1 von 2 richtig.');
    await page.getByRole('button', { name: 'Zurück zur Lektion' }).click();
    await expect(page.getByRole('button', { name: 'C4 on the staff' })).toBeVisible();
  });
});

test('draws and describes each random lesson pitch at its treble staff position', async ({ page }) => {
  const fixtures = [
    ['C4', 'first ledger line below the staff'], ['D4', 'space below the bottom line'],
    ['E4', 'bottom line'], ['F4', 'first space from the bottom'],
    ['G4', 'second line from the bottom'], ['A4', 'second space from the bottom'],
    ['B4', 'third line from the bottom'], ['C5', 'third space from the bottom'],
  ];
  await gotoPitchLesson(page);
  for (const [index, [name, position]] of fixtures.entries()) {
    await page.evaluate(value => { Math.random = () => value; }, (index + 0.5) / 8);
    await page.getByRole('button', { name: index ? 'Next note' : 'Practice note naming' }).click();
    const staff = page.getByRole('img', { name: 'Treble clef, ' + position + '.' });
    const halfSpacesAboveBottom = await staff.evaluate(el => {
      const lines = [...el.querySelectorAll<SVGPathElement>('.vf-stave > path')]
        .map(path => path.getBBox().y).sort((a, b) => a - b);
      const head = el.querySelector<SVGTextElement>('.vf-notehead text')!;
      return (lines[4] - head.y.baseVal.getItem(0).value) * 2 / (lines[4] - lines[3]);
    });
    // Allow the half-pixel staff-line alignment on a five-pixel pitch step.
    expect(Math.abs(halfSpacesAboveBottom - (index - 2))).toBeLessThan(0.11);
    await page.getByRole('combobox', { name: 'Your answer' }).selectOption({ label: name });
    await page.getByRole('button', { name: 'Check answer' }).click();
    await expect(page.locator('#feedback')).toHaveText(`Correct. The note is ${name}. ${index + 1} of ${index + 1} correct.`);
  }
});

for (const [locale, name] of [['de-AT', 'H4'], ['en-US', 'B4'], ['fr-FR', 'B4']]) {
  test.describe('Audition labels in ' + locale, () => {
    test.use({ locale });
    test('names the seventh key and staff note while selecting the b4 token', async ({ page }) => {
      await gotoPitchLesson(page);
      const key = page.getByRole('region', { name: 'Piano' }).getByRole('button').nth(6);
      await expect(key).toHaveText(name);
      await expect(key).toHaveAccessibleName(name + ' on the piano');
      await key.click();
      await expect(page.getByRole('button', { name: name + ' on the staff', exact: true }))
        .toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('code mark')).toHaveText('b4');
    });
  });
}
