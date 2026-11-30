import type { Page } from '@playwright/test';

export async function gotoPitchLesson(page: Page, path = '/') {
  await page.goto(path);
  await page.getByRole('button', { name: /^(Open pitch lesson|Tonhöhenlektion öffnen)$/ }).click();
}
