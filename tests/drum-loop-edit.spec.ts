import { expect, test } from '@playwright/test';
import { drumOutputSteps, observeOutput } from './web-audio';
import { gotoInstrumentDemo } from './navigation';

test('muting and unmuting a drum line take effect on the next measure', async ({ page }) => {
  await observeOutput(page, true);
  await gotoInstrumentDemo(page);
  await page.getByRole('button', { name: 'Build a beat' }).press('Enter');
  const beat = page.getByRole('region', { name: 'Build a beat' });
  await drumOutputSteps(page, 0, 1);
  await beat.getByRole('button', { name: 'Skip' }).press('Enter');
  for (const line of [2, 3, 4]) {
    await beat.getByRole('button', { name: `Line ${line} enabled` }).press('Space');
  }
  const kick = beat.getByRole('button', { name: 'Line 1 enabled' });
  const code = beat.locator('code').first();

  await kick.press('Space', { timeout: 1000 });
  await expect(code).toHaveText('_$: s("bd*4")');
  await expect(kick).toHaveAttribute('aria-pressed', 'false');
  await expect(kick).toBeFocused();

  await drumOutputSteps(page, 16, 1);
  await kick.press('Enter');
  await expect(code).toHaveText('$: s("bd*4")');
  await expect(kick).toHaveAttribute('aria-pressed', 'true');

  const output = await drumOutputSteps(page, 0, 33);
  expect(output[0].rms).toBeGreaterThan(0.04);
  expect(output[12].rms).toBeGreaterThan(0.04);
  expect(output[16].rms).toBeLessThan(0.001);
  expect(output[20].rms).toBeLessThan(0.001);
  expect(output[32].rms).toBeGreaterThan(0.04);
  expect(output[32].rms).toBeLessThan(output[0].rms * 1.25);
});

test.describe('German touch editor', () => {
  test.use({ locale: 'de-DE', hasTouch: true, viewport: { width: 390, height: 720 } });

  test('cycles sounds, counts and slot sizes on the sixteen-step grid', async ({ page }) => {
    await observeOutput(page, true);
    await gotoInstrumentDemo(page);
    await page.getByRole('button', { name: 'Baue einen Beat' }).tap();
    const beat = page.getByRole('region', { name: 'Baue einen Beat' });
    const code = beat.locator('code').first();
    const moreSlots = beat.getByRole('button', { name: 'Mehr Plätze in Zeile 1' });
    const fewerSlots = beat.getByRole('button', { name: 'Weniger Plätze in Zeile 1' });
    const count = (sound: string, repeats: number) =>
      beat.getByRole('button', { name: `Zeile 1, Platz 1, ${sound}, ${repeats} pro Platz` });

    await drumOutputSteps(page, 0, 1);
    await beat.getByRole('button', { name: 'Überspringen' }).tap();
    for (const line of [2, 3, 4]) {
      await beat.getByRole('button', { name: `Zeile ${line} eingeschaltet` }).tap();
    }
    await expect(fewerSlots).toHaveAttribute('aria-disabled', 'true');
    await moreSlots.tap();
    await expect(code).toHaveText('$: s("bd*4 ~")');

    await drumOutputSteps(page, 16, 1);
    await count('Bassdrum', 4).tap();
    await expect(code).toHaveText('$: s("bd*8 ~")');

    await drumOutputSteps(page, 32, 1);
    await moreSlots.tap();
    await expect(code).toHaveText('$: s("bd*4 ~ ~ ~")');
    await expect(moreSlots).toHaveAttribute('aria-disabled', 'true');

    await drumOutputSteps(page, 48, 1);
    await count('Bassdrum', 4).tap();
    await expect(count('Bassdrum', 1)).toBeVisible();
    await count('Bassdrum', 1).tap();
    await expect(count('Bassdrum', 2)).toBeVisible();
    await count('Bassdrum', 2).tap();
    await expect(count('Bassdrum', 4)).toBeVisible();

    const output = await drumOutputSteps(page, 0, 64);
    const kickSteps = (measure: number) => output.slice(measure * 16, (measure + 1) * 16)
      .flatMap(({ rms }, step) => rms > 0.04 ? [step] : []);
    expect(kickSteps(0)).toEqual([0, 4, 8, 12]);
    expect(kickSteps(1)).toEqual([0, 2, 4, 6]);
    expect(kickSteps(2)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(kickSteps(3)).toEqual([0, 1, 2, 3]);

    const changeSound = (sound: string) =>
      beat.getByRole('button', { name: `Zeile 1, Platz 1, ${sound}, Klang wechseln` });
    const [kick] = await drumOutputSteps(page, 64, 1);
    await changeSound('Bassdrum').tap();
    await expect(code).toHaveText('$: s("sd*4 ~ ~ ~")');
    const outputThroughChange = await drumOutputSteps(page, 64, 17);
    expect(outputThroughChange[3].attack).toBeLessThan(kick.attack * 2);
    expect(outputThroughChange[16].attack).toBeGreaterThan(kick.attack * 3);

    await beat.getByRole('button', { name: 'Stopp', exact: true }).tap();
    for (const [sound, next] of [['Snaredrum', 'hh'], ['Hi-Hat', 'cp'], ['Klatschen', '~'], ['Pause', 'bd']]) {
      await changeSound(sound).tap();
      await expect(code).toHaveText(`$: s("${next}*4 ~ ~ ~")`);
    }
    await fewerSlots.tap();
    await expect(code).toHaveText('$: s("bd*4 ~")');
    await fewerSlots.tap();
    await expect(code).toHaveText('$: s("bd*4")');
  });
});
