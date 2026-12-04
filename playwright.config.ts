import { defineConfig } from '@playwright/test';
import { appOrigin, appPreview, seenIntroState } from './tests/first-visit';

const target = process.env.SCOREWEAVE_BASE_URL;

export default defineConfig({
  // The audio specs compare sample-level output from a main-thread probe. Past about 8 busy workers the
  // real-time audio glitches and they flake. Raise it with --workers only for specs without audio output.
  workers: 8,
  // Every test starts as a returning learner. tests/intro.spec.ts opts out to meet the Intro.
  use: { baseURL: target || appPreview, storageState: seenIntroState(appOrigin), serviceWorkers: 'block' },
  // Parallel checkouts pick their own port with SCOREWEAVE_PORT.
  webServer: target ? undefined : {
    command: `npm run build && npm run preview -- --host 127.0.0.1 --port ${new URL(appPreview).port} --strictPort`,
    url: appPreview,
  },
});
