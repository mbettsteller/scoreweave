import { once } from 'node:events';
import { test } from '@playwright/test';
import { preview } from 'vite';
import { firstVisitKey } from './first-visit';

type OfflinePreview = {
  url(path: string): string;
  setOffline(offline: boolean): Promise<void>;
};

export const offlineTest = test.extend<{ offlinePreview: OfflinePreview }>({
  offlinePreview: async ({ browserName, context }, use) => {
    if (browserName !== 'webkit') {
      await use({ url: path => path, setOffline: offline => context.setOffline(offline) });
      return;
    }

    // WebKit's offline override rejects requests before its service worker can respond.
    // Give each test a preview listener it can disconnect without affecting other tests.
    const host = '127.0.0.1';
    const server = await preview({ configFile: false, logLevel: 'error', preview: { host, port: 0, strictPort: true } });
    const { httpServer } = server;
    try {
      if (!('closeAllConnections' in httpServer)) throw new Error('Expected an HTTP preview listener.');
      const address = httpServer.address();
      if (!address || typeof address === 'string') throw new Error('Expected a loopback preview listener.');
      const { port } = address;
      const origin = `http://${host}:${port}`;
      await context.addInitScript(({ origin, key }) => {
        if (location.origin === origin) localStorage.setItem(key, '1');
      }, { origin, key: firstVisitKey });

      await use({
        url: path => new URL(path, origin).href,
        async setOffline(offline) {
          if (offline && httpServer.listening) {
            await new Promise<void>((resolve, reject) => {
              httpServer.close(error => error ? reject(error) : resolve());
              httpServer.closeAllConnections();
            });
          } else if (!offline && !httpServer.listening) {
            await once(httpServer.listen(port, host), 'listening');
          }
        },
      });
    } finally {
      await server.close().catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ERR_SERVER_NOT_RUNNING') throw error;
      });
    }
  },
});
