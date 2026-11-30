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
