import { defineConfig } from '@playwright/test';

const target = process.env.SCOREWEAVE_BASE_URL;
const preview = 'http://127.0.0.1:4173';

export default defineConfig({
  use: { baseURL: target || preview },
  webServer: target ? undefined : {
    command: 'npm run build && npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
    url: preview,
  },
});
