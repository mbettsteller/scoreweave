import type { Page } from '@playwright/test';

export async function openInstrumentDemo(page: Page) {
  await page.getByRole('button', { name: /^(Instrument demo|Instrumenten-Demo)$/ }).click();
}

export async function gotoInstrumentDemo(page: Page) {
  await page.goto('/');
  await openInstrumentDemo(page);
}

export async function gotoPitchLesson(page: Page, path = '/') {
  await page.goto(path);
  await page.getByRole('button', { name: /^(Exercises|Übungen)$/ }).click();
}

export async function openLearningEditor(page: Page) {
  await page.getByRole('navigation', { name: /activities|aktivitäten/i })
    .getByRole('button', { name: 'Code', exact: true }).click();
  return page.getByRole('region', { name: 'Code', exact: true });
}

export async function gotoLearningEditor(page: Page) {
  await page.goto('/');
  return openLearningEditor(page);
}
